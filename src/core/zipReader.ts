import { AppError, MAX_FILE_SIZE_BYTES } from './privacy';

interface ZipEntry {
  name: string;
  compressionMethod: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
}

const EOCD_SIGNATURE = 0x06054b50;
const CD_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;

function findEocdOffset(view: DataView, byteLength: number): number {
  const minOffset = Math.max(0, byteLength - 65557);
  for (let offset = byteLength - 22; offset >= minOffset; offset -= 1) {
    if (view.getUint32(offset, true) === EOCD_SIGNATURE) {
      return offset;
    }
  }
  return -1;
}

function isTargetJsonEntry(name: string): number {
  const lower = name.toLowerCase();
  if (lower.endsWith('/') || lower.startsWith('__macosx/')) {
    return 0;
  }
  if (lower === 'result.json' || lower.endsWith('/result.json')) {
    return 2;
  }
  if (lower.endsWith('.json')) {
    return 1;
  }
  return 0;
}

// ZIP headers are random-access. Read only the footer, directory windows
// and local header before streaming the selected file.
export async function openZipJson(file: Blob) {
  const footer = new DataView(await file.slice(-65557).arrayBuffer());
  const eocdOffset = findEocdOffset(footer, footer.byteLength);
  if (eocdOffset < 0) {
    throw new AppError('INVALID_ZIP');
  }

  const diskNumber = footer.getUint16(eocdOffset + 4, true);
  const cdDisk = footer.getUint16(eocdOffset + 6, true);
  const totalEntries = footer.getUint16(eocdOffset + 10, true);
  const cdSize = footer.getUint32(eocdOffset + 12, true);
  const cdOffset = footer.getUint32(eocdOffset + 16, true);

  if (
    diskNumber !== 0 ||
    cdDisk !== 0 ||
    cdOffset + cdSize > file.size - footer.byteLength + eocdOffset
  ) {
    throw new AppError('INVALID_ZIP');
  }

  let bestEntry: ZipEntry | null = null;
  let bestScore = 0;
  let cursor = cdOffset;
  const end = cdOffset + cdSize;
  let base = 0;
  let view = new DataView(new ArrayBuffer(0));
  const decoder = new TextDecoder();

  for (let i = 0; i < totalEntries; i += 1) {
    if (cursor + 46 > end) {
      throw new AppError('INVALID_ZIP');
    }
    // A directory record has a 46-byte header and at most 65535 name bytes.
    if (base + view.byteLength < Math.min(end, cursor + 46 + 65535)) {
      base = cursor;
      view = new DataView(await file.slice(base, Math.min(base + 262144, end)).arrayBuffer());
    }
    const offset = cursor - base;
    if (view.getUint32(offset, true) !== CD_SIGNATURE) {
      throw new AppError('INVALID_ZIP');
    }

    const compressionMethod = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const uncompressedSize = view.getUint32(offset + 24, true);
    const nameLen = view.getUint16(offset + 28, true);
    const extraLen = view.getUint16(offset + 30, true);
    const commentLen = view.getUint16(offset + 32, true);
    const localHeaderOffset = view.getUint32(offset + 42, true);

    const nameStart = cursor + 46;
    const nameEnd = nameStart + nameLen;
    if (nameEnd + extraLen + commentLen > end) {
      throw new AppError('INVALID_ZIP');
    }

    const name = decoder.decode(new Uint8Array(view.buffer, nameStart - base, nameLen));
    const score = isTargetJsonEntry(name);
    if (score > bestScore) {
      bestScore = score;
      bestEntry = {
        name,
        compressionMethod,
        compressedSize,
        uncompressedSize,
        localHeaderOffset,
      };
    }

    cursor = nameEnd + extraLen + commentLen;
  }

  if (!bestEntry) {
    throw new AppError('INVALID_ZIP');
  }

  if (bestEntry.uncompressedSize > MAX_FILE_SIZE_BYTES) {
    throw new AppError('FILE_TOO_LARGE');
  }

  const lh = bestEntry.localHeaderOffset;
  const header = new DataView(await file.slice(lh, lh + 30).arrayBuffer());
  if (header.byteLength < 30 || header.getUint32(0, true) !== LOCAL_SIGNATURE) {
    throw new AppError('INVALID_ZIP');
  }
  const dataStart = lh + 30 + header.getUint16(26, true) + header.getUint16(28, true);
  const dataEnd = dataStart + bestEntry.compressedSize;
  if (dataEnd > cdOffset) throw new AppError('INVALID_ZIP');

  const compressed = file.slice(dataStart, dataEnd).stream();
  const { compressionMethod, uncompressedSize: size } = bestEntry;
  let stream: ReadableStream<Uint8Array>;
  if (compressionMethod === 0) {
    stream = compressed;
  } else if (compressionMethod === 8 && typeof DecompressionStream !== 'undefined') {
    stream = compressed.pipeThrough(new DecompressionStream('deflate-raw'));
  } else {
    throw new AppError('INVALID_ZIP');
  }

  let bytes = 0;
  const checked = stream.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      bytes += chunk.byteLength;
      if (bytes > size) throw new AppError('INVALID_ZIP');
      controller.enqueue(chunk);
    },
    flush() {
      if (bytes !== size) throw new AppError('INVALID_ZIP');
    },
  }));
  return { stream: checked, size };
}
