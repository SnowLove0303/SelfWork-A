/**
 * L3 Unified File Export / Import / Print ACL Bridge.
 * - Desktop (Tauri v2): Uses native Win32 comdlg32 Save/Open dialogs + Rust std::fs I/O + Explorer reveal.
 * - Browser / Headless Test: Uses delayed-revoke Blob download & native @media print isolation.
 */

export interface FileDialogFilter {
  name: string;
  extensions: string[];
}

export type SaveFileResult =
  | { status: 'saved'; path: string; isNativePath: boolean }
  | { status: 'cancelled' };

export interface PickedLocalFile {
  path: string;
  name: string;
  bytes: Uint8Array;
}

export function isTauriDesktopRuntime(): boolean {
  return (
    typeof window !== 'undefined' &&
    ('__TAURI_INTERNALS__' in window || '__TAURI__' in window)
  );
}

export function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function base64ToUint8Array(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function triggerWebBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1500);
}

export async function saveBinaryFile(options: {
  defaultName: string;
  bytes: Uint8Array;
  mime: string;
  filters: FileDialogFilter[];
  title?: string;
}): Promise<SaveFileResult> {
  const { defaultName, bytes, mime, filters, title } = options;

  if (isTauriDesktopRuntime()) {
    const { invoke } = await import('@tauri-apps/api/core');
    const savedPath = await invoke<string | null>('save_binary_file_dialog', {
      defaultName,
      filters,
      base64Content: uint8ArrayToBase64(bytes),
      title: title ?? '另存为',
    });
    if (!savedPath) {
      return { status: 'cancelled' };
    }
    return { status: 'saved', path: savedPath, isNativePath: true };
  }

  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  triggerWebBlobDownload(new Blob([copy], { type: mime }), defaultName);
  return { status: 'saved', path: defaultName, isNativePath: false };
}

export async function saveTextFile(options: {
  defaultName: string;
  content: string;
  mime: string;
  filters: FileDialogFilter[];
  title?: string;
}): Promise<SaveFileResult> {
  const encoder = new TextEncoder();
  return saveBinaryFile({
    defaultName: options.defaultName,
    bytes: encoder.encode(options.content),
    mime: options.mime,
    filters: options.filters,
    title: options.title,
  });
}

export function svgToPngBytes(
  svg: string,
  width: number,
  height: number,
  scale = 2
): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const svgBlob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        URL.revokeObjectURL(url);
        reject(new Error('CANVAS_CONTEXT_UNAVAILABLE'));
        return;
      }
      ctx.scale(scale, scale);
      ctx.drawImage(img, 0, 0);
      canvas.toBlob(
        async (pngBlob) => {
          URL.revokeObjectURL(url);
          if (!pngBlob) {
            reject(new Error('PNG_ENCODE_FAILED'));
            return;
          }
          try {
            const buf = await pngBlob.arrayBuffer();
            resolve(new Uint8Array(buf));
          } catch (err) {
            reject(err instanceof Error ? err : new Error('PNG_BUFFER_FAILED'));
          }
        },
        'image/png'
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('SVG_RENDER_FAILED'));
    };
    img.src = url;
  });
}

export async function saveSvgAsPng(
  svg: string,
  width: number,
  height: number,
  filename: string,
  scale = 2
): Promise<SaveFileResult> {
  const pngBytes = await svgToPngBytes(svg, width, height, scale);
  return saveBinaryFile({
    defaultName: filename,
    bytes: pngBytes,
    mime: 'image/png',
    filters: [{ name: 'PNG 图像', extensions: ['png'] }],
    title: '导出高清 PNG',
  });
}

export async function pickLocalFileWithDialog(options: {
  filters: FileDialogFilter[];
  title?: string;
}): Promise<{ handled: boolean; file?: PickedLocalFile }> {
  if (!isTauriDesktopRuntime()) {
    return { handled: false };
  }
  const { invoke } = await import('@tauri-apps/api/core');
  const picked = await invoke<{
    path: string;
    name: string;
    base64_content: string;
  } | null>('open_binary_file_dialog', {
    filters: options.filters,
    title: options.title ?? '选择导入文件',
  });
  if (!picked) {
    return { handled: true };
  }
  return {
    handled: true,
    file: {
      path: picked.path,
      name: picked.name,
      bytes: base64ToUint8Array(picked.base64_content),
    },
  };
}

export async function revealSavedFile(path: string): Promise<boolean> {
  if (!path || !isTauriDesktopRuntime()) return false;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('reveal_in_explorer', { path });
    return true;
  } catch {
    return false;
  }
}

export function printSvgDocument(svg: string, title: string): void {
  const existing = document.getElementById('vk-mindmap-print-sheet');
  if (existing) existing.remove();

  const sheet = document.createElement('div');
  sheet.id = 'vk-mindmap-print-sheet';
  sheet.className = 'vk-print-only';
  sheet.innerHTML = svg;
  document.body.appendChild(sheet);

  const prevTitle = document.title;
  document.title = title || prevTitle;

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    window.removeEventListener('afterprint', cleanup);
    document.title = prevTitle;
    sheet.remove();
  };

  window.addEventListener('afterprint', cleanup);
  window.setTimeout(() => {
    window.print();
    window.setTimeout(cleanup, 60_000);
  }, 60);
}
