import type { AnalysisReport, CardFormatKey } from '../types/telegram';
import {
  canvasToDataUrl,
  canvasToJpegBytes,
  canvasToPngBlob,
  type CardTheme,
  renderStorySlideCanvas,
} from './cardRenderer';
import { downloadBlob, sanitizeFilenamePart } from './download';
import { CARD_FORMATS, resolveExportSize } from './formats';
import { buildPdfFromJpegPages } from './pdfBuilder';
import type { StorySlide } from './storyDeck';
import { createZipBlob, type ZipInputFile } from './zipWriter';

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function csvEscapeCell(value: string | number): string {
  const str = String(value);
  if (/[;"\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function buildCsvText(rows: Array<Array<string | number>>): string {
  return (
    '\uFEFF' +
    rows.map((row) => row.map(csvEscapeCell).join(';')).join('\r\n')
  );
}

/**
 * 1. Все кадры PNG (.zip)
 */
export async function exportAllPngZip(
  slides: StorySlide[],
  report: AnalysisReport,
  formatKey: CardFormatKey,
  sizeIndex: number,
  safeMode: boolean,
  theme: CardTheme,
  onProgress?: (statusText: string) => void,
): Promise<void> {
  const { width, height } = resolveExportSize(formatKey, sizeIndex, safeMode);
  const files: ZipInputFile[] = [];

  for (let i = 0; i < slides.length; i += 1) {
    const slide = slides[i]!;
    onProgress?.(`Рисуем кадр ${i + 1} из ${slides.length}…`);
    const canvas = renderStorySlideCanvas(
      slide,
      report,
      formatKey,
      width,
      height,
      theme,
    );
    const blob = await canvasToPngBlob(canvas);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const idxStr = String(i + 1).padStart(2, '0');
    const safeKey = slide.key.replace(/[^a-z0-9-]+/gi, '-');
    files.push({
      name: `${idxStr}-${safeKey}.png`,
      data: bytes,
    });
    if (safeMode) {
      await new Promise((r) => window.setTimeout(r, 100));
    }
  }

  const zipBlob = createZipBlob(files);
  const baseName = sanitizeFilenamePart(report.chatName);
  downloadBlob(zipBlob, `${baseName}-stories-${width}x${height}.zip`);
}

/**
 * 2. PDF из слайдов выбранного формата
 */
export async function exportSlidesPdf(
  slides: StorySlide[],
  report: AnalysisReport,
  formatKey: CardFormatKey,
  safeMode: boolean,
  theme: CardTheme,
  onProgress?: (statusText: string) => void,
): Promise<void> {
  const { width, height } = resolveExportSize(formatKey, 0, safeMode);
  const jpegPages: Array<{
    bytes: Uint8Array;
    widthPx: number;
    heightPx: number;
  }> = [];

  for (let i = 0; i < slides.length; i += 1) {
    const slide = slides[i]!;
    onProgress?.(`Готовим страницу PDF ${i + 1} из ${slides.length}…`);
    const canvas = renderStorySlideCanvas(
      slide,
      report,
      formatKey,
      width,
      height,
      theme,
    );
    const bytes = await canvasToJpegBytes(canvas, safeMode ? 0.82 : 0.9);
    jpegPages.push({ bytes, widthPx: width, heightPx: height });
  }

  const pdfBytes = buildPdfFromJpegPages(jpegPages);
  const pdfCopy = new Uint8Array(pdfBytes);
  const blob = new Blob([pdfCopy.buffer], { type: 'application/pdf' });
  downloadBlob(blob, `${sanitizeFilenamePart(report.chatName)}-stories.pdf`);
}

/**
 * 3. Автономная HTML-презентация (готовые кадры + встроенный Stories-плеер)
 */
export function buildPresentationHtml(
  slideImages: Array<{ title: string; dataUrl: string }>,
  title: string,
): string {
  const csp =
    "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:;";
  const safeTitle = escapeHtml(title);

  const progHtml = slideImages.map(() => '<i><b></b></i>').join('');
  const slidesHtml = slideImages
    .map(
      (s, idx) =>
        `<figure class="slide${idx === 0 ? ' is-cur' : ''}"><img src="${s.dataUrl}" alt="${escapeHtml(s.title)}" /></figure>`,
    )
    .join('\n');

  const script = `(function(){
  var slides=[].slice.call(document.querySelectorAll('.slide'));
  var bars=[].slice.call(document.querySelectorAll('#prog i b'));
  var num=document.getElementById('num'),pp=document.getElementById('pp');
  var i=0,playing=false,raf=0,t0=0,dur=6000;
  function stop(){cancelAnimationFrame(raf);}
  function show(n){
    i=Math.max(0,Math.min(slides.length-1,n));
    slides.forEach(function(s,k){s.classList.toggle('is-cur',k===i);});
    bars.forEach(function(b,k){b.style.width=k<i?'100%':'0%';});
    num.textContent=(i+1)+' / '+slides.length;
    if(playing){start();}
  }
  function start(){
    stop();t0=performance.now();
    function tick(now){
      if(!playing)return;
      var p=Math.min(1,(now-t0)/dur);
      if(bars[i])bars[i].style.width=(p*100)+'%';
      if(p>=1){if(i<slides.length-1){show(i+1);}else{toggle();return;}return;}
      raf=requestAnimationFrame(tick);
    }
    raf=requestAnimationFrame(tick);
  }
  function toggle(){playing=!playing;pp.textContent=playing?'❚❚':'▶';if(playing)start();else stop();}
  document.getElementById('prev').onclick=function(){show(i-1);};
  document.getElementById('next').onclick=function(){show(i+1);};
  pp.onclick=toggle;
  document.getElementById('fs').onclick=function(){document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen&&document.documentElement.requestFullscreen();};
  document.addEventListener('keydown',function(e){
    if(e.key==='ArrowRight'||e.key==='PageDown')show(i+1);
    else if(e.key==='ArrowLeft'||e.key==='PageUp')show(i-1);
    else if(e.key===' '){e.preventDefault();toggle();}
    else if(e.key==='Home')show(0);
    else if(e.key==='End')show(slides.length-1);
  });
  var sx=0;
  document.getElementById('stage').addEventListener('pointerdown',function(e){sx=e.clientX;});
  document.getElementById('stage').addEventListener('pointerup',function(e){
    var dx=e.clientX-sx;
    if(Math.abs(dx)>50)show(dx<0?i+1:i-1);
    else show(e.clientX<innerWidth*0.3?i-1:i+1);
  });
  show(0);
})();`;

  return `<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${safeTitle}</title>
<style>
*{box-sizing:border-box}
html,body{margin:0;height:100%;background:#0c0d10;color:#f4f6f8;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;overflow:hidden}
#prog{position:fixed;left:12px;right:12px;top:10px;display:flex;gap:5px;z-index:5}
#prog i{flex:1;height:4px;background:rgba(242,239,233,.2);border-radius:99px;overflow:hidden}
#prog i b{display:block;height:100%;width:0;background:#f0a948}
#stage{position:fixed;inset:24px 12px 68px;display:grid;place-items:center}
.slide{display:none;margin:0;width:100%;height:100%;place-items:center}
.slide.is-cur{display:grid}
.slide img{max-width:100%;max-height:100%;object-fit:contain;border-radius:16px}
#ui{position:fixed;left:0;right:0;bottom:0;height:60px;display:flex;gap:10px;align-items:center;justify-content:center;background:rgba(12,13,16,.92);border-top:1px solid rgba(255,255,255,.1)}
#ui button{font:inherit;font-weight:600;background:#16181e;color:#f4f6f8;border:1px solid rgba(255,255,255,.18);border-radius:99px;padding:8px 16px;cursor:pointer}
#num{font-variant-numeric:tabular-nums;font-size:14px;color:#98a2b3;min-width:60px;text-align:center}
</style>
</head>
<body>
<div id="prog">${progHtml}</div>
<main id="stage">${slidesHtml}</main>
<div id="ui">
  <button id="prev" aria-label="Предыдущий слайд">←</button>
  <button id="pp" aria-label="Автопоказ">▶</button>
  <button id="next" aria-label="Следующий слайд">→</button>
  <span id="num">1 / ${slideImages.length}</span>
  <button id="fs">Полный экран</button>
</div>
<script>${script}</script>
</body>
</html>`;
}

export async function exportPresentationHtml(
  slides: StorySlide[],
  report: AnalysisReport,
  formatKey: CardFormatKey,
  safeMode: boolean,
  theme: CardTheme,
  onProgress?: (statusText: string) => void,
): Promise<void> {
  const { width, height } = resolveExportSize(formatKey, 0, safeMode);
  const images: Array<{ title: string; dataUrl: string }> = [];

  for (let i = 0; i < slides.length; i += 1) {
    const slide = slides[i]!;
    onProgress?.(`Собираем HTML-слайд ${i + 1} из ${slides.length}…`);
    const canvas = renderStorySlideCanvas(
      slide,
      report,
      formatKey,
      width,
      height,
      theme,
    );
    images.push({
      title: slide.title,
      dataUrl: canvasToDataUrl(canvas, 'image/jpeg', safeMode ? 0.8 : 0.88),
    });
  }

  const html = buildPresentationHtml(
    images,
    `${report.chatName} — история итогов`,
  );
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  downloadBlob(blob, `${sanitizeFilenamePart(report.chatName)}-presentation.html`);
}

/**
 * 5. Статистика (.json) — только агрегаты без исходных сообщений
 */
export function exportStatsJson(report: AnalysisReport): void {
  const { quizQuotes: _omittedQuotes, ...aggregatesOnly } = report;
  const json = JSON.stringify(aggregatesOnly, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  downloadBlob(blob, `${sanitizeFilenamePart(report.chatName)}-stats.json`);
}

/**
 * 6. По дням (.csv)
 */
export function buildDailyCsv(report: AnalysisReport): string {
  const participants = report.participants;
  const header: Array<string | number> = [
    'Дата',
    'Сообщений всего',
    'Слов всего',
    ...participants.map((p) => `${p.name}: сообщ.`),
  ];

  const rows: Array<Array<string | number>> = [header];
  for (const day of report.daily) {
    rows.push([
      day.dateKey,
      day.count,
      day.wordCount,
      ...participants.map((p) => day.byParticipant[p.id] ?? 0),
    ]);
  }
  return buildCsvText(rows);
}

export function exportDailyCsv(report: AnalysisReport): void {
  const csv = buildDailyCsv(report);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  downloadBlob(blob, `${sanitizeFilenamePart(report.chatName)}-daily.csv`);
}

/**
 * 7. По месяцам (.csv)
 */
export function buildMonthlyCsv(report: AnalysisReport): string {
  const participants = report.participants;
  const header: Array<string | number> = [
    'Месяц',
    'Название',
    'Активных дней',
    'Сообщений всего',
    'Слов всего',
    ...participants.map((p) => `${p.name}: сообщ.`),
  ];

  const rows: Array<Array<string | number>> = [header];
  for (const month of report.monthly) {
    rows.push([
      month.monthKey,
      month.label,
      month.activeDays,
      month.count,
      month.wordCount,
      ...participants.map((p) => month.byParticipant[p.id] ?? 0),
    ]);
  }
  return buildCsvText(rows);
}

export function exportMonthlyCsv(report: AnalysisReport): void {
  const csv = buildMonthlyCsv(report);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  downloadBlob(blob, `${sanitizeFilenamePart(report.chatName)}-monthly.csv`);
}

/**
 * 8. Видео-слайдшоу (WebM / MP4 через Canvas.captureStream + MediaRecorder)
 */
export function detectVideoMime(): string | null {
  if (
    typeof MediaRecorder === 'undefined' ||
    typeof HTMLCanvasElement === 'undefined' ||
    typeof HTMLCanvasElement.prototype.captureStream !== 'function'
  ) {
    return null;
  }
  const candidates = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
    'video/mp4',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return null;
}

export async function exportVideoSlideshow(
  slides: StorySlide[],
  report: AnalysisReport,
  formatKey: CardFormatKey,
  safeMode: boolean,
  theme: CardTheme,
  secPerSlide = 3,
  onProgress?: (statusText: string) => void,
  signal?: AbortSignal,
): Promise<boolean> {
  const mime = detectVideoMime();
  if (!mime) {
    throw new Error('Этот браузер не поддерживает запись видео.');
  }

  const spec = CARD_FORMATS[formatKey];
  const { width, height } = safeMode
    ? resolveExportSize(formatKey, 0, true)
    : { width: spec.baseWidth, height: spec.baseHeight };

  const renderedFrames: HTMLCanvasElement[] = [];
  for (let i = 0; i < slides.length; i += 1) {
    if (signal?.aborted) {
      return false;
    }
    onProgress?.(`Готовим кадр видео ${i + 1} из ${slides.length}…`);
    renderedFrames.push(
      renderStorySlideCanvas(
        slides[i]!,
        report,
        formatKey,
        width,
        height,
        theme,
      ),
    );
  }

  const stageCanvas = document.createElement('canvas');
  stageCanvas.width = width;
  stageCanvas.height = height;
  const ctx = stageCanvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D недоступен');
  }

  const stream = stageCanvas.captureStream(30);
  const recorder = new MediaRecorder(stream, {
    mimeType: mime,
    videoBitsPerSecond: safeMode ? 3_500_000 : 6_000_000,
  });

  const chunks: Blob[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data.size > 0) {
      chunks.push(ev.data);
    }
  };

  const stopped = new Promise<void>((resolve) => {
    recorder.onstop = () => resolve();
  });

  recorder.start(400);
  const fadeSec = 0.4;
  const totalSec = renderedFrames.length * secPerSlide;
  const startedAt = performance.now();

  await new Promise<void>((resolve) => {
    const drawTick = () => {
      if (signal?.aborted) {
        resolve();
        return;
      }
      const elapsedSec = (performance.now() - startedAt) / 1000;
      if (elapsedSec >= totalSec) {
        resolve();
        return;
      }

      const idx = Math.min(
        renderedFrames.length - 1,
        Math.floor(elapsedSec / secPerSlide),
      );
      const localSec = elapsedSec - idx * secPerSlide;

      ctx.globalAlpha = 1;
      ctx.drawImage(renderedFrames[idx]!, 0, 0, width, height);

      if (localSec > secPerSlide - fadeSec && idx + 1 < renderedFrames.length) {
        ctx.globalAlpha = (localSec - (secPerSlide - fadeSec)) / fadeSec;
        ctx.drawImage(renderedFrames[idx + 1]!, 0, 0, width, height);
      }

      onProgress?.(
        `Записываем видео: ${Math.min(Math.round(elapsedSec), Math.round(totalSec))} из ${Math.round(totalSec)} с`,
      );
      requestAnimationFrame(drawTick);
    };
    drawTick();
  });

  if (recorder.state !== 'inactive') {
    recorder.stop();
  }
  await stopped;

  if (signal?.aborted) {
    return false;
  }

  const cleanMime = mime.split(';')[0] ?? 'video/webm';
  const ext = cleanMime.includes('mp4') ? 'mp4' : 'webm';
  const blob = new Blob(chunks, { type: cleanMime });
  downloadBlob(blob, `${sanitizeFilenamePart(report.chatName)}-slideshow.${ext}`);
  return true;
}
