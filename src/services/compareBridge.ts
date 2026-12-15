import type {
  CompareFileRef,
  DirectoryEntryItem,
  DocConversionInfo,
} from '../types/compare.ts';
import {
  COMPARE_SWITCH_POLICY,
  normalizeFileExtension,
} from '../components/compare/formatRegistry.ts';
import {
  extractDirLabel,
  parseDirectoryBreadcrumbs,
  resolveParentDirectoryPath,
  stripOuterPathQuotes,
} from '../utils/folderQueueEngine.ts';
import { createKeyedCircuitBreaker } from '../utils/switchCoalesceEngine.ts';
import type { FileStatFingerprint } from '../utils/compareSessionEngine.ts';

interface TauriDirEntryDto {
  name: string;
  path: string;
  parentDir: string;
  ext: string;
  isDir: boolean;
  sizeBytes: number;
  modifiedMs: number;
}

interface TauriDirListingDto {
  dirPath: string;
  parentPath: string | null;
  entries: TauriDirEntryDto[];
  truncated: boolean;
}

interface TauriFilePayloadDto {
  path: string;
  name: string;
  parentDir: string;
  ext: string;
  sizeBytes: number;
  modifiedMs: number;
  base64Content: string;
}

interface TauriPdfConvertDto {
  status: 'converted' | 'fallback_text' | 'unavailable';
  converterName?: string | null;
  reason?: string | null;
  pdfPath?: string | null;
  fallbackText?: string | null;
}

interface LocalApiDescriptor {
  host: string;
  port: number;
  token: string;
}

let cachedLocalApiPromise: Promise<LocalApiDescriptor | null> | null = null;

async function getLocalApiDescriptor(): Promise<LocalApiDescriptor | null> {
  if (!isDesktopTauriRuntime()) return null;
  if (!cachedLocalApiPromise) {
    cachedLocalApiPromise = tauriInvoke<LocalApiDescriptor>('local_api_get_status')
      .then((info) => (info && info.port && info.token ? info : null))
      .catch(() => {
        cachedLocalApiPromise = null;
        return null;
      });
  }
  return cachedLocalApiPromise;
}

export async function getLocalRawStreamUrl(absFilePath: string): Promise<string | null> {
  if (!isDesktopTauriRuntime() || !absFilePath) return null;
  const info = await getLocalApiDescriptor();
  if (!info) return null;
  return `http://127.0.0.1:${info.port}/api/compare/raw?path=${encodeURIComponent(
    absFilePath
  )}&token=${encodeURIComponent(info.token)}`;
}

export interface CompareDirectoryResult {
  dirPath: string;
  parentPath: string | null;
  entries: DirectoryEntryItem[];
  truncated: boolean;
}

const browserFileStore = new Map<string, { ref: CompareFileRef; bytes: Uint8Array }>();
const browserDirectoryStore = new Map<string, DirectoryEntryItem[]>();

function normalizeVirtualDirectoryKey(dirPath: string): string {
  const clean = stripOuterPathQuotes(dirPath);
  const crumbs = parseDirectoryBreadcrumbs(clean);
  if (crumbs.length > 0) {
    return crumbs[crumbs.length - 1].path;
  }
  return clean.replace(/[\\/]+$/, '');
}

function ensureBrowserDirectoryHierarchy(dirPath: string): void {
  const crumbs = parseDirectoryBreadcrumbs(dirPath);
  for (let i = 0; i < crumbs.length; i += 1) {
    const curPath = crumbs[i].path;
    if (!browserDirectoryStore.has(curPath)) {
      browserDirectoryStore.set(curPath, []);
    }
    if (i > 0) {
      const parentPath = crumbs[i - 1].path;
      const parentEntries = browserDirectoryStore.get(parentPath) ?? [];
      if (!parentEntries.some((e) => e.isDir && e.path === curPath)) {
        browserDirectoryStore.set(parentPath, [
          ...parentEntries,
          {
            name: extractDirLabel(curPath),
            path: curPath,
            parentDir: parentPath,
            ext: '',
            isDir: true,
            sizeBytes: 0,
            modifiedMs: Date.now(),
            sourceKind: 'browser_file',
          },
        ]);
      }
    }
  }
}

async function tauriInvoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core');
  return await invoke<T>(cmd, args);
}

export function isDesktopTauriRuntime(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean((window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__)
  );
}

export function base64ToUint8Array(b64: string): Uint8Array {
  const binary = atob(b64);
  const len = binary.length;
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export async function registerBrowserFiles(
  files: FileList | File[],
  virtualDirOverride?: string
): Promise<{ dirPath: string; fileRefs: CompareFileRef[] }> {
  const arr = Array.from(files);
  const grouped = new Map<string, DirectoryEntryItem[]>();
  const fileRefs: CompareFileRef[] = [];
  let firstDir = virtualDirOverride || 'browser://picked-files';

  for (let i = 0; i < arr.length; i++) {
    const file = arr[i];
    const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || '';
    const relDir = rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : '';
    const dirPath = virtualDirOverride || (relDir ? `browser://${relDir}` : 'browser://picked-files');
    if (i === 0) firstDir = dirPath;

    const fullPath = `${dirPath}/${file.name}`;
    const ext = normalizeFileExtension(file.name);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const ref: CompareFileRef = {
      id: `browser_file:${fullPath}`,
      sourceKind: 'browser_file',
      name: file.name,
      ext,
      path: fullPath,
      parentDir: dirPath,
      sizeBytes: file.size,
      modifiedMs: file.lastModified || Date.now(),
    };

    browserFileStore.set(fullPath, { ref, bytes });
    fileRefs.push(ref);

    const list = grouped.get(dirPath) ?? [];
    list.push({
      name: file.name,
      path: fullPath,
      parentDir: dirPath,
      ext,
      isDir: false,
      sizeBytes: file.size,
      modifiedMs: file.lastModified || Date.now(),
      sourceKind: 'browser_file',
    });
    grouped.set(dirPath, list);
  }

  for (const [dir, entries] of grouped.entries()) {
    ensureBrowserDirectoryHierarchy(dir);
    const existing = browserDirectoryStore.get(dir) ?? [];
    const mergedMap = new Map(existing.map((e) => [e.path, e]));
    for (const entry of entries) {
      mergedMap.set(entry.path, entry);
    }
    browserDirectoryStore.set(dir, Array.from(mergedMap.values()));
  }

  return { dirPath: firstDir, fileRefs };
}

export function registerSyntheticVirtualDirectory(
  dirPath: string,
  items: Array<{ name: string; bytes: Uint8Array; modifiedMs?: number }>
): CompareFileRef[] {
  const cleanDir = normalizeVirtualDirectoryKey(dirPath);
  const sep =
    cleanDir.endsWith('/') || cleanDir.endsWith('\\')
      ? ''
      : cleanDir.includes('\\') && !cleanDir.includes('://')
        ? '\\'
        : '/';
  const entries: DirectoryEntryItem[] = [];
  const refs: CompareFileRef[] = [];
  for (const item of items) {
    const fullPath = `${cleanDir}${sep}${item.name}`;
    const ext = normalizeFileExtension(item.name);
    const modifiedMs = item.modifiedMs ?? Date.now();
    const ref: CompareFileRef = {
      id: `browser_file:${fullPath}`,
      sourceKind: 'browser_file',
      name: item.name,
      ext,
      path: fullPath,
      parentDir: cleanDir,
      sizeBytes: item.bytes.byteLength,
      modifiedMs,
    };
    browserFileStore.set(fullPath, { ref, bytes: item.bytes });
    refs.push(ref);
    entries.push({
      name: item.name,
      path: fullPath,
      parentDir: cleanDir,
      ext,
      isDir: false,
      sizeBytes: item.bytes.byteLength,
      modifiedMs,
      sourceKind: 'browser_file',
    });
  }
  ensureBrowserDirectoryHierarchy(cleanDir);
  const existing = browserDirectoryStore.get(cleanDir) ?? [];
  const mergedMap = new Map(existing.map((e) => [e.path, e]));
  for (const entry of entries) {
    mergedMap.set(entry.path, entry);
  }
  browserDirectoryStore.set(cleanDir, Array.from(mergedMap.values()));
  return refs;
}

export function listVirtualDirectories(): string[] {
  return Array.from(browserDirectoryStore.keys());
}

export async function listCompareDirectory(
  dirPath: string,
  includeSubdirs = false
): Promise<CompareDirectoryResult> {
  const clean = stripOuterPathQuotes(dirPath);
  if (!clean) {
    throw new Error('目录路径不能为空');
  }

  const normalizedVirtualKey = normalizeVirtualDirectoryKey(clean);
  if (clean.startsWith('browser://') || browserDirectoryStore.has(normalizedVirtualKey)) {
    const entries = browserDirectoryStore.get(normalizedVirtualKey);
    if (!entries) {
      throw new Error(`虚拟目录不存在或尚未加载: ${clean}`);
    }
    const collected: DirectoryEntryItem[] = [...entries];
    if (includeSubdirs) {
      const visited = new Set<string>([normalizedVirtualKey]);
      const queue = entries.filter((e) => e.isDir).map((e) => e.path);
      while (queue.length > 0) {
        const subPath = queue.shift()!;
        if (visited.has(subPath)) continue;
        visited.add(subPath);
        const subEntries = browserDirectoryStore.get(subPath) ?? [];
        for (const subEntry of subEntries) {
          if (!subEntry.isDir) {
            collected.push(subEntry);
          } else if (!visited.has(subEntry.path)) {
            queue.push(subEntry.path);
          }
        }
      }
    }
    return {
      dirPath: normalizedVirtualKey,
      parentPath: resolveParentDirectoryPath(normalizedVirtualKey),
      entries: collected,
      truncated: false,
    };
  }

  if (!isDesktopTauriRuntime()) {
    throw new Error('当前为 Web 预览模式，请使用“导入文件夹 / 选择文件”加载本地文档');
  }

  const dto = await tauriInvoke<TauriDirListingDto>('compare_list_directory', {
    dirPath: clean,
    includeSubdirs,
  });

  return {
    dirPath: dto.dirPath,
    parentPath: dto.parentPath,
    entries: dto.entries.map((e) => ({
      ...e,
      sourceKind: 'local_file',
    })),
    truncated: dto.truncated,
  };
}

type TauriPathResolveDto =
  | { kind: 'dir'; listing: TauriDirListingDto }
  | { kind: 'file'; listing: TauriDirListingDto; selectedFilePath: string };

function mapDirListingDto(dto: TauriDirListingDto): CompareDirectoryResult {
  return {
    dirPath: dto.dirPath,
    parentPath: dto.parentPath,
    entries: dto.entries.map((e) => ({
      ...e,
      sourceKind: 'local_file',
    })),
    truncated: dto.truncated,
  };
}

export async function resolveComparePathTarget(
  rawPath: string,
  includeSubdirs = false
): Promise<{
  kind: 'dir' | 'file';
  listing: CompareDirectoryResult;
  selectedFilePath?: string;
}> {
  const clean = stripOuterPathQuotes(rawPath);
  if (!clean) {
    throw new Error('路径不能为空');
  }

  const normalizedVirtualKey = normalizeVirtualDirectoryKey(clean);
  if (clean.startsWith('browser://') || browserDirectoryStore.has(normalizedVirtualKey)) {
    const fileHit = browserFileStore.get(clean);
    if (fileHit) {
      const listing = await listCompareDirectory(fileHit.ref.parentDir, includeSubdirs);
      return { kind: 'file', listing, selectedFilePath: fileHit.ref.path };
    }
    const listing = await listCompareDirectory(clean, includeSubdirs);
    return { kind: 'dir', listing };
  }

  if (!isDesktopTauriRuntime()) {
    throw new Error('当前为 Web 预览模式，请使用“导入文件夹 / 选择文件”加载本地文档');
  }

  const dto = await tauriInvoke<TauriPathResolveDto>('compare_resolve_path_target', {
    rawPath: clean,
    includeSubdirs,
  });
  if (dto.kind === 'file') {
    return {
      kind: 'file',
      listing: mapDirListingDto(dto.listing),
      selectedFilePath: dto.selectedFilePath,
    };
  }
  return {
    kind: 'dir',
    listing: mapDirListingDto(dto.listing),
  };
}

export async function pickCompareDirectory(initialDir?: string): Promise<string | null> {
  if (!isDesktopTauriRuntime()) return null;
  return await tauriInvoke<string | null>('compare_pick_directory', {
    title: '选择多栏对比文件夹',
    initialDir: initialDir ? stripOuterPathQuotes(initialDir) : undefined,
  });
}

export async function pickCompareFile(): Promise<CompareFileRef | null> {
  if (!isDesktopTauriRuntime()) return null;
  const pickedPath = await tauriInvoke<string | null>('compare_pick_files', {
    title: '选择要对比的文档',
    filters: [
      {
        name: '多栏支持文档',
        extensions: ['docx', 'doc', 'md', 'markdown', 'txt', 'pdf', 'xlsx', 'xls', 'csv', 'json', 'log'],
      },
      { name: 'Word 文档', extensions: ['docx', 'doc'] },
      { name: 'PDF 文档', extensions: ['pdf'] },
      { name: '表格文件', extensions: ['xlsx', 'xls', 'csv'] },
      { name: 'Markdown / 文本', extensions: ['md', 'markdown', 'txt', 'log', 'json'] },
    ],
  });
  if (!pickedPath) return null;
  const payload = await tauriInvoke<TauriFilePayloadDto>('compare_read_local_file', {
    filePath: pickedPath,
  });
  return {
    id: `local_file:${payload.path}`,
    sourceKind: 'local_file',
    name: payload.name,
    ext: payload.ext,
    path: payload.path,
    parentDir: payload.parentDir,
    sizeBytes: payload.sizeBytes,
    modifiedMs: payload.modifiedMs,
  };
}

export async function readCompareFileBytes(
  fileRef: CompareFileRef,
  signal?: AbortSignal
): Promise<{ bytes: Uint8Array; updatedRef: CompareFileRef }> {
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }
  if (fileRef.sourceKind === 'browser_file') {
    const cached = browserFileStore.get(fileRef.path);
    if (!cached) {
      throw new Error(`浏览器内存文件已失效（${fileRef.name}），请重新拖入或选择文件夹`);
    }
    return { bytes: cached.bytes, updatedRef: cached.ref };
  }

  if (fileRef.sourceKind === 'internal_doc') {
    return { bytes: new Uint8Array(0), updatedRef: fileRef };
  }

  if (!isDesktopTauriRuntime()) {
    throw new Error(`无法在 Web 预览模式下直接读取磁盘路径 ${fileRef.path}`);
  }

  const dto = await tauriInvoke<TauriFilePayloadDto>('compare_read_local_file', {
    filePath: fileRef.path,
  });
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }
  const bytes = base64ToUint8Array(dto.base64Content);
  return {
    bytes,
    updatedRef: {
      ...fileRef,
      name: dto.name,
      ext: dto.ext,
      path: dto.path,
      parentDir: dto.parentDir,
      sizeBytes: dto.sizeBytes,
      modifiedMs: dto.modifiedMs,
    },
  };
}

export async function fetchCompareFileBytesFast(
  fileRef: CompareFileRef,
  signal?: AbortSignal
): Promise<{ bytes: Uint8Array; updatedRef: CompareFileRef; streamUrl?: string }> {
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }
  if (fileRef.sourceKind === 'local_file' && isDesktopTauriRuntime()) {
    const streamUrl = await getLocalRawStreamUrl(fileRef.path);
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    if (streamUrl) {
      try {
        const res = await fetch(streamUrl, { signal });
        if (res.ok) {
          const buf = await res.arrayBuffer();
          return { bytes: new Uint8Array(buf), updatedRef: fileRef, streamUrl };
        }
      } catch (err) {
        if (signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
          throw err;
        }
        // Fallback to Tauri IPC command when local HTTP is unreachable
      }
    }
  }
  return readCompareFileBytes(fileRef, signal);
}

export async function convertOfficeToPdf(fileRef: CompareFileRef): Promise<{
  info: DocConversionInfo;
  pdfPath?: string;
  streamUrl?: string;
  fallbackText?: string;
}> {
  if (fileRef.sourceKind === 'browser_file') {
    const cached = browserFileStore.get(fileRef.path);
    const raw = cached?.bytes ?? new Uint8Array(0);
    const extracted = extractPrintableRunsFallback(raw);
    return {
      info: {
        status: extracted ? 'fallback_text' : 'unavailable',
        reason: 'Web 预览模式不支持调用本机 Word/LibreOffice 转换 .doc，桌面端打开可直转 PDF 原貌预览。',
      },
      fallbackText: extracted || undefined,
    };
  }

  if (!isDesktopTauriRuntime()) {
    return {
      info: {
        status: 'unavailable',
        reason: '当前环境未挂载桌面内核，无法调用本机 Office/LibreOffice 排版引擎。',
      },
    };
  }

  const dto = await tauriInvoke<TauriPdfConvertDto>('compare_convert_office_to_pdf', {
    filePath: fileRef.path,
  });

  if (dto.status === 'converted' && dto.pdfPath) {
    const streamUrl = (await getLocalRawStreamUrl(dto.pdfPath)) ?? undefined;
    return {
      info: {
        status: 'converted',
        converterName: dto.converterName ?? 'Office',
      },
      pdfPath: dto.pdfPath,
      streamUrl,
    };
  }

  return {
    info: {
      status: dto.status,
      reason: dto.reason ?? undefined,
    },
    fallbackText: dto.fallbackText ?? undefined,
  };
}

const prewarmedDirectoriesSet = new Set<string>();

export async function probeCachedOfficePdf(fileRef: CompareFileRef): Promise<{
  info: DocConversionInfo;
  pdfPath?: string;
  streamUrl?: string;
  fallbackText?: string;
}> {
  if (fileRef.sourceKind !== 'local_file' || !isDesktopTauriRuntime()) {
    return convertOfficeToPdf(fileRef);
  }
  const dto = await tauriInvoke<TauriPdfConvertDto>('compare_probe_cached_office_pdf', {
    filePath: fileRef.path,
  });
  if (dto.status === 'converted' && dto.pdfPath) {
    const streamUrl = (await getLocalRawStreamUrl(dto.pdfPath)) ?? undefined;
    return {
      info: {
        status: 'converted',
        converterName: dto.converterName ?? 'Cache',
      },
      pdfPath: dto.pdfPath,
      streamUrl,
    };
  }
  return {
    info: {
      status: dto.status,
      reason: dto.reason ?? undefined,
    },
    fallbackText: dto.fallbackText ?? undefined,
  };
}

export function prewarmOfficePdfsInDirectory(dirPath: string, entries: DirectoryEntryItem[]): void {
  if (!isDesktopTauriRuntime() || prewarmedDirectoriesSet.has(dirPath)) return;
  const docPaths = entries
    .filter((e) => !e.isDir && e.ext === 'doc' && e.sourceKind === 'local_file')
    .map((e) => e.path);
  if (docPaths.length === 0) return;
  prewarmedDirectoriesSet.add(dirPath);
  void tauriInvoke<number>('compare_prewarm_office_pdfs', { paths: docPaths }).catch(() => {
    prewarmedDirectoriesSet.delete(dirPath);
  });
}

function isOle2NoiseRun(text: string): boolean {
  const lower = text.toLowerCase();
  return (
    lower.includes('summaryinformation') ||
    lower.includes('documentsummaryinformation') ||
    lower.includes('wpscustomdata') ||
    lower.includes('worddocument') ||
    lower.includes('root entry') ||
    lower.includes('0table') ||
    lower.includes('1table') ||
    lower.includes('msoproductbuildver')
  );
}

function extractPrintableRunsFallback(bytes: Uint8Array): string {
  const chunks: string[] = [];
  let run = '';
  for (let i = 0; i + 1 < bytes.length; i += 2) {
    const code = bytes[i] | (bytes[i + 1] << 8);
    const ok =
      (code >= 0x20 && code <= 0x7e) ||
      (code >= 0x4e00 && code <= 0x9fff) ||
      code === 0x0a ||
      code === 0x0d;
    if (ok) {
      run += String.fromCharCode(code);
    } else {
      const cleaned = run.trim();
      if (cleaned.length >= 8 && !isOle2NoiseRun(cleaned)) chunks.push(cleaned);
      run = '';
    }
  }
  const tail = run.trim();
  if (tail.length >= 8 && !isOle2NoiseRun(tail)) chunks.push(tail);
  return chunks.join('\n').slice(0, 12000);
}

export interface NativePreviewRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface NativePreviewCapability {
  supported: boolean;
  handlerName?: string | null;
  clsid?: string | null;
}

export interface NativePreviewAttachResult {
  attached: boolean;
  timedOut?: boolean;
  handlerName?: string | null;
  clsid?: string | null;
  reason?: string | null;
}

export interface NativePreviewTestDouble {
  getCapability: (ext: string) => Promise<NativePreviewCapability>;
  attach: (
    paneId: string,
    filePath: string,
    rect: NativePreviewRect,
    visible: boolean,
    attachSeq?: number,
    timeoutMs?: number
  ) => Promise<NativePreviewAttachResult>;
}

const nativeCapCache = new Map<string, Promise<NativePreviewCapability>>();
const nativeHandlerBreaker = createKeyedCircuitBreaker();
let nativePreviewTestDouble: NativePreviewTestDouble | null = null;

export function setNativePreviewTestDouble(handler: NativePreviewTestDouble | null): void {
  nativePreviewTestDouble = handler;
  nativeCapCache.clear();
}

export function isNativePreviewRuntimeEnabled(sourceKind: CompareFileRef['sourceKind']): boolean {
  if (nativePreviewTestDouble) return true;
  return isDesktopTauriRuntime() && sourceKind === 'local_file';
}

export function resolveNativeBreakerKey(
  clsid: string | null | undefined,
  extOrName: string
): string {
  const cleanClsid = String(clsid || '').trim();
  if (cleanClsid) return cleanClsid;
  return normalizeFileExtension(extOrName);
}

export function isNativeHandlerTripped(clsidOrExt?: string | null): boolean {
  if (!clsidOrExt) return false;
  return nativeHandlerBreaker.isOpen(clsidOrExt);
}

export function tripNativeHandler(
  clsidOrExt: string,
  cooldownMs = COMPARE_SWITCH_POLICY.nativeCircuitBreakerCooldownMs
): void {
  nativeHandlerBreaker.trip(clsidOrExt, cooldownMs);
}

export function resetNativeHandler(clsidOrExt?: string): void {
  nativeHandlerBreaker.reset(clsidOrExt);
}

export async function getNativePreviewCapability(extOrName: string): Promise<NativePreviewCapability> {
  const cleanExt = normalizeFileExtension(extOrName);
  if (!cleanExt) return { supported: false };
  if (nativePreviewTestDouble) {
    return await nativePreviewTestDouble.getCapability(cleanExt);
  }
  if (!isDesktopTauriRuntime()) {
    return { supported: false };
  }
  const cached = nativeCapCache.get(cleanExt);
  if (cached) return cached;

  const req = tauriInvoke<NativePreviewCapability>('compare_native_preview_capability', {
    ext: cleanExt,
  }).catch(() => ({ supported: false }));
  nativeCapCache.set(cleanExt, req);
  return req;
}

export async function attachNativePreviewSlot(
  paneId: string,
  filePath: string,
  rect: NativePreviewRect,
  visible: boolean,
  attachSeq?: number,
  timeoutMs = COMPARE_SWITCH_POLICY.nativeAttachTimeoutMs
): Promise<NativePreviewAttachResult> {
  let res: NativePreviewAttachResult;
  if (nativePreviewTestDouble) {
    res = await nativePreviewTestDouble.attach(
      paneId,
      filePath,
      rect,
      visible,
      attachSeq,
      timeoutMs
    );
  } else if (!isDesktopTauriRuntime()) {
    return { attached: false, timedOut: false, reason: '非桌面运行环境' };
  } else {
    res = await tauriInvoke<NativePreviewAttachResult>('compare_native_preview_attach', {
      paneId,
      filePath,
      rect,
      visible,
      attachSeq,
      timeoutMs,
    });
  }

  if (res.timedOut) {
    const breakerKey = res.clsid || normalizeFileExtension(filePath);
    if (breakerKey) {
      tripNativeHandler(breakerKey, COMPARE_SWITCH_POLICY.nativeCircuitBreakerCooldownMs);
    }
  }
  return res;
}

export async function resizeNativePreviewSlot(
  paneId: string,
  rect: NativePreviewRect,
  visible: boolean,
  attachSeq?: number
): Promise<void> {
  if (!isDesktopTauriRuntime()) return;
  await tauriInvoke('compare_native_preview_resize', { paneId, rect, visible, attachSeq }).catch(() => undefined);
}

export async function setNativePreviewsSuspended(suspended: boolean): Promise<void> {
  if (!isDesktopTauriRuntime()) return;
  await tauriInvoke('compare_native_preview_set_suspended', { suspended }).catch(() => undefined);
}

export async function detachNativePreviewSlot(paneId: string, expectedSeq?: number): Promise<void> {
  if (!isDesktopTauriRuntime()) return;
  await tauriInvoke('compare_native_preview_detach', { paneId, expectedSeq }).catch(() => undefined);
}

export async function statCompareLocalFiles(paths: string[]): Promise<FileStatFingerprint[]> {
  if (!isDesktopTauriRuntime() || paths.length === 0) return [];
  return await tauriInvoke<FileStatFingerprint[]>('compare_stat_files', { paths });
}

export async function revealOrLaunchExternalFile(filePath: string, openDirectly = false): Promise<void> {
  if (!isDesktopTauriRuntime()) return;
  if (openDirectly) {
    await tauriInvoke('launch_custom_target', { target: filePath });
  } else {
    await tauriInvoke('reveal_in_explorer', { path: filePath });
  }
}
