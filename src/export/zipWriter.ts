export interface ZipInputFile {
  name: string;
  data: Uint8Array;
}

const CRC_TABLE: Uint32Array = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.byteLength; i += 1) {
    const b = bytes[i] ?? 0;
    c = (CRC_TABLE[(c ^ b) & 0xff] ?? 0) ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * Упаковывает набор файлов в ZIP-архив (метод Store) полностью в памяти браузера.
 */
export function createZipBlob(files: ZipInputFile[]): Blob {
  const encoder = new TextEncoder();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  const centralDir: Uint8Array<ArrayBuffer>[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = new Uint8Array(encoder.encode(file.name));
    const dataBytes = new Uint8Array(file.data);
    const crc = crc32(dataBytes);
    const size = dataBytes.byteLength;

    const localHeader = new ArrayBuffer(30);
    const lh = new DataView(localHeader);
    lh.setUint32(0, 0x04034b50, true);
    lh.setUint16(4, 20, true);
    lh.setUint16(6, 0x0800, true);
    lh.setUint16(8, 0, true);
    lh.setUint32(14, crc, true);
    lh.setUint32(18, size, true);
    lh.setUint32(22, size, true);
    lh.setUint16(26, nameBytes.byteLength, true);

    chunks.push(new Uint8Array(localHeader), nameBytes, dataBytes);

    const centralHeader = new ArrayBuffer(46);
    const ch = new DataView(centralHeader);
    ch.setUint32(0, 0x02014b50, true);
    ch.setUint16(4, 20, true);
    ch.setUint16(6, 20, true);
    ch.setUint16(8, 0x0800, true);
    ch.setUint16(10, 0, true);
    ch.setUint32(16, crc, true);
    ch.setUint32(20, size, true);
    ch.setUint32(24, size, true);
    ch.setUint16(28, nameBytes.byteLength, true);
    ch.setUint32(42, offset, true);

    centralDir.push(new Uint8Array(centralHeader), nameBytes);
    offset += 30 + nameBytes.byteLength + size;
  }

  const cdSize = centralDir.reduce((sum, item) => sum + item.byteLength, 0);
  const eocdBuffer = new ArrayBuffer(22);
  const eocd = new DataView(eocdBuffer);
  eocd.setUint32(0, 0x06054b50, true);
  eocd.setUint16(8, files.length, true);
  eocd.setUint16(10, files.length, true);
  eocd.setUint32(12, cdSize, true);
  eocd.setUint32(16, offset, true);

  return new Blob([...chunks, ...centralDir, new Uint8Array(eocdBuffer)], {
    type: 'application/zip',
  });
}
