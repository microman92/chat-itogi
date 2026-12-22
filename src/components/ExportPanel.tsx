import { useMemo, useRef, useState } from 'react';
import type { CardTheme } from '../export/cardRenderer';
import {
  detectVideoMime,
  exportAllPngZip,
  exportDailyCsv,
  exportMonthlyCsv,
  exportPresentationHtml,
  exportSlidesPdf,
  exportStatsJson,
  exportVideoSlideshow,
} from '../export/exporters';
import { CARD_FORMAT_LIST, CARD_FORMATS } from '../export/formats';
import type { StorySlide } from '../export/storyDeck';
import type { AnalysisReport, CardFormatKey } from '../types/telegram';

interface ExportPanelProps {
  report: AnalysisReport;
  slides: StorySlide[];
  formatKey: CardFormatKey;
  theme: CardTheme;
  onChangeFormat: (fmt: CardFormatKey) => void;
  onNotify: (message: string) => void;
  onSaveSite?: () => Promise<void>;
}

export function ExportPanel({
  report,
  slides,
  formatKey,
  theme,
  onChangeFormat,
  onNotify,
  onSaveSite,
}: ExportPanelProps) {
  const [sizeIndex, setSizeIndex] = useState(0);
  const [safeMode, setSafeMode] = useState(false);
  const [busyStatus, setBusyStatus] = useState<string | null>(null);
  const videoAbortRef = useRef<AbortController | null>(null);

  const videoSupported = useMemo(() => detectVideoMime() !== null, []);
  const activeSpec = CARD_FORMATS[formatKey];
  const isBusy = busyStatus !== null;

  const runAsyncExport = async (
    task: (update: (text: string) => void) => Promise<void>,
    doneMessage: string,
  ) => {
    if (isBusy) {
      return;
    }
    setBusyStatus('Готовим экспорт…');
    try {
      await task((text) => setBusyStatus(text));
      onNotify(doneMessage);
    } catch {
      onNotify('Не удалось сформировать файл экспорта');
    } finally {
      setBusyStatus(null);
    }
  };

  const handleVideo = async () => {
    if (isBusy) {
      return;
    }
    const controller = new AbortController();
    videoAbortRef.current = controller;
    setBusyStatus('Подготавливаем видео-слайдшоу…');
    try {
      const completed = await exportVideoSlideshow(
        slides,
        report,
        formatKey,
        safeMode,
        theme,
        3,
        (text) => setBusyStatus(text),
        controller.signal,
      );
      if (completed) {
        onNotify('Видео-слайдшоу сохранено');
      } else {
        onNotify('Запись видео отменена');
      }
    } catch {
      onNotify('Не удалось записать видео в этом браузере');
    } finally {
      videoAbortRef.current = null;
      setBusyStatus(null);
    }
  };

  return (
    <section
      id="export"
      className="export-panel"
      aria-labelledby="export-heading"
    >
      <div className="section-heading-row">
        <h2 id="export-heading" className="section-title">
          Скачать
        </h2>
      </div>

      {onSaveSite && (
        <div className="site-download">
          <div>
            <h3 className="panel-title">Итоги одним файлом</h3>
            <p className="panel-caption">
              Мини-сайт с графиками, Stories и викториной откроется в браузере без интернета.
              Период и состав участников можно изменить до скачивания.
              {report.quizQuotes.length > 0 || report.nominations.some((n) => n.quote)
                ? ' В файл войдут цитаты из чата, в том числе для викторины.'
                : ' Цитат в файле нет.'}
            </p>
          </div>
          <button
            type="button"
            className="btn btn--primary export-pill"
            disabled={isBusy}
            onClick={() => void runAsyncExport(onSaveSite, 'Мини-сайт с итогами сохранён')}
          >
            Скачать мини-сайт (.html)
          </button>
        </div>
      )}

      <div className="export-controls-grid">
        <div className="field-group">
          <label htmlFor="export-format-select" className="field-label">
            Формат кадров
          </label>
          <select
            id="export-format-select"
            className="select-input"
            value={formatKey}
            disabled={isBusy}
            onChange={(e) => {
              onChangeFormat(e.target.value as CardFormatKey);
              setSizeIndex(0);
            }}
          >
            {CARD_FORMAT_LIST.map((item) => (
              <option key={item.key} value={item.key}>
                {item.name}
              </option>
            ))}
          </select>
        </div>

        <div className="field-group">
          <label htmlFor="export-size-select" className="field-label">
            Размер PNG
          </label>
          <select
            id="export-size-select"
            className="select-input"
            value={sizeIndex}
            disabled={isBusy || safeMode}
            onChange={(e) => setSizeIndex(Number(e.target.value))}
          >
            {activeSpec.sizes.map((sz, idx) => (
              <option key={sz.label} value={idx}>
                {sz.label}
              </option>
            ))}
          </select>
        </div>

        <div className="field-group">
          <label className="export-safe-check">
            <input
              type="checkbox"
              checked={safeMode}
              disabled={isBusy}
              onChange={(e) => setSafeMode(e.target.checked)}
            />
            <span>Безопасный режим</span>
          </label>
          <span className="export-safe-hint">
            Медленнее и в меньшем размере — для старых телефонов и Safari, если
            картинки получаются пустыми.
          </span>
        </div>
      </div>

      <div className="export-buttons-row">
        <button
          type="button"
          className="btn btn--secondary export-pill"
          disabled={isBusy}
          onClick={() =>
            void runAsyncExport(
              (update) =>
                exportAllPngZip(
                  slides,
                  report,
                  formatKey,
                  sizeIndex,
                  safeMode,
                  theme,
                  update,
                ),
              'Архив со всеми кадрами PNG (.zip) сохранён',
            )
          }
        >
          Все кадры PNG (.zip)
        </button>

        <button
          type="button"
          className="btn btn--secondary export-pill"
          disabled={isBusy}
          onClick={() =>
            void runAsyncExport(
              (update) =>
                exportSlidesPdf(
                  slides,
                  report,
                  formatKey,
                  safeMode,
                  theme,
                  update,
                ),
              'PDF со слайдами сохранён',
            )
          }
        >
          PDF
        </button>

        <button
          type="button"
          className="btn btn--secondary export-pill"
          disabled={isBusy}
          onClick={() =>
            void runAsyncExport(
              (update) =>
                exportPresentationHtml(
                  slides,
                  report,
                  formatKey,
                  safeMode,
                  theme,
                  update,
                ),
              'Автономная HTML-презентация сохранена',
            )
          }
        >
          HTML-презентация
        </button>

        <button
          type="button"
          className="btn btn--secondary export-pill"
          disabled={isBusy}
          onClick={() => {
            exportStatsJson(report);
            onNotify('Статистика (.json) сохранена');
          }}
        >
          Статистика (.json)
        </button>

        <button
          type="button"
          className="btn btn--secondary export-pill"
          disabled={isBusy}
          onClick={() => {
            exportDailyCsv(report);
            onNotify('Таблица по дням (.csv) сохранена');
          }}
        >
          По дням (.csv)
        </button>

        <button
          type="button"
          className="btn btn--secondary export-pill"
          disabled={isBusy}
          onClick={() => {
            exportMonthlyCsv(report);
            onNotify('Таблица по месяцам (.csv) сохранена');
          }}
        >
          По месяцам (.csv)
        </button>

        {videoSupported && (
          <button
            type="button"
            className="btn btn--secondary export-pill"
            disabled={isBusy}
            onClick={() => void handleVideo()}
          >
            Видео-слайдшоу
          </button>
        )}
      </div>

      {busyStatus && (
        <div className="export-progress-row" role="status" aria-live="polite">
          <span>{busyStatus}</span>
          {videoAbortRef.current && (
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => videoAbortRef.current?.abort()}
            >
              Отменить запись
            </button>
          )}
        </div>
      )}

      <p className="export-footnote">
        {videoSupported
          ? 'Видео записывается в реальном времени (3 секунды на кадр) и без анимаций внутри кадров. '
          : 'Видео в этом браузере не записывается — соберите ролик из PNG в CapCut или iMovie. '}
        PDF сохраняется напрямую в формате выбранных кадров без потери кириллицы
        и эмодзи. Исходный архив переписки в файлы не включается.
      </p>
    </section>
  );
}
