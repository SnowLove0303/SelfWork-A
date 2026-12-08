/**
 * L2 Zero-Dependency RFC 1951 / PKZIP Codec (Browser + Node 22+ universal).
 * Uses Web CompressionStream('deflate-raw') / DecompressionStream('deflate-raw')
 * and L0 IEEE 802.3 CRC-32 polynomial (0xEDB88320).
 */

const PKZIP_LOCAL_SIG = 0x04034b50;
const PKZIP_CENTRAL_SIG = 0x02014b50;
const PKZIP_EOCD_SIG = 0x06054b50;
const PKZIP_UTF8_FLAG = 0x0800;
const METHOD_STORE = 0;
const METHOD_DEFLATE = 8;
const CRC32_POLY = 0xedb88320;

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? CRC32_POLY ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('utf-8');

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export interface ZipEntryInput {
  name: string;
  data: Uint8Array;
}

export type ZipDecodeResult =
  | { ok: true; entries: Map<string, Uint8Array> }
  | { ok: false; error: string };

async function transformStreamBytes(
  input: Uint8Array,
  stream: CompressionStream | DecompressionStream
): Promise<Uint8Array> {
  const writer = stream.writable.getWriter();
  const copy = new Uint8Array(input.byteLength);
  copy.set(input);
  const writePromise = writer.write(copy).then(() => writer.close());
  const reader = stream.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      total += value.byteLength;
    }
  }
  await writePromise;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

async function deflateRaw(data: Uint8Array): Promise<Uint8Array> {
  if (data.byteLength === 0) return new Uint8Array(0);
  return transformStreamBytes(data, new CompressionStream('deflate-raw'));
}

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  if (data.byteLength === 0) return new Uint8Array(0);
  return transformStreamBytes(data, new DecompressionStream('deflate-raw'));
}

export async function encodeZip(entries: ZipEntryInput[]): Promise<Uint8Array> {
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let localOffset = 0;

  for (const entry of entries) {
    const safeName = entry.name.replace(/^\/+/, '');
    const nameBytes = textEncoder.encode(safeName);
    const raw = entry.data;
    const checksum = crc32(raw);

    let payload = raw;
    let method = METHOD_STORE;
    if (raw.byteLength > 32 && typeof CompressionStream === 'function') {
      const deflated = await deflateRaw(raw);
      if (deflated.byteLength < raw.byteLength) {
        payload = deflated;
        method = METHOD_DEFLATE;
      }
    }

    const localHeader = new Uint8Array(30 + nameBytes.byteLength);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, PKZIP_LOCAL_SIG, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, PKZIP_UTF8_FLAG, true);
    lv.setUint16(8, method, true);
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0x5421, true);
    lv.setUint32(14, checksum, true);
    lv.setUint32(18, payload.byteLength, true);
    lv.setUint32(22, raw.byteLength, true);
    lv.setUint16(26, nameBytes.byteLength, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    const centralHeader = new Uint8Array(46 + nameBytes.byteLength);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, PKZIP_CENTRAL_SIG, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, PKZIP_UTF8_FLAG, true);
    cv.setUint16(10, method, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x5421, true);
    cv.setUint32(16, checksum, true);
    cv.setUint32(20, payload.byteLength, true);
    cv.setUint32(24, raw.byteLength, true);
    cv.setUint16(28, nameBytes.byteLength, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, localOffset, true);
    centralHeader.set(nameBytes, 46);

    localParts.push(localHeader, payload);
    centralParts.push(centralHeader);
    localOffset += localHeader.byteLength + payload.byteLength;
  }

  let centralSize = 0;
  for (const part of centralParts) centralSize += part.byteLength;

  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, PKZIP_EOCD_SIG, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, localOffset, true);
  ev.setUint16(20, 0, true);

  const totalSize = localOffset + centralSize + eocd.byteLength;
  const out = new Uint8Array(totalSize);
  let pos = 0;
  for (const part of localParts) {
    out.set(part, pos);
    pos += part.byteLength;
  }
  for (const part of centralParts) {
    out.set(part, pos);
    pos += part.byteLength;
  }
  out.set(eocd, pos);
  return out;
}

export async function decodeZip(bytes: Uint8Array): Promise<ZipDecodeResult> {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 22) {
    return { ok: false, error: 'INVALID_ZIP_ARCHIVE' };
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  // Locate EOCD scanning backwards within 65557 bytes
  const minEocd = Math.max(0, bytes.byteLength - 65557);
  let eocdPos = -1;
  for (let i = bytes.byteLength - 22; i >= minEocd; i--) {
    if (view.getUint32(i, true) === PKZIP_EOCD_SIG) {
      eocdPos = i;
      break;
    }
  }
  if (eocdPos < 0) {
    return { ok: false, error: 'INVALID_ZIP_ARCHIVE' };
  }

  const entryCount = view.getUint16(eocdPos + 10, true);
  const centralSize = view.getUint32(eocdPos + 12, true);
  const centralOffset = view.getUint32(eocdPos + 16, true);

  if (centralOffset + centralSize > bytes.byteLength) {
    return { ok: false, error: 'TRUNCATED_ZIP_CENTRAL_DIRECTORY' };
  }

  const entries = new Map<string, Uint8Array>();
  let cursor = centralOffset;

  for (let i = 0; i < entryCount; i++) {
    if (cursor + 46 > bytes.byteLength) {
      return { ok: false, error: 'TRUNCATED_ZIP_ENTRY' };
    }
    if (view.getUint32(cursor, true) !== PKZIP_CENTRAL_SIG) {
      return { ok: false, error: 'CORRUPT_ZIP_CENTRAL_HEADER' };
    }

    const method = view.getUint16(cursor + 10, true);
    const expectedCrc = view.getUint32(cursor + 16, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const nameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const localHeaderOffset = view.getUint32(cursor + 42, true);

    if (cursor + 46 + nameLen + extraLen + commentLen > bytes.byteLength) {
      return { ok: false, error: 'TRUNCATED_ZIP_ENTRY' };
    }

    const name = textDecoder.decode(
      bytes.subarray(cursor + 46, cursor + 46 + nameLen)
    );
    cursor += 46 + nameLen + extraLen + commentLen;

    if (name.includes('..') || name.startsWith('/')) {
      return { ok: false, error: 'UNSAFE_ZIP_ENTRY_PATH' };
    }
    if (name.endsWith('/')) continue;

    if (localHeaderOffset + 30 > bytes.byteLength) {
      return { ok: false, error: 'TRUNCATED_ZIP_LOCAL_HEADER' };
    }
    if (view.getUint32(localHeaderOffset, true) !== PKZIP_LOCAL_SIG) {
      return { ok: false, error: 'CORRUPT_ZIP_LOCAL_HEADER' };
    }

    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > bytes.byteLength) {
      return { ok: false, error: 'TRUNCATED_ZIP_PAYLOAD' };
    }

    const rawSlice = bytes.subarray(dataStart, dataEnd);
    let unpacked: Uint8Array;
    if (method === METHOD_STORE) {
      unpacked = new Uint8Array(rawSlice);
    } else if (method === METHOD_DEFLATE) {
      try {
        unpacked = await inflateRaw(rawSlice);
      } catch {
        return { ok: false, error: 'DEFLATE_DECODE_FAILED' };
      }
    } else {
      return { ok: false, error: `UNSUPPORTED_COMPRESSION_METHOD:${method}` };
    }

    if (crc32(unpacked) !== expectedCrc) {
      return { ok: false, error: 'CRC_MISMATCH' };
    }
    entries.set(name, unpacked);
  }

  return { ok: true, entries };
}
