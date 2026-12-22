export interface PdfJpegPage {
  bytes: Uint8Array;
  widthPx: number;
  heightPx: number;
}

const A4_WIDTH_PT = 595.28;
const A4_HEIGHT_PT = 841.89;

/**
 * Собирает многостраничный документ PDF 1.4 из JPEG-изображений без внешних зависимостей.
 * Отрисовка текста через Canvas-JPEG гарантирует корректное отображение кириллицы и эмодзи
 * при строгом CSP (без загрузки внешних шрифтов).
 */
export function buildPdfFromJpegPages(pages: PdfJpegPage[]): Uint8Array {
  if (pages.length === 0) {
    throw new Error('Для генерации PDF нужна минимум одна страница');
  }

  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  let byteLength = 0;

  const pushBytes = (data: Uint8Array): void => {
    chunks.push(data);
    byteLength += data.byteLength;
  };

  const pushAscii = (text: string): void => {
    pushBytes(encoder.encode(text));
  };

  pushAscii('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n');

  const offsets: number[] = [0]; // индекс 0 не используется (free entry)
  const pageObjectIds: number[] = [];

  // Объект 1 — Catalog, Объект 2 — Pages
  const totalObjects = 2 + pages.length * 3;
  for (let i = 1; i <= totalObjects; i += 1) {
    offsets.push(0);
  }

  for (let i = 0; i < pages.length; i += 1) {
    pageObjectIds.push(3 + i * 3);
  }

  // 1: Catalog
  offsets[1] = byteLength;
  pushAscii('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  // 2: Pages
  offsets[2] = byteLength;
  const kidsRef = pageObjectIds.map((id) => `${id} 0 R`).join(' ');
  pushAscii(
    `2 0 obj\n<< /Type /Pages /Kids [ ${kidsRef} ] /Count ${pages.length} >>\nendobj\n`,
  );

  pages.forEach((page, index) => {
    const pageId = 3 + index * 3;
    const contentId = pageId + 1;
    const imageId = pageId + 2;

    const scale = Math.min(
      A4_WIDTH_PT / Math.max(1, page.widthPx),
      A4_HEIGHT_PT / Math.max(1, page.heightPx),
    );
    const drawW = (page.widthPx * scale).toFixed(2);
    const drawH = (page.heightPx * scale).toFixed(2);
    const offsetX = ((A4_WIDTH_PT - Number(drawW)) / 2).toFixed(2);
    const offsetY = ((A4_HEIGHT_PT - Number(drawH)) / 2).toFixed(2);

    const contentStream = `q\n${drawW} 0 0 ${drawH} ${offsetX} ${offsetY} cm\n/Im0 Do\nQ\n`;
    const contentBytes = encoder.encode(contentStream);

    // Page object
    offsets[pageId] = byteLength;
    pushAscii(
      `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4_WIDTH_PT.toFixed(2)} ${A4_HEIGHT_PT.toFixed(2)}] /Resources << /XObject << /Im0 ${imageId} 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`,
    );

    // Content stream object
    offsets[contentId] = byteLength;
    pushAscii(
      `${contentId} 0 obj\n<< /Length ${contentBytes.byteLength} >>\nstream\n`,
    );
    pushBytes(contentBytes);
    pushAscii('\nendstream\nendobj\n');

    // Image XObject
    offsets[imageId] = byteLength;
    pushAscii(
      `${imageId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${page.widthPx} /Height ${page.heightPx} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.bytes.byteLength} >>\nstream\n`,
    );
    pushBytes(page.bytes);
    pushAscii('\nendstream\nendobj\n');
  });

  const xrefOffset = byteLength;
  pushAscii(`xref\n0 ${totalObjects + 1}\n`);
  pushAscii('0000000000 65535 f \n');
  for (let id = 1; id <= totalObjects; id += 1) {
    const offsetStr = String(offsets[id] ?? 0).padStart(10, '0');
    pushAscii(`${offsetStr} 00000 n \n`);
  }

  pushAscii(
    `trailer\n<< /Size ${totalObjects + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`,
  );

  const result = new Uint8Array(byteLength);
  let cursor = 0;
  for (const chunk of chunks) {
    result.set(chunk, cursor);
    cursor += chunk.byteLength;
  }
  return result;
}
