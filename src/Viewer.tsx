import { useEffect, useMemo, type ReactNode, useState } from 'react';
import { ActivitySection } from './components/ActivitySection';
import { CoupleSection } from './components/CoupleSection';
import { ExportPanel } from './components/ExportPanel';
import { InsightsSection } from './components/InsightsSection';
import { NominationsSection } from './components/NominationsSection';
import { OverviewSection } from './components/OverviewSection';
import { ParticipantsSection } from './components/ParticipantsSection';
import { QuizModal } from './components/QuizModal';
import { StoryPlayer } from './components/StoryPlayer';
import { VocabularySection } from './components/VocabularySection';
import { formatDateRu } from './core/formatters';
import {
  canvasToPngBlob,
  type CardTheme,
  renderNominationCardCanvas,
  renderSummaryPosterCanvas,
} from './export/cardRenderer';
import {
  downloadBlob,
  canShareFiles,
  sanitizeFilenamePart,
  sharePngBlob,
} from './export/download';
import { buildStorySlides } from './export/storyDeck';
import type {
  AnalysisReport,
  CardFormatKey,
  NominationCard,
} from './types/telegram';

interface ViewerProps {
  report: AnalysisReport | null;
  initialTheme?: CardTheme;
  initialFormat?: CardFormatKey;
  onReset?: () => void;
  onSaveSite?: (report: AnalysisReport, theme: CardTheme, format: CardFormatKey) => Promise<void>;
  onResetFilters?: () => void;
  children?: ReactNode;
  renderFilters?: (controls: {
    cardAspect: CardFormatKey;
    onChangeAspect: (format: CardFormatKey) => void;
    canShare: boolean;
    isExporting: boolean;
    onSharePosterPng: () => void;
    notify: (text: string) => void;
  }) => ReactNode;
}

export function Viewer({
  report, initialTheme = 'dark', initialFormat = '9:16',
  onReset, onResetFilters, children, renderFilters, onSaveSite,
}: ViewerProps) {
  const [theme, setTheme] = useState<CardTheme>(initialTheme);
  const [cardAspect, setCardAspect] = useState<CardFormatKey>(initialFormat);
  const [isExporting, setIsExporting] = useState(false);
  const [toastText, setToastText] = useState<string | null>(null);
  const [storyPlayer, setStoryPlayer] = useState<{
    open: boolean;
    startIndex: number;
    autoplay: boolean;
  }>({ open: false, startIndex: 0, autoplay: false });
  const [quizOpen, setQuizOpen] = useState(false);

  const shareSupported = useMemo(() => canShareFiles(), []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const activeStyle = report?.nominationStyle ?? '';
  useEffect(() => {
    if (activeStyle) {
      document.documentElement.dataset.style = activeStyle;
    } else {
      delete document.documentElement.dataset.style;
    }
    return () => {
      delete document.documentElement.dataset.style;
    };
  }, [activeStyle]);

  useEffect(() => {
    if (!toastText) {
      return;
    }
    const timer = window.setTimeout(() => setToastText(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toastText]);

  const storySlides = useMemo(
    () => (report ? buildStorySlides(report) : []),
    [report],
  );

  const handleSharePosterPng = async () => {
    if (!report || isExporting) {
      return;
    }
    setIsExporting(true);
    try {
      const canvas = renderSummaryPosterCanvas(report, cardAspect, theme);
      const blob = await canvasToPngBlob(canvas);
      const suffix = cardAspect.replace(':', 'x');
      const filename = `${sanitizeFilenamePart(report.chatName)}-itogi-${suffix}.png`;
      const res = await sharePngBlob(
        blob,
        filename,
        `Итоги чата «${report.chatName}»`,
      );
      if (res === 'shared') {
        setToastText('Карточка отправлена через системное меню');
      } else if (res === 'fallback') {
        setToastText('PNG-карточка сохранена на устройство');
      }
    } catch {
      setToastText('Не удалось сформировать PNG-карточку');
    } finally {
      setIsExporting(false);
    }
  };

  const handleNominationExport = async (
    nomination: NominationCard,
    mode: 'download' | 'share',
  ) => {
    if (!report || isExporting) {
      return;
    }
    setIsExporting(true);
    try {
      const periodLabel = `${formatDateRu(report.dateFrom)} — ${formatDateRu(report.dateTo)}`;
      const canvas = renderNominationCardCanvas(
        nomination,
        report.chatName,
        periodLabel,
        cardAspect,
        theme,
        report.nominationStyle,
      );
      const blob = await canvasToPngBlob(canvas);
      const filename = `${sanitizeFilenamePart(nomination.title)}-${sanitizeFilenamePart(report.chatName)}.png`;

      if (mode === 'share') {
        const res = await sharePngBlob(
          blob,
          filename,
          `${nomination.title} — ${nomination.winnerName}`,
        );
        if (res === 'shared') {
          setToastText('Карточка номинации отправлена');
        } else if (res === 'fallback') {
          setToastText('Карточка номинации сохранена в PNG');
        }
      } else {
        downloadBlob(blob, filename);
        setToastText(`Карточка «${nomination.title}» сохранена`);
      }
    } catch {
      setToastText('Не удалось сформировать PNG-карточку');
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <>
      <a className="skip-link" href="#main-content">
        Перейти к содержимому
      </a>

      <header className="site-nav">
        <div className="wrap site-nav-inner">
          <button
            type="button"
            className="brand-link"
            onClick={() => {
              if (onReset) {
                setStoryPlayer({ open: false, startIndex: 0, autoplay: false });
                onReset();
              } else {
                window.scrollTo(0, 0);
              }
            }}
            aria-label={onReset ? 'Чат-Итоги — на главный экран' : 'К началу отчёта'}
          >
            <span className="brand-mark" aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                <rect
                  x="3"
                  y="5"
                  width="12"
                  height="5"
                  rx="2.5"
                  fill="currentColor"
                />
                <rect
                  x="3"
                  y="13"
                  width="18"
                  height="5"
                  rx="2.5"
                  fill="#FFFFFF"
                />
              </svg>
            </span>
            <span>Чат-Итоги</span>
          </button>

          {report && report.general.totalMessages > 0 && (
            <nav className="nav-links" aria-label="Разделы отчёта">
              <a className="nav-link" href="#overview">
                Обзор
              </a>
              {report.nominationStyle === 'love' && report.coupleStats && (
                <a className="nav-link" href="#couple">
                  О любви
                </a>
              )}
              <a className="nav-link" href="#activity">
                Ритм
              </a>
              {(report.scaleMetrics.length > 0 || report.periodComparison !== null) && (
                <a className="nav-link" href="#insights">
                  Масштаб
                </a>
              )}
              <a className="nav-link" href="#participants">
                Участники
              </a>
              {(report.wordOfYear || report.topEmojis.length > 0) && (
                <a className="nav-link" href="#vocabulary">
                  Слова
                </a>
              )}
              <a className="nav-link" href="#nominations">
                Номинации
              </a>
              <a className="nav-link" href="#export">
                Скачать
              </a>
            </nav>
          )}

          <div className="nav-actions">
            <button
              type="button"
              className="theme-btn"
              onClick={() =>
                setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))
              }
              aria-label={
                theme === 'dark'
                  ? 'Переключить на светлую тему'
                  : 'Переключить на тёмную тему'
              }
            >
              {theme === 'dark' ? (
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="4" />
                  <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
                </svg>
              ) : (
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
                </svg>
              )}
              <span className="theme-btn-label">
                {theme === 'dark' ? 'Светлая' : 'Тёмная'}
              </span>
            </button>

            {onReset && (report ? (
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={onReset}
              >
                Другой файл
              </button>
            ) : (
              <a className="nav-link" href="#guides-heading">
                Инструкция
              </a>
            ))}
          </div>
        </div>
      </header>

      <main id="main-content" className="page-main">
        {children}
        {report && (
          <div className="wrap report-wrapper">
            {report.general.totalMessages > 0 && (
              <OverviewSection
                report={report}
                slides={storySlides}
                hasFilters={Boolean(renderFilters)}
                onWatchStory={(startIndex, autoplay) =>
                  setStoryPlayer({ open: true, startIndex, autoplay })
                }
                onStartQuiz={() => setQuizOpen(true)}
              />
            )}

            {renderFilters?.({
              cardAspect,
              onChangeAspect: setCardAspect,
              canShare: shareSupported,
              isExporting,
              onSharePosterPng: () => void handleSharePosterPng(),
              notify: setToastText,
            })}

            {report.general.totalMessages === 0 ? (
              <section className="empty-filter-box">
                <h2>В выбранном срезе нет сообщений</h2>
                <p className="section-sub">
                  Попробуйте расширить диапазон дат или выбрать больше
                  участников.
                </p>
                <button
                  type="button"
                  className="btn btn--primary btn--sm"
                  onClick={onResetFilters}
                >
                  Сбросить фильтры чата
                </button>
              </section>
            ) : (
              <>
                <CoupleSection report={report} />
                <ActivitySection report={report} />
                <InsightsSection report={report} />
                <ParticipantsSection report={report} />
                <VocabularySection report={report} />
                <NominationsSection
                  nominations={report.nominations}
                  skipped={report.skippedNominations}
                  nominationStyle={report.nominationStyle}
                  canShare={shareSupported}
                  isExporting={isExporting}
                  onDownloadCardPng={(nom) =>
                    void handleNominationExport(nom, 'download')
                  }
                  onShareCardPng={(nom) =>
                    void handleNominationExport(nom, 'share')
                  }
                />
                <ExportPanel
                  onSaveSite={onSaveSite && (() => onSaveSite(report, theme, cardAspect))}
                  report={report}
                  slides={storySlides}
                  formatKey={cardAspect}
                  theme={theme}
                  onChangeFormat={setCardAspect}
                  onNotify={setToastText}
                />
              </>
            )}
          </div>
        )}
      </main>

      <footer className="site-footer">
        <div className="wrap site-footer-inner">
          <span>Чат-Итоги — локальный анализ переписки Telegram в браузере</span>
          <span>{onReset ? 'Без сервера, localStorage, внешних шрифтов и аналитики' : 'Автономный отчёт · Работает без интернета'}</span>
        </div>
      </footer>

      {storyPlayer.open && report && storySlides.length > 0 && (
        <StoryPlayer
          slides={storySlides}
          report={report}
          initialIndex={storyPlayer.startIndex}
          initialAutoplay={storyPlayer.autoplay}
          formatKey={cardAspect}
          theme={theme}
          onChangeFormat={setCardAspect}
          onClose={() =>
            setStoryPlayer((prev) => ({ ...prev, open: false }))
          }
          onNotify={setToastText}
        />
      )}

      {quizOpen && report && (
        <QuizModal
          isOpen={quizOpen}
          report={report}
          onClose={() => setQuizOpen(false)}
        />
      )}

      {toastText && (
        <div className="export-toast" role="status" aria-live="polite">
          {toastText}
        </div>
      )}
    </>
  );
}
