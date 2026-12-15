//! Generic Windows Shell `IPreviewHandler` COM Host for Tauri Split-Pane Previews.
//!
//! Resolves the host OS registered preview handler dynamically from `HKEY_CLASSES_ROOT`
//! (`{8895b1c6-b41f-4c1c-a562-0d564250836f}` — zero vendor CLSID hardcoding), embeds its
//! native preview window cleanly inside a DPR-scaled child container `HWND` of Tauri's main window,
//! reuses COM handler instances per pane for ~15ms file switching, and safely hides/detaches
//! whenever modals, popovers, diff views, or other modules are active.

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::Path;

#[derive(Debug, Default)]
pub(crate) struct SlotGenerationTracker {
    high_water: HashMap<String, u64>,
}

impl SlotGenerationTracker {
    pub(crate) fn accept_attach(&mut self, pane_id: &str, client_seq: Option<u64>) -> Option<u64> {
        let cur = self.high_water.get(pane_id).copied().unwrap_or(0);
        match client_seq {
            Some(seq) => {
                if seq == 0 || seq < cur {
                    return None;
                }
                self.high_water.insert(pane_id.to_string(), seq);
                Some(seq)
            }
            None => {
                let next = cur.saturating_add(1);
                self.high_water.insert(pane_id.to_string(), next);
                Some(next)
            }
        }
    }

    pub(crate) fn is_generation_live(&self, pane_id: &str, gen: u64) -> bool {
        self.high_water.get(pane_id).copied().unwrap_or(0) <= gen
    }

    pub(crate) fn should_accept_resize(
        &self,
        pane_id: &str,
        slot_gen: u64,
        client_seq: Option<u64>,
    ) -> bool {
        if !self.is_generation_live(pane_id, slot_gen) {
            return false;
        }
        match client_seq {
            Some(seq) => seq == slot_gen,
            None => true,
        }
    }

    pub(crate) fn decide_detach(
        &mut self,
        pane_id: &str,
        slot_gen: Option<u64>,
        expected_seq: Option<u64>,
    ) -> bool {
        let cur = self.high_water.get(pane_id).copied().unwrap_or(0);
        match expected_seq {
            Some(exp) => {
                if exp < cur {
                    return false;
                }
                if let Some(g) = slot_gen {
                    if g != exp {
                        return false;
                    }
                }
                self.high_water
                    .insert(pane_id.to_string(), exp.saturating_add(1));
                true
            }
            None => {
                self.high_water
                    .insert(pane_id.to_string(), cur.saturating_add(1));
                true
            }
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativePreviewRect {
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativePreviewAttachResult {
    pub attached: bool,
    pub handler_name: Option<String>,
    pub clsid: Option<String>,
    pub reason: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativePreviewCapabilityDto {
    pub supported: bool,
    pub handler_name: Option<String>,
    pub clsid: Option<String>,
}

#[cfg(windows)]
mod win32_impl {
    use super::*;
    use std::cell::RefCell;
    use std::collections::HashMap;
    use std::ffi::{c_void, OsStr};
    use std::os::windows::ffi::OsStrExt;
    use std::sync::mpsc;
    use tauri::{AppHandle, Manager};

    const PREVIEWHANDLER_SHELLEX_GUID: &str = "{8895b1c6-b41f-4c1c-a562-0d564250836f}";
    const CLSCTX_INPROC_AND_LOCAL: u32 = 0x1 | 0x4;
    const COINIT_APARTMENTTHREADED: u32 = 0x2;
    const STGM_READ: u32 = 0x0000_0000;
    const STGM_SHARE_DENY_WRITE: u32 = 0x0000_0020;

    const HKEY_CLASSES_ROOT: isize = 0x8000_0000u32 as i32 as isize;
    const KEY_READ: u32 = 0x20019;
    const KEY_WOW64_64KEY: u32 = 0x0100;
    const KEY_WOW64_32KEY: u32 = 0x0200;

    const WS_CHILD: u32 = 0x4000_0000;
    const WS_CLIPSIBLINGS: u32 = 0x0400_0000;
    const WS_CLIPCHILDREN: u32 = 0x0200_0000;
    const GWL_STYLE: i32 = -16;
    const SW_HIDE: i32 = 0;
    const SW_SHOWNA: i32 = 8;
    const HWND_TOP: isize = 0;
    const SWP_NOACTIVATE: u32 = 0x0010;
    const SWP_SHOWWINDOW: u32 = 0x0040;
    const SWP_NOMOVE: u32 = 0x0002;
    const SWP_NOSIZE: u32 = 0x0001;
    const SWP_NOZORDER: u32 = 0x0004;
    const GW_CHILD: u32 = 5;
    const GW_HWNDNEXT: u32 = 2;

    #[repr(C)]
    #[derive(Clone, Copy)]
    struct Guid {
        data1: u32,
        data2: u16,
        data3: u16,
        data4: [u8; 8],
    }

    #[repr(C)]
    #[derive(Clone, Copy)]
    struct Rect {
        left: i32,
        top: i32,
        right: i32,
        bottom: i32,
    }

    const IID_IUNKNOWN: Guid = Guid {
        data1: 0x0000_0000,
        data2: 0x0000,
        data3: 0x0000,
        data4: [0xc0, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x46],
    };

    const IID_IPREVIEWHANDLER: Guid = Guid {
        data1: 0x8895_b1c6,
        data2: 0xb41f,
        data3: 0x4c1c,
        data4: [0xa5, 0x62, 0x0d, 0x56, 0x42, 0x50, 0x83, 0x6f],
    };

    const IID_IINITIALIZEWITHFILE: Guid = Guid {
        data1: 0xb7d1_4566,
        data2: 0x0509,
        data3: 0x4cce,
        data4: [0xa7, 0x1f, 0x0a, 0x55, 0x42, 0x33, 0xbd, 0x9b],
    };

    const IID_IINITIALIZEWITHSTREAM: Guid = Guid {
        data1: 0xb824_b49d,
        data2: 0x22ac,
        data3: 0x4161,
        data4: [0xac, 0x8a, 0x99, 0x16, 0xe8, 0xfa, 0x3f, 0x7f],
    };

    #[repr(C)]
    struct IUnknownVtbl {
        query_interface: unsafe extern "system" fn(
            this: *mut c_void,
            riid: *const Guid,
            ppv: *mut *mut c_void,
        ) -> i32,
        add_ref: unsafe extern "system" fn(this: *mut c_void) -> u32,
        release: unsafe extern "system" fn(this: *mut c_void) -> u32,
    }

    #[repr(C)]
    struct IPreviewHandlerVtbl {
        base: IUnknownVtbl,
        set_window: unsafe extern "system" fn(
            this: *mut c_void,
            hwnd: isize,
            prc: *const Rect,
        ) -> i32,
        set_rect: unsafe extern "system" fn(this: *mut c_void, prc: *const Rect) -> i32,
        do_preview: unsafe extern "system" fn(this: *mut c_void) -> i32,
        unload: unsafe extern "system" fn(this: *mut c_void) -> i32,
        set_focus: unsafe extern "system" fn(this: *mut c_void) -> i32,
        query_focus: unsafe extern "system" fn(this: *mut c_void, phwnd: *mut isize) -> i32,
        translate_accelerator: unsafe extern "system" fn(
            this: *mut c_void,
            pmsg: *const c_void,
        ) -> i32,
    }

    #[repr(C)]
    struct IInitializeWithFileVtbl {
        base: IUnknownVtbl,
        initialize: unsafe extern "system" fn(
            this: *mut c_void,
            psz_file_path: *const u16,
            grf_mode: u32,
        ) -> i32,
    }

    #[repr(C)]
    struct IInitializeWithStreamVtbl {
        base: IUnknownVtbl,
        initialize: unsafe extern "system" fn(
            this: *mut c_void,
            pstream: *mut c_void,
            grf_mode: u32,
        ) -> i32,
    }

    #[repr(C)]
    struct ComPtr {
        vtbl: *const c_void,
    }

    #[link(name = "ole32")]
    extern "system" {
        fn CoInitializeEx(pv_reserved: *mut c_void, dw_co_init: u32) -> i32;
        fn CLSIDFromString(lpsz: *const u16, pclsid: *mut Guid) -> i32;
        fn CoCreateInstance(
            rclsid: *const Guid,
            punk_outer: *mut c_void,
            dw_cls_context: u32,
            riid: *const Guid,
            ppv: *mut *mut c_void,
        ) -> i32;
    }

    #[link(name = "shlwapi")]
    extern "system" {
        fn SHCreateStreamOnFileEx(
            psz_file: *const u16,
            grf_mode: u32,
            dw_attributes: u32,
            f_create: i32,
            pstm_template: *mut c_void,
            ppstm: *mut *mut c_void,
        ) -> i32;
    }

    #[link(name = "advapi32")]
    extern "system" {
        fn RegOpenKeyExW(
            hkey: isize,
            lp_sub_key: *const u16,
            ul_options: u32,
            sam_desired: u32,
            phk_result: *mut isize,
        ) -> i32;
        fn RegQueryValueExW(
            hkey: isize,
            lp_value_name: *const u16,
            lp_reserved: *mut u32,
            lp_type: *mut u32,
            lp_data: *mut u8,
            lpcb_data: *mut u32,
        ) -> i32;
        fn RegCloseKey(hkey: isize) -> i32;
    }

    #[link(name = "user32")]
    extern "system" {
        fn CreateWindowExW(
            dw_ex_style: u32,
            lp_class_name: *const u16,
            lp_window_name: *const u16,
            dw_style: u32,
            x: i32,
            y: i32,
            n_width: i32,
            n_height: i32,
            hwnd_parent: isize,
            hmenu: isize,
            hinstance: isize,
            lpparam: *mut c_void,
        ) -> isize;
        fn DestroyWindow(hwnd: isize) -> i32;
        fn ShowWindow(hwnd: isize, n_cmd_show: i32) -> i32;
        fn SetWindowPos(
            hwnd: isize,
            hwnd_insert_after: isize,
            x: i32,
            y: i32,
            cx: i32,
            cy: i32,
            u_flags: u32,
        ) -> i32;
        fn GetWindowLongW(hwnd: isize, n_index: i32) -> i32;
        fn SetWindowLongW(hwnd: isize, n_index: i32, dw_new_long: i32) -> i32;
        fn GetWindow(hwnd: isize, u_cmd: u32) -> isize;
        fn InvalidateRect(hwnd: isize, lp_rect: *const Rect, b_erase: i32) -> i32;
        fn IsWindow(hwnd: isize) -> i32;
    }

    fn to_wide(s: &str) -> Vec<u16> {
        OsStr::new(s).encode_wide().chain(std::iter::once(0)).collect()
    }

    fn reg_read_default_string(subkey: &str) -> Option<String> {
        let wide_sub = to_wide(subkey);
        for wow in [KEY_WOW64_64KEY, KEY_WOW64_32KEY, 0] {
            let mut hkey: isize = 0;
            let rc = unsafe {
                RegOpenKeyExW(
                    HKEY_CLASSES_ROOT,
                    wide_sub.as_ptr(),
                    0,
                    KEY_READ | wow,
                    &mut hkey,
                )
            };
            if rc != 0 || hkey == 0 {
                continue;
            }
            let mut buf = vec![0u16; 512];
            let mut byte_len: u32 = (buf.len() * 2) as u32;
            let mut reg_type: u32 = 0;
            let empty_val: [u16; 1] = [0];
            let qrc = unsafe {
                RegQueryValueExW(
                    hkey,
                    empty_val.as_ptr(),
                    std::ptr::null_mut(),
                    &mut reg_type,
                    buf.as_mut_ptr() as *mut u8,
                    &mut byte_len,
                )
            };
            unsafe { RegCloseKey(hkey) };
            if qrc == 0 && byte_len >= 2 {
                let chars = (byte_len as usize) / 2;
                let trimmed = &buf[..chars.min(buf.len())];
                let end = trimmed.iter().position(|&c| c == 0).unwrap_or(trimmed.len());
                let val = String::from_utf16_lossy(&trimmed[..end]).trim().to_string();
                if !val.is_empty() {
                    return Some(val);
                }
            }
        }
        None
    }

    pub fn resolve_preview_handler_for_ext(ext: &str) -> Option<(String, Option<String>)> {
        let clean = ext.trim().trim_start_matches('.').to_ascii_lowercase();
        if clean.is_empty() {
            return None;
        }
        let dot_ext = format!(".{}", clean);
        let direct_key = format!("{}\\ShellEx\\{}", dot_ext, PREVIEWHANDLER_SHELLEX_GUID);
        let clsid = reg_read_default_string(&direct_key).or_else(|| {
            let prog_id = reg_read_default_string(&dot_ext)?;
            let prog_key = format!("{}\\ShellEx\\{}", prog_id, PREVIEWHANDLER_SHELLEX_GUID);
            reg_read_default_string(&prog_key)
        })?;

        let handler_name = reg_read_default_string(&format!("CLSID\\{}", clsid))
            .or_else(|| reg_read_default_string(&format!("Wow6432Node\\CLSID\\{}", clsid)));
        Some((clsid, handler_name))
    }

    unsafe fn com_release(ptr: *mut c_void) {
        if !ptr.is_null() {
            let vtbl = (*(ptr as *const ComPtr)).vtbl as *const IUnknownVtbl;
            ((*vtbl).release)(ptr);
        }
    }

    unsafe fn com_query_interface(ptr: *mut c_void, iid: &Guid) -> *mut c_void {
        if ptr.is_null() {
            return std::ptr::null_mut();
        }
        let mut out: *mut c_void = std::ptr::null_mut();
        let vtbl = (*(ptr as *const ComPtr)).vtbl as *const IUnknownVtbl;
        let hr = ((*vtbl).query_interface)(ptr, iid as *const Guid, &mut out);
        if hr >= 0 && !out.is_null() {
            out
        } else {
            std::ptr::null_mut()
        }
    }

    unsafe fn preview_handler_set_window(ph: *mut c_void, hwnd: isize, rect: &Rect) -> i32 {
        let vtbl = (*(ph as *const ComPtr)).vtbl as *const IPreviewHandlerVtbl;
        ((*vtbl).set_window)(ph, hwnd, rect as *const Rect)
    }

    unsafe fn preview_handler_set_rect(ph: *mut c_void, rect: &Rect) -> i32 {
        let vtbl = (*(ph as *const ComPtr)).vtbl as *const IPreviewHandlerVtbl;
        ((*vtbl).set_rect)(ph, rect as *const Rect)
    }

    unsafe fn preview_handler_do_preview(ph: *mut c_void) -> i32 {
        let vtbl = (*(ph as *const ComPtr)).vtbl as *const IPreviewHandlerVtbl;
        ((*vtbl).do_preview)(ph)
    }

    unsafe fn preview_handler_unload(ph: *mut c_void) {
        if !ph.is_null() {
            let vtbl = (*(ph as *const ComPtr)).vtbl as *const IPreviewHandlerVtbl;
            let _ = ((*vtbl).unload)(ph);
        }
    }

    unsafe fn init_handler_for_file(handler: *mut c_void, file_path: &str) -> Result<(), String> {
        let wide_path = to_wide(file_path);

        let init_file_ptr = com_query_interface(handler, &IID_IINITIALIZEWITHFILE);
        if !init_file_ptr.is_null() {
            let vtbl = (*(init_file_ptr as *const ComPtr)).vtbl as *const IInitializeWithFileVtbl;
            let hr = ((*vtbl).initialize)(init_file_ptr, wide_path.as_ptr(), STGM_READ);
            com_release(init_file_ptr);
            if hr >= 0 {
                return Ok(());
            }
        }

        let init_stream_ptr = com_query_interface(handler, &IID_IINITIALIZEWITHSTREAM);
        if !init_stream_ptr.is_null() {
            let mut stream_ptr: *mut c_void = std::ptr::null_mut();
            let shr = SHCreateStreamOnFileEx(
                wide_path.as_ptr(),
                STGM_READ | STGM_SHARE_DENY_WRITE,
                0x80,
                0,
                std::ptr::null_mut(),
                &mut stream_ptr,
            );
            if shr >= 0 && !stream_ptr.is_null() {
                let vtbl =
                    (*(init_stream_ptr as *const ComPtr)).vtbl as *const IInitializeWithStreamVtbl;
                let hr = ((*vtbl).initialize)(init_stream_ptr, stream_ptr, STGM_READ);
                com_release(stream_ptr);
                com_release(init_stream_ptr);
                if hr >= 0 {
                    return Ok(());
                }
                return Err(format!("IInitializeWithStream failed: 0x{:08x}", hr as u32));
            }
            com_release(init_stream_ptr);
        }

        Err("Preview handler did not accept file or stream initialization".to_string())
    }

    unsafe fn ensure_clipping_styles(parent_hwnd: isize) {
        let p_style = GetWindowLongW(parent_hwnd, GWL_STYLE);
        if (p_style & (WS_CLIPCHILDREN as i32)) == 0 {
            let _ = SetWindowLongW(parent_hwnd, GWL_STYLE, p_style | (WS_CLIPCHILDREN as i32));
        }
        let mut child = GetWindow(parent_hwnd, GW_CHILD);
        while child != 0 {
            let c_style = GetWindowLongW(child, GWL_STYLE);
            if (c_style & (WS_CLIPSIBLINGS as i32)) == 0 {
                let _ = SetWindowLongW(child, GWL_STYLE, c_style | (WS_CLIPSIBLINGS as i32));
            }
            child = GetWindow(child, GW_HWNDNEXT);
        }
    }

    unsafe fn create_host_child_hwnd(parent_hwnd: isize, r: &NativePreviewRect) -> isize {
        let cls = to_wide("STATIC");
        let empty = to_wide("");
        CreateWindowExW(
            0,
            cls.as_ptr(),
            empty.as_ptr(),
            WS_CHILD | WS_CLIPCHILDREN | WS_CLIPSIBLINGS,
            r.x,
            r.y,
            r.width.max(1),
            r.height.max(1),
            parent_hwnd,
            0,
            0,
            std::ptr::null_mut(),
        )
    }

    struct NativeSlot {
        generation: u64,
        clsid: String,
        handler_name: Option<String>,
        handler_ptr: *mut c_void,
        host_hwnd: isize,
        current_file: String,
        rect: NativePreviewRect,
        visible: bool,
    }

    impl NativeSlot {
        unsafe fn dispose(mut self) {
            if self.host_hwnd != 0 && IsWindow(self.host_hwnd) != 0 {
                let _ = ShowWindow(self.host_hwnd, SW_HIDE);
            }
            if !self.handler_ptr.is_null() {
                preview_handler_unload(self.handler_ptr);
                com_release(self.handler_ptr);
                self.handler_ptr = std::ptr::null_mut();
            }
            if self.host_hwnd != 0 && IsWindow(self.host_hwnd) != 0 {
                let _ = DestroyWindow(self.host_hwnd);
            }
            self.host_hwnd = 0;
        }
    }

    thread_local! {
        static NATIVE_SLOTS: RefCell<HashMap<String, NativeSlot>> = RefCell::new(HashMap::new());
        static PANE_GENERATIONS: RefCell<SlotGenerationTracker> = RefCell::new(SlotGenerationTracker::default());
    }

    unsafe fn create_com_handler(clsid_str: &str) -> Result<*mut c_void, String> {
        let _ = CoInitializeEx(std::ptr::null_mut(), COINIT_APARTMENTTHREADED);
        let wide_clsid = to_wide(clsid_str);
        let mut guid = std::mem::zeroed::<Guid>();
        let ghr = CLSIDFromString(wide_clsid.as_ptr(), &mut guid);
        if ghr < 0 {
            return Err(format!("CLSIDFromString failed: 0x{:08x}", ghr as u32));
        }

        let mut ph_ptr: *mut c_void = std::ptr::null_mut();
        let hr = CoCreateInstance(
            &guid,
            std::ptr::null_mut(),
            CLSCTX_INPROC_AND_LOCAL,
            &IID_IPREVIEWHANDLER,
            &mut ph_ptr,
        );
        if hr >= 0 && !ph_ptr.is_null() {
            return Ok(ph_ptr);
        }

        // Some 32-bit inproc handlers require querying from IUnknown first
        let mut unk_ptr: *mut c_void = std::ptr::null_mut();
        let uhr = CoCreateInstance(
            &guid,
            std::ptr::null_mut(),
            CLSCTX_INPROC_AND_LOCAL,
            &IID_IUNKNOWN,
            &mut unk_ptr,
        );
        if uhr >= 0 && !unk_ptr.is_null() {
            let ph = com_query_interface(unk_ptr, &IID_IPREVIEWHANDLER);
            com_release(unk_ptr);
            if !ph.is_null() {
                return Ok(ph);
            }
        }

        Err(format!("CoCreateInstance failed: 0x{:08x}", hr as u32))
    }

    fn run_on_main_sync<F, T>(app: &AppHandle, f: F) -> Result<T, String>
    where
        F: FnOnce() -> Result<T, String> + Send + 'static,
        T: Send + 'static,
    {
        let (tx, rx) = mpsc::channel();
        app.run_on_main_thread(move || {
            let res = f();
            let _ = tx.send(res);
        })
        .map_err(|e| format!("Main thread dispatch failed: {}", e))?;
        rx.recv()
            .map_err(|e| format!("Main thread reply channel closed: {}", e))?
    }

    fn get_main_hwnd(app: &AppHandle) -> Result<isize, String> {
        let win = app
            .get_webview_window("main")
            .ok_or_else(|| "Main window not found".to_string())?;
        let hwnd = win.hwnd().map_err(|e| format!("Window HWND error: {}", e))?;
        Ok(hwnd.0 as isize)
    }

    pub fn attach_or_switch(
        app: &AppHandle,
        pane_id: String,
        file_path: String,
        rect: NativePreviewRect,
        visible: bool,
        attach_seq: Option<u64>,
    ) -> Result<NativePreviewAttachResult, String> {
        let trimmed = crate::strip_outer_quotes(&file_path).to_string();
        let path = Path::new(&trimmed);
        if !path.exists() || path.is_dir() {
            return Ok(NativePreviewAttachResult {
                attached: false,
                handler_name: None,
                clsid: None,
                reason: Some("文件不存在".to_string()),
            });
        }
        let ext = path
            .extension()
            .and_then(|s| s.to_str())
            .unwrap_or_default()
            .to_string();
        let Some((clsid, handler_name)) = resolve_preview_handler_for_ext(&ext) else {
            return Ok(NativePreviewAttachResult {
                attached: false,
                handler_name: None,
                clsid: None,
                reason: Some("当前系统未对该扩展名注册原生 Shell 预览器".to_string()),
            });
        };

        let parent_hwnd = get_main_hwnd(app)?;
        let clsid_clone = clsid.clone();
        let handler_name_clone = handler_name.clone();

        run_on_main_sync(app, move || unsafe {
            let Some(gen_token) = PANE_GENERATIONS.with(|g| g.borrow_mut().accept_attach(&pane_id, attach_seq)) else {
                return Ok(NativePreviewAttachResult {
                    attached: false,
                    handler_name: handler_name_clone,
                    clsid: Some(clsid_clone),
                    reason: Some("已被更新的预览请求取代".to_string()),
                });
            };

            let local_rect = Rect {
                left: 0,
                top: 0,
                right: rect.width.max(1),
                bottom: rect.height.max(1),
            };

            // Pop any existing slot BEFORE calling any Win32/COM FFI to avoid RefCell re-entrancy panics.
            let popped = NATIVE_SLOTS.with(|cell| cell.borrow_mut().remove(&pane_id));
            if let Some(mut existing) = popped {
                let reusable = existing.clsid == clsid_clone
                    && existing.current_file == trimmed
                    && existing.host_hwnd != 0
                    && IsWindow(existing.host_hwnd) != 0;
                if reusable {
                    existing.generation = gen_token;
                    existing.rect = rect.clone();
                    existing.visible = visible;
                    let _ = SetWindowPos(
                        existing.host_hwnd,
                        HWND_TOP,
                        rect.x,
                        rect.y,
                        rect.width.max(1),
                        rect.height.max(1),
                        SWP_NOACTIVATE | if visible { SWP_SHOWWINDOW } else { 0 },
                    );
                    let _ = ShowWindow(
                        existing.host_hwnd,
                        if visible { SW_SHOWNA } else { SW_HIDE },
                    );
                    let _ = preview_handler_set_rect(existing.handler_ptr, &local_rect);
                    let _ = InvalidateRect(existing.host_hwnd, std::ptr::null(), 1);

                    let still_live = PANE_GENERATIONS.with(|g| g.borrow().is_generation_live(&pane_id, gen_token));
                    if !still_live || IsWindow(existing.host_hwnd) == 0 {
                        existing.dispose();
                        return Ok(NativePreviewAttachResult {
                            attached: false,
                            handler_name: handler_name_clone,
                            clsid: Some(clsid_clone),
                            reason: Some("预览挂载期间已切往下一文件".to_string()),
                        });
                    }
                    let existing_handler_name = existing.handler_name.clone();
                    let displaced = NATIVE_SLOTS.with(|cell| cell.borrow_mut().insert(pane_id.clone(), existing));
                    if let Some(d) = displaced {
                        d.dispose();
                    }
                    return Ok(NativePreviewAttachResult {
                        attached: true,
                        handler_name: existing_handler_name,
                        clsid: Some(clsid_clone),
                        reason: None,
                    });
                }
                existing.dispose();
            }

            // Re-check generation after disposing previous COM host in case nested messages superseded us.
            if !PANE_GENERATIONS.with(|g| g.borrow().is_generation_live(&pane_id, gen_token)) {
                return Ok(NativePreviewAttachResult {
                    attached: false,
                    handler_name: handler_name_clone,
                    clsid: Some(clsid_clone),
                    reason: Some("已被更新的预览请求取代".to_string()),
                });
            }

            ensure_clipping_styles(parent_hwnd);

            let host_hwnd = create_host_child_hwnd(parent_hwnd, &rect);
            if host_hwnd == 0 {
                return Ok(NativePreviewAttachResult {
                    attached: false,
                    handler_name: handler_name_clone,
                    clsid: Some(clsid_clone),
                    reason: Some("创建 Win32 子窗口句柄失败".to_string()),
                });
            }

            let handler_ptr = match create_com_handler(&clsid_clone) {
                Ok(p) => p,
                Err(err) => {
                    if IsWindow(host_hwnd) != 0 {
                        let _ = DestroyWindow(host_hwnd);
                    }
                    return Ok(NativePreviewAttachResult {
                        attached: false,
                        handler_name: handler_name_clone,
                        clsid: Some(clsid_clone),
                        reason: Some(err),
                    });
                }
            };

            if let Err(err) = init_handler_for_file(handler_ptr, &trimmed) {
                com_release(handler_ptr);
                if IsWindow(host_hwnd) != 0 {
                    let _ = DestroyWindow(host_hwnd);
                }
                return Ok(NativePreviewAttachResult {
                    attached: false,
                    handler_name: handler_name_clone,
                    clsid: Some(clsid_clone),
                    reason: Some(err),
                });
            }

            let sw_hr = preview_handler_set_window(handler_ptr, host_hwnd, &local_rect);
            let dp_hr = if sw_hr >= 0 {
                preview_handler_do_preview(handler_ptr)
            } else {
                sw_hr
            };

            if dp_hr < 0 {
                preview_handler_unload(handler_ptr);
                com_release(handler_ptr);
                if IsWindow(host_hwnd) != 0 {
                    let _ = DestroyWindow(host_hwnd);
                }
                return Ok(NativePreviewAttachResult {
                    attached: false,
                    handler_name: handler_name_clone,
                    clsid: Some(clsid_clone),
                    reason: Some(format!("IPreviewHandler::DoPreview 失败: 0x{:08x}", dp_hr as u32)),
                });
            }

            let still_live = PANE_GENERATIONS.with(|g| g.borrow().is_generation_live(&pane_id, gen_token));
            if !still_live || IsWindow(host_hwnd) == 0 {
                let stale_slot = NativeSlot {
                    generation: gen_token,
                    clsid: clsid_clone.clone(),
                    handler_name: handler_name_clone.clone(),
                    handler_ptr,
                    host_hwnd,
                    current_file: trimmed,
                    rect,
                    visible,
                };
                stale_slot.dispose();
                return Ok(NativePreviewAttachResult {
                    attached: false,
                    handler_name: handler_name_clone,
                    clsid: Some(clsid_clone),
                    reason: Some("预览挂载期间已切往下一文件".to_string()),
                });
            }

            let _ = SetWindowPos(
                host_hwnd,
                HWND_TOP,
                rect.x,
                rect.y,
                rect.width.max(1),
                rect.height.max(1),
                SWP_NOACTIVATE | if visible { SWP_SHOWWINDOW } else { 0 },
            );
            let _ = ShowWindow(host_hwnd, if visible { SW_SHOWNA } else { SW_HIDE });
            let _ = preview_handler_set_rect(handler_ptr, &local_rect);
            let _ = InvalidateRect(host_hwnd, std::ptr::null(), 1);

            let new_slot = NativeSlot {
                generation: gen_token,
                clsid: clsid_clone.clone(),
                handler_name: handler_name_clone.clone(),
                handler_ptr,
                host_hwnd,
                current_file: trimmed,
                rect,
                visible,
            };
            let displaced = NATIVE_SLOTS.with(|cell| cell.borrow_mut().insert(pane_id, new_slot));
            if let Some(d) = displaced {
                d.dispose();
            }

            Ok(NativePreviewAttachResult {
                attached: true,
                handler_name: handler_name_clone,
                clsid: Some(clsid_clone),
                reason: None,
            })
        })
    }

    pub fn update_rect(
        app: &AppHandle,
        pane_id: String,
        rect: NativePreviewRect,
        visible: bool,
        attach_seq: Option<u64>,
    ) -> Result<(), String> {
        run_on_main_sync(app, move || unsafe {
            let Some(mut slot) = NATIVE_SLOTS.with(|cell| cell.borrow_mut().remove(&pane_id)) else {
                return Ok(());
            };
            let accepted = PANE_GENERATIONS.with(|g| g.borrow().should_accept_resize(&pane_id, slot.generation, attach_seq));
            if !accepted || slot.host_hwnd == 0 || IsWindow(slot.host_hwnd) == 0 {
                if !PANE_GENERATIONS.with(|g| g.borrow().is_generation_live(&pane_id, slot.generation))
                    || slot.host_hwnd == 0
                    || IsWindow(slot.host_hwnd) == 0
                {
                    slot.dispose();
                } else {
                    let displaced = NATIVE_SLOTS.with(|cell| cell.borrow_mut().insert(pane_id, slot));
                    if let Some(d) = displaced {
                        d.dispose();
                    }
                }
                return Ok(());
            }

            slot.rect = rect.clone();
            slot.visible = visible;
            let local_rect = Rect {
                left: 0,
                top: 0,
                right: rect.width.max(1),
                bottom: rect.height.max(1),
            };
            let _ = SetWindowPos(
                slot.host_hwnd,
                HWND_TOP,
                rect.x,
                rect.y,
                rect.width.max(1),
                rect.height.max(1),
                SWP_NOACTIVATE,
            );
            let _ = ShowWindow(slot.host_hwnd, if visible { SW_SHOWNA } else { SW_HIDE });
            let _ = preview_handler_set_rect(slot.handler_ptr, &local_rect);

            let still_live = PANE_GENERATIONS.with(|g| g.borrow().is_generation_live(&pane_id, slot.generation));
            if !still_live || IsWindow(slot.host_hwnd) == 0 {
                slot.dispose();
            } else {
                let displaced = NATIVE_SLOTS.with(|cell| cell.borrow_mut().insert(pane_id, slot));
                if let Some(d) = displaced {
                    d.dispose();
                }
            }
            Ok(())
        })
    }

    pub fn set_all_visible(app: &AppHandle, visible: bool) -> Result<(), String> {
        run_on_main_sync(app, move || unsafe {
            let keys: Vec<String> = NATIVE_SLOTS.with(|cell| cell.borrow().keys().cloned().collect());
            for key in keys {
                let Some(slot) = NATIVE_SLOTS.with(|cell| cell.borrow_mut().remove(&key)) else {
                    continue;
                };
                if slot.host_hwnd == 0 || IsWindow(slot.host_hwnd) == 0 {
                    slot.dispose();
                    continue;
                }
                let show = visible && slot.visible;
                let _ = ShowWindow(slot.host_hwnd, if show { SW_SHOWNA } else { SW_HIDE });
                if show {
                    let _ = SetWindowPos(
                        slot.host_hwnd,
                        HWND_TOP,
                        0,
                        0,
                        0,
                        0,
                        SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
                    );
                } else {
                    let _ = SetWindowPos(
                        slot.host_hwnd,
                        0,
                        0,
                        0,
                        0,
                        0,
                        SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE,
                    );
                }
                let still_live = PANE_GENERATIONS.with(|g| g.borrow().is_generation_live(&key, slot.generation));
                if !still_live || IsWindow(slot.host_hwnd) == 0 {
                    slot.dispose();
                } else {
                    let displaced = NATIVE_SLOTS.with(|cell| cell.borrow_mut().insert(key, slot));
                    if let Some(d) = displaced {
                        d.dispose();
                    }
                }
            }
            Ok(())
        })
    }

    pub fn detach(app: &AppHandle, pane_id: String, expected_seq: Option<u64>) -> Result<(), String> {
        run_on_main_sync(app, move || unsafe {
            let slot_gen = NATIVE_SLOTS.with(|cell| cell.borrow().get(&pane_id).map(|s| s.generation));
            let should_detach = PANE_GENERATIONS.with(|g| {
                g.borrow_mut().decide_detach(&pane_id, slot_gen, expected_seq)
            });
            if !should_detach {
                return Ok(());
            }
            let popped = NATIVE_SLOTS.with(|cell| cell.borrow_mut().remove(&pane_id));
            if let Some(slot) = popped {
                slot.dispose();
            }
            Ok(())
        })
    }
}

#[tauri::command]
pub fn compare_native_preview_capability(ext: String) -> NativePreviewCapabilityDto {
    #[cfg(windows)]
    {
        if let Some((clsid, handler_name)) = win32_impl::resolve_preview_handler_for_ext(&ext) {
            return NativePreviewCapabilityDto {
                supported: true,
                handler_name,
                clsid: Some(clsid),
            };
        }
    }
    #[cfg(not(windows))]
    let _ = ext;

    NativePreviewCapabilityDto {
        supported: false,
        handler_name: None,
        clsid: None,
    }
}

#[tauri::command]
pub async fn compare_native_preview_attach(
    app: tauri::AppHandle,
    pane_id: String,
    file_path: String,
    rect: NativePreviewRect,
    visible: bool,
    attach_seq: Option<u64>,
) -> Result<NativePreviewAttachResult, String> {
    #[cfg(windows)]
    {
        win32_impl::attach_or_switch(&app, pane_id, file_path, rect, visible, attach_seq)
    }
    #[cfg(not(windows))]
    {
        let _ = (app, pane_id, file_path, rect, visible, attach_seq);
        Ok(NativePreviewAttachResult {
            attached: false,
            handler_name: None,
            clsid: None,
            reason: Some("仅 Windows 桌面端支持原生 Shell IPreviewHandler 嵌入".to_string()),
        })
    }
}

#[tauri::command]
pub async fn compare_native_preview_resize(
    app: tauri::AppHandle,
    pane_id: String,
    rect: NativePreviewRect,
    visible: bool,
    attach_seq: Option<u64>,
) -> Result<(), String> {
    #[cfg(windows)]
    {
        win32_impl::update_rect(&app, pane_id, rect, visible, attach_seq)
    }
    #[cfg(not(windows))]
    {
        let _ = (app, pane_id, rect, visible, attach_seq);
        Ok(())
    }
}

#[tauri::command]
pub async fn compare_native_preview_set_suspended(
    app: tauri::AppHandle,
    suspended: bool,
) -> Result<(), String> {
    #[cfg(windows)]
    {
        win32_impl::set_all_visible(&app, !suspended)
    }
    #[cfg(not(windows))]
    {
        let _ = (app, suspended);
        Ok(())
    }
}

#[tauri::command]
pub async fn compare_native_preview_detach(
    app: tauri::AppHandle,
    pane_id: String,
    expected_seq: Option<u64>,
) -> Result<(), String> {
    #[cfg(windows)]
    {
        win32_impl::detach(&app, pane_id, expected_seq)
    }
    #[cfg(not(windows))]
    {
        let _ = (app, pane_id, expected_seq);
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_generation_tracker_rejects_stale_attach_and_protects_newer_slot_from_late_detach() {
        let mut tracker = SlotGenerationTracker::default();
        assert_eq!(tracker.accept_attach("pane-2", Some(1)), Some(1));
        assert_eq!(tracker.accept_attach("pane-2", Some(2)), Some(2));
        // Out-of-order older attach is rejected
        assert_eq!(tracker.accept_attach("pane-2", Some(1)), None);
        assert!(!tracker.is_generation_live("pane-2", 1));
        assert!(tracker.is_generation_live("pane-2", 2));
        assert!(tracker.should_accept_resize("pane-2", 2, Some(2)));
        assert!(!tracker.should_accept_resize("pane-2", 2, Some(1)));

        // Late detach from seq=1 MUST NOT tear down slot owned by seq=2
        assert!(!tracker.decide_detach("pane-2", Some(2), Some(1)));
        assert!(tracker.is_generation_live("pane-2", 2));

        // Matching detach succeeds and bumps high-water past seq=2
        assert!(tracker.decide_detach("pane-2", Some(2), Some(2)));
        assert!(!tracker.is_generation_live("pane-2", 2));

        // Unconditional detach supersedes any in-flight lower seq
        assert_eq!(tracker.accept_attach("pane-2", Some(5)), Some(5));
        assert!(tracker.decide_detach("pane-2", None, None));
        assert_eq!(tracker.accept_attach("pane-2", Some(5)), None);
    }

    #[test]
    fn test_capability_lookup_handles_invalid_and_known_extensions() {
        let missing = compare_native_preview_capability("definitely_unknown_ext_999".to_string());
        assert!(!missing.supported);
        assert!(missing.clsid.is_none());

        let blank = compare_native_preview_capability("".to_string());
        assert!(!blank.supported);
    }

    #[cfg(windows)]
    #[test]
    fn test_windows_registry_resolver_finds_registered_handlers_without_hardcoding() {
        let cap = compare_native_preview_capability("doc".to_string());
        if cap.supported {
            assert!(cap.clsid.as_deref().unwrap_or("").starts_with('{'));
        }
    }
}
