import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  canvasToPngBlob,
  type CardTheme,
  renderStorySlideCanvas,
} from '../export/cardRenderer';
import { downloadBlob, sanitizeFilenamePart } from '../export/download';
import { CARD_FORMAT_LIST, CARD_FORMATS } from '../export/formats';
import type { StorySlide } from '../export/storyDeck';
import type { AnalysisReport, CardFormatKey } from '../types/telegram';

interface StoryPlayerProps {
  slides: StorySlide[];
  report: AnalysisReport;
  initialIndex: number;
  initialAutoplay: boolean;
  formatKey: CardFormatKey;
  theme: CardTheme;
  onChangeFormat: (fmt: CardFormatKey) => void;
  onClose: () => void;
  onNotify: (message: string) => void;
}

interface SlideThumbProps {
  slide: StorySlide;
  report: AnalysisReport;
  formatKey: CardFormatKey;
  theme: CardTheme;
}

function SlideThumb({ slide, report, formatKey, theme }: SlideThumbProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const target = canvasRef.current;
    if (!target) {
      return;
    }
    const spec = CARD_FORMATS[formatKey];
    const thumbW = 220;
    const thumbH = Math.round((thumbW * spec.baseHeight) / spec.baseWidth);
    const rendered = renderStorySlideCanvas(
      slide,
      report,
      formatKey,
      thumbW,
      thumbH,
      theme,
    );
    target.width = thumbW;
    target.height = thumbH;
    const ctx = target.getContext('2d');
    if (ctx) {
      ctx.drawImage(rendered, 0, 0);
    }
  }, [slide, report, formatKey, theme]);

  return <canvas ref={canvasRef} className="story-thumb-canvas" />;
}

export function StoryPlayer({
  slides,
  report,
  initialIndex,
  initialAutoplay,
  formatKey,
  theme,
  onChangeFormat,
  onClose,
  onNotify,
}: StoryPlayerProps) {
  const [index, setIndex] = useState(() =>
    Math.max(0, Math.min(initialIndex, slides.length - 1)),
  );
  const [playing, setPlaying] = useState(initialAutoplay);
  const [durationSec, setDurationSec] = useState(6);
  const [showThumbs, setShowThumbs] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const overlayRef = useRef<HTMLDivElement | null>(null);
  const stageCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const progressRefs = useRef<Array<HTMLProgressElement | null>>([]);
  const pointerStartRef = useRef<{ x: number; y: number; t: number }>({
    x: 0,
    y: 0,
    t: 0,
  });
  const pausedHoldMsRef = useRef(0);
  const isHoldingRef = useRef(false);
  const holdStartRef = useRef(0);

  const currentSlide = slides[index] ?? slides[0];

  const goNext = useCallback(() => {
    setIndex((prev) => {
      if (prev < slides.length - 1) {
        return prev + 1;
      }
      setPlaying(false);
      return prev;
    });
  }, [slides.length]);

  const goPrev = useCallback(() => {
    setIndex((prev) => (prev > 0 ? prev - 1 : 0));
  }, []);

  const toggleFullscreen = useCallback(() => {
    const el = overlayRef.current;
    if (!el) {
      return;
    }
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    } else if (el.requestFullscreen) {
      void el.requestFullscreen().catch(() => {});
    }
  }, []);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    overlayRef.current?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
      if (document.fullscreenElement) {
        void document.exitFullscreen().catch(() => {});
      }
    };
  }, []);

  // Рендерим текущий слайд на <canvas> при смене индекса, формата или темы
  useEffect(() => {
    const target = stageCanvasRef.current;
    if (!target || !currentSlide) {
      return;
    }
    const spec = CARD_FORMATS[formatKey];
    const rendered = renderStorySlideCanvas(
      currentSlide,
      report,
      formatKey,
      spec.baseWidth,
      spec.baseHeight,
      theme,
    );
    target.width = spec.baseWidth;
    target.height = spec.baseHeight;
    const ctx = target.getContext('2d');
    if (ctx) {
      ctx.drawImage(rendered, 0, 0);
    }
  }, [currentSlide, report, formatKey, theme]);

  // Обновляем верхнюю полосу прогресса через requestAnimationFrame (без style={{}})
  useEffect(() => {
    progressRefs.current.forEach((bar, idx) => {
      if (!bar) {
        return;
      }
      bar.value = idx < index ? 1000 : 0;
    });

    if (!playing || showThumbs) {
      return;
    }

    let rafId = 0;
    const startTime = performance.now();
    pausedHoldMsRef.current = 0;
    const totalMs = durationSec * 1000;

    const tick = (now: number) => {
      const activeHold = isHoldingRef.current
        ? now - holdStartRef.current
        : 0;
      const elapsed = now - startTime - pausedHoldMsRef.current - activeHold;
      const progress = Math.max(0, Math.min(1, elapsed / totalMs));
      const curBar = progressRefs.current[index];
      if (curBar) {
        curBar.value = Math.round(progress * 1000);
      }
      if (progress >= 1) {
        goNext();
        return;
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [index, playing, durationSec, showThumbs, goNext]);

  // Клавиатурное управление (←, →, Space, Home, End, T, F, Esc)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT') {
        return;
      }
      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        goNext();
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        goPrev();
      } else if (e.key === ' ') {
        e.preventDefault();
        setPlaying((p) => !p);
      } else if (e.key === 'Home') {
        e.preventDefault();
        setIndex(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        setIndex(slides.length - 1);
      } else if (e.key === 't' || e.key === 'T' || e.key === 'е' || e.key === 'Е') {
        setShowThumbs((s) => !s);
      } else if (e.key === 'f' || e.key === 'F' || e.key === 'а' || e.key === 'А') {
        toggleFullscreen();
      } else if (e.key === 'Escape') {
        if (showThumbs) {
          setShowThumbs(false);
        } else {
          onClose();
        }
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [goNext, goPrev, onClose, showThumbs, slides.length, toggleFullscreen]);

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) {
      return;
    }
    pointerStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      t: performance.now(),
    };
    isHoldingRef.current = true;
    holdStartRef.current = performance.now();
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (isHoldingRef.current) {
      isHoldingRef.current = false;
      pausedHoldMsRef.current += performance.now() - holdStartRef.current;
    }
    if ((e.target as HTMLElement).closest('button')) {
      return;
    }

    const dx = e.clientX - pointerStartRef.current.x;
    const dy = e.clientY - pointerStartRef.current.y;
    const dt = performance.now() - pointerStartRef.current.t;

    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) {
      if (dx < 0) {
        goNext();
      } else {
        goPrev();
      }
      return;
    }

    if (dy > 110 && Math.abs(dy) > Math.abs(dx)) {
      onClose();
      return;
    }

    if (dt > 320) {
      // Длинное удержание — была пауза чтения, слайд не переключаем
      return;
    }

    const rect = e.currentTarget.getBoundingClientRect();
    if (e.clientX - rect.left < rect.width * 0.3) {
      goPrev();
    } else {
      goNext();
    }
  };

  const handleDownloadCurrentPng = async () => {
    if (!currentSlide) {
      return;
    }
    const spec = CARD_FORMATS[formatKey];
    const canvas = renderStorySlideCanvas(
      currentSlide,
      report,
      formatKey,
      spec.baseWidth,
      spec.baseHeight,
      theme,
    );
    const blob = await canvasToPngBlob(canvas);
    const filename = `${sanitizeFilenamePart(report.chatName)}-${index + 1}-${currentSlide.key}.png`;
    downloadBlob(blob, filename);
    onNotify(`Кадр «${currentSlide.title}» сохранён в PNG`);
  };

  const handleJumpInput = (e: ChangeEvent<HTMLInputElement>) => {
    const val = Number(e.target.value);
    if (!Number.isNaN(val)) {
      setIndex(Math.max(0, Math.min(slides.length - 1, val - 1)));
    }
  };

  return (
    <div
      ref={overlayRef}
      className="story-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Просмотр истории итогов"
      tabIndex={-1}
    >
      <div className="story-progress" aria-hidden="true">
        {slides.map((slide, idx) => (
          <progress
            key={slide.id}
            ref={(el) => {
              progressRefs.current[idx] = el;
            }}
            className="story-seg"
            max={1000}
            value={idx < index ? 1000 : 0}
          />
        ))}
      </div>

      <div
        className="story-stage"
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
      >
        <button
          type="button"
          className="story-side-btn is-prev"
          onClick={goPrev}
          disabled={index === 0}
          aria-label="Предыдущий кадр"
        >
          ‹
        </button>

        <canvas
          ref={stageCanvasRef}
          className="story-canvas"
          aria-label={currentSlide?.title ?? 'Слайд истории'}
        />

        <button
          type="button"
          className="story-side-btn is-next"
          onClick={goNext}
          disabled={index >= slides.length - 1}
          aria-label="Следующий кадр"
        >
          ›
        </button>
      </div>

      {showThumbs && (
        <div
          className="story-thumbs-drawer"
          role="region"
          aria-label="Все слайды истории"
        >
          <div className="story-thumbs-head">
            <strong>Все слайды ({slides.length})</strong>
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={() => setShowThumbs(false)}
            >
              Вернуться к просмотру
            </button>
          </div>
          <div className="story-thumbs-grid">
            {slides.map((slide, idx) => (
              <button
                key={slide.id}
                type="button"
                className={
                  idx === index
                    ? 'story-thumb-item is-current'
                    : 'story-thumb-item'
                }
                onClick={() => {
                  setIndex(idx);
                  setShowThumbs(false);
                }}
              >
                <SlideThumb
                  slide={slide}
                  report={report}
                  formatKey={formatKey}
                  theme={theme}
                />
                <span className="story-thumb-title">
                  {idx + 1}. {slide.title}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="story-bar">
        <div className="story-bar-group">
          <button
            type="button"
            className="story-ctrl-btn"
            onClick={goPrev}
            disabled={index === 0}
            title="Назад (←)"
            aria-label="Назад"
          >
            ←
          </button>
          <button
            type="button"
            className="story-ctrl-btn is-play"
            onClick={() => setPlaying((p) => !p)}
            title="Автопоказ / пауза (Пробел)"
            aria-label={playing ? 'Пауза' : 'Автопоказ'}
          >
            {playing ? '❚❚' : '▶'}
          </button>
          <button
            type="button"
            className="story-ctrl-btn"
            onClick={goNext}
            disabled={index >= slides.length - 1}
            title="Вперёд (→)"
            aria-label="Вперёд"
          >
            →
          </button>

          <span className="story-counter">
            <input
              type="number"
              className="story-num-input"
              min={1}
              max={slides.length}
              value={index + 1}
              onChange={handleJumpInput}
              aria-label="Номер слайда"
            />
            <span>/ {slides.length}</span>
          </span>
        </div>

        <div className="story-bar-group">
          <label className="story-select-wrap" title="Длительность кадра">
            <span className="sr-only">Длительность слайда</span>
            <select
              className="story-select"
              value={durationSec}
              onChange={(e) => setDurationSec(Number(e.target.value))}
            >
              {[3, 5, 6, 8, 12].map((sec) => (
                <option key={sec} value={sec}>
                  {sec} с
                </option>
              ))}
            </select>
          </label>

          <label className="story-select-wrap" title="Формат кадров">
            <span className="sr-only">Формат кадров</span>
            <select
              className="story-select"
              value={formatKey}
              onChange={(e) => onChangeFormat(e.target.value as CardFormatKey)}
            >
              {CARD_FORMAT_LIST.map((f) => (
                <option key={f.key} value={f.key}>
                  {f.name}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            className="story-ctrl-btn"
            onClick={() => void handleDownloadCurrentPng()}
            title="Скачать этот кадр PNG"
          >
            PNG
          </button>
          <button
            type="button"
            className={
              showThumbs ? 'story-ctrl-btn is-active' : 'story-ctrl-btn'
            }
            onClick={() => setShowThumbs((s) => !s)}
            title="Все слайды (T)"
            aria-label="Все слайды"
          >
            ▦
          </button>
          <button
            type="button"
            className="story-ctrl-btn"
            onClick={toggleFullscreen}
            title="Полный экран (F)"
            aria-label={isFullscreen ? 'Выйти из полного экрана' : 'Полный экран'}
          >
            ⛶
          </button>
          <button
            type="button"
            className="story-ctrl-btn"
            onClick={onClose}
            title="Закрыть (Esc)"
            aria-label="Закрыть просмотр истории"
          >
            ✕
          </button>
        </div>
      </div>
    </div>
  );
}
