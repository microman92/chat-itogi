import { useRef, useState, type DragEvent, type ChangeEvent } from 'react';
import { ERROR_MESSAGES } from '../core/privacy';
import type { AppErrorCode } from '../types/telegram';

interface UploadScreenProps {
  errorCode: AppErrorCode | null;
  onSelectFile: (file: File) => void;
  onLoadDemo: () => void;
  onLoadCoupleDemo: () => void;
  onDismissError: () => void;
}

export function UploadScreen({
  errorCode,
  onSelectFile,
  onLoadDemo,
  onLoadCoupleDemo,
  onDismissError,
}: UploadScreenProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const errorDetails = errorCode ? ERROR_MESSAGES[errorCode] : null;

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      onSelectFile(file);
    }
    event.target.value = '';
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) {
      onSelectFile(file);
    }
  };

  return (
    <>
      <section className="hero-section">
        <div className="wrap">
          {errorDetails && (
            <div className="error-banner" role="alert">
              <div>
                <h2>{errorDetails.title}</h2>
                <p>{errorDetails.hint}</p>
              </div>
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={onDismissError}
              >
                Понятно
              </button>
            </div>
          )}

          <div className="hero-grid">
            <div className="hero-copy">
              <h1 className="hero-title">
                Итоги переписки Telegram без отправки в сеть
              </h1>

              <p className="hero-lead">
                Подходит для чатов любимых, друзей, семьи, коллег и личных диалогов.
                Откройте JSON- или ZIP-экспорт из Telegram Desktop прямо в
                браузере и получите годовую статистику, слово года, темп
                ответов, номинации с формулами и интерактивную историю в
                формате сторис.
              </p>

              <div className="btn-row">
                <input
                  ref={inputRef}
                  type="file"
                  accept=".json,.zip,application/json,application/zip"
                  className="sr-only"
                  onChange={handleFileChange}
                />
                <button
                  type="button"
                  className="btn btn--primary"
                  onClick={() => inputRef.current?.click()}
                >
                  Выбрать JSON или ZIP
                </button>
                <button
                  type="button"
                  className="btn btn--secondary"
                  onClick={onLoadDemo}
                >
                  Открыть демо-чат
                </button>
                <button
                  type="button"
                  className="btn btn--ghost"
                  onClick={onLoadCoupleDemo}
                >
                  Демо для любимых
                </button>
              </div>

              <div className="hero-facts" aria-label="Гарантии приватности">
                <span className="hero-fact-item">Обработка только в браузере</span>
                <span className="hero-fact-item">CSP connect-src &apos;none&apos;</span>
                <span className="hero-fact-item">Цитаты скрыты по умолчанию</span>
              </div>
            </div>

            <div className="intake-sheet">
              <div className="intake-header">
                <span>Локальный приём экспорта</span>
                <span className="intake-limit">JSON или ZIP до 2 ГБ</span>
              </div>

              <div className="dropzone-stage">
                <div
                  className={isDragging ? 'dropzone is-dragging' : 'dropzone'}
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                >
                  <div className="dropzone-icon" aria-hidden="true">
                    <svg
                      width="22"
                      height="22"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                      <polyline points="17 8 12 3 7 8" />
                      <line x1="12" y1="3" x2="12" y2="15" />
                    </svg>
                  </div>
                  <p className="dropzone-title">
                    Перетащите файл result.json или архив сюда
                  </p>
                  <p className="dropzone-sub">
                    Поддерживаются одиночные чаты и мульти-чат экспорты Telegram
                    Desktop
                  </p>
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm"
                    onClick={() => inputRef.current?.click()}
                  >
                    Выбрать на устройстве
                  </button>
                </div>

                <div className="intake-specs" aria-label="Что войдёт в отчёт">
                  <div className="intake-spec-cell">
                    <span className="intake-spec-label">История</span>
                    <strong className="intake-spec-val">Плеер сторис</strong>
                  </div>
                  <div className="intake-spec-cell">
                    <span className="intake-spec-label">Режимы и номинации</span>
                    <strong className="intake-spec-val">4 стиля · с формулами</strong>
                  </div>
                  <div className="intake-spec-cell">
                    <span className="intake-spec-label">Выгрузка</span>
                    <strong className="intake-spec-val">PNG, PDF, CSV</strong>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="guides-band" aria-labelledby="guides-heading">
        <div className="wrap">
          <div className="section-heading-row">
            <h2 id="guides-heading" className="section-title">
              Как подготовить файл переписки
            </h2>
            <p className="section-sub">
              Вся выгрузка делается штатными средствами Telegram Desktop без
              подключения аккаунта.
            </p>
          </div>

          <div className="guides-grid">
            <article className="guide-card">
              <h3>На компьютере в Telegram Desktop</h3>
              <ol className="guide-steps">
                <li>
                  Откройте чат и нажмите меню <strong>⋮ — Экспорт истории чата</strong>{' '}
                  (или Настройки — Продвинутые — Экспорт данных для всех чатов).
                </li>
                <li>
                  Снимите галочки с фото, видео, голосовых и файлов — так
                  экспорт пройдёт за пару секунд.
                </li>
                <li>
                  В графе <strong>Формат</strong> выберите{' '}
                  <strong>Машиночитаемый JSON</strong> и нажмите{' '}
                  <strong>Экспортировать</strong>.
                </li>
                <li>
                  Выберите готовый файл <strong>result.json</strong> в окне выше.
                </li>
              </ol>
            </article>

            <article className="guide-card">
              <h3>На телефоне</h3>
              <ol className="guide-steps">
                <li>
                  Мобильное приложение Telegram не выгружает JSON напрямую —
                  сделайте экспорт без медиа один раз на ПК.
                </li>
                <li>
                  Перешлите <strong>result.json</strong> (или сжатый{' '}
                  <strong>.zip</strong>) себе в <strong>Избранное</strong>.
                </li>
                <li>
                  Сохраните файл на телефон и откройте его здесь через кнопку{' '}
                  <strong>Выбрать JSON или ZIP</strong>.
                </li>
                <li>
                  Готовые карточки можно выгрузить в формате <strong>9:16</strong>{' '}
                  или отправить в чат кнопкой <strong>Поделиться</strong>.
                </li>
              </ol>
            </article>
          </div>
        </div>
      </section>
    </>
  );
}
