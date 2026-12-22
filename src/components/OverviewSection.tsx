import {
  formatChatTypeRu,
  formatDateRu,
  formatDurationRu,
  formatHourLabel,
  formatInt,
  pluralize,
} from '../core/formatters';
import type { StorySlide } from '../export/storyDeck';
import type { AnalysisReport } from '../types/telegram';

interface OverviewSectionProps {
  report: AnalysisReport;
  slides: StorySlide[];
  hasFilters: boolean;
  onWatchStory: (startIndex: number, autoplay: boolean) => void;
  onStartQuiz: () => void;
}

export function OverviewSection({
  report,
  slides,
  hasFilters,
  onWatchStory,
  onStartQuiz,
}: OverviewSectionProps) {
  const { general, media } = report;

  const hasMedia =
    media.links > 0 ||
    media.voices > 0 ||
    media.photos > 0 ||
    media.stickers > 0 ||
    media.videoNotes > 0;

  return (
    <section
      id="overview"
      className="section-block"
      aria-labelledby="overview-heading"
    >
      <div className="overview-banner">
        <div className="overview-meta">
          <span className="overview-tag">
            {formatChatTypeRu(report.chatType)}
          </span>
          <span className="overview-period">
            {formatDateRu(report.dateFrom)} — {formatDateRu(report.dateTo)}
          </span>
        </div>
        <h1 id="overview-heading" className="overview-chat-title">
          {report.chatName}
        </h1>

        <div className="story-cta-row">
          <button
            type="button"
            className="btn btn--primary story-pill"
            disabled={slides.length === 0}
            onClick={() => onWatchStory(0, true)}
          >
            ▶ Смотреть историю
          </button>
          <button
            type="button"
            className="btn btn--secondary story-pill"
            disabled={report.general.totalMessages < 5}
            onClick={onStartQuiz}
          >
            Викторина по чату
          </button>
          <a href={hasFilters ? '#filters' : '#export'} className="btn btn--ghost story-pill">
            {hasFilters ? 'Настройки среза' : 'Скачать карточки'}
          </a>
        </div>

        {slides.length > 0 && (
          <details className="story-index">
            <summary>Все слайды ({slides.length})</summary>
            <div
              className="story-strip"
              aria-label="Быстрый переход к кадрам истории"
            >
              {slides.map((slide, idx) => (
                <button
                  key={slide.id}
                  type="button"
                  className="story-chip"
                  onClick={() => onWatchStory(idx, false)}
                >
                  <span className="story-chip-num">{idx + 1}</span>
                  <span>{slide.title}</span>
                </button>
              ))}
            </div>
          </details>
        )}
      </div>

      <div className="editorial-ledger" aria-label="Ключевые показатели чата">
        <div className="ledger-hero-row">
          <article className="ledger-hero-cell">
            <span className="stat-label">Всего сообщений</span>
            <strong className="ledger-hero-value">
              {formatInt(general.totalMessages)}
            </strong>
            <span className="stat-detail">
              В среднем ~{formatInt(general.avgMessagesPerActiveDay)}{' '}
              {pluralize(
                Math.round(general.avgMessagesPerActiveDay),
                'сообщение',
                'сообщения',
                'сообщений',
              )}{' '}
              в активный день (без учёта служебных событий).
            </span>
          </article>

          <article className="ledger-hero-cell">
            <span className="stat-label">Написано слов</span>
            <strong className="ledger-hero-value">
              {general.totalWords > 0 ? formatInt(general.totalWords) : '—'}
            </strong>
            <span className="stat-detail">
              {general.totalWords > 0
                ? `Участвовали ${formatInt(report.participantCount)} ${pluralize(report.participantCount, 'участник', 'участника', 'участников')} (ссылки в число слов не входят).`
                : 'В выбранных сообщениях нет текстовых слов.'}
            </span>
          </article>
        </div>

        <div className="ledger-grid-4">
          <article className="ledger-cell">
            <span className="stat-label">Активные дни</span>
            <strong className="stat-value">
              {formatInt(general.activeDays)}
            </strong>
            <span className="stat-detail">
              {general.activeDaysPercent}% выбранного периода, серия подряд:{' '}
              {formatInt(general.longestDayStreak)}{' '}
              {pluralize(general.longestDayStreak, 'день', 'дня', 'дней')}.
            </span>
          </article>

          <article className="ledger-cell">
            <span className="stat-label">Пиковый час</span>
            <strong className="stat-value is-amber">
              {formatHourLabel(general.peakHour)}
            </strong>
            <span className="stat-detail">
              Отправлено {formatInt(general.peakHourMessages)}{' '}
              {pluralize(
                general.peakHourMessages,
                'сообщение',
                'сообщения',
                'сообщений',
              )}
              .
            </span>
          </article>

          <article className="ledger-cell">
            <span className="stat-label">Самый активный день</span>
            <strong className="stat-value">
              {general.busiestDay
                ? formatDateRu(general.busiestDay.dateKey)
                : '—'}
            </strong>
            <span className="stat-detail">
              {general.busiestDay
                ? `${formatInt(general.busiestDay.count)} ${pluralize(general.busiestDay.count, 'сообщение', 'сообщения', 'сообщений')} за сутки.`
                : 'Недостаточно данных.'}
            </span>
          </article>

          <article className="ledger-cell">
            <span className="stat-label">Самая длинная пауза</span>
            <strong className="stat-value">
              {general.longestPause
                ? formatDurationRu(general.longestPause.durationSec)
                : 'Меньше часа'}
            </strong>
            <span className="stat-detail">
              {general.longestPause
                ? `С ${formatDateRu(general.longestPause.fromDateKey)} по ${formatDateRu(general.longestPause.toDateKey)}.`
                : 'Чат не замолкал надолго.'}
            </span>
          </article>
        </div>
      </div>

      {hasMedia && (
        <div className="media-strip" aria-label="Сводка по ссылкам и медиа">
          {media.links > 0 && (
            <div className="media-item">
              <strong>{formatInt(media.links)}</strong>
              <span>
                {pluralize(media.links, 'ссылка', 'ссылки', 'ссылок')}
              </span>
            </div>
          )}
          {media.voices > 0 && (
            <div className="media-item">
              <strong>
                {formatInt(media.voices)}
                {media.voiceTotalSec > 0
                  ? ` (${formatDurationRu(media.voiceTotalSec)})`
                  : ''}
              </strong>
              <span>
                {pluralize(
                  media.voices,
                  'голосовое сообщение',
                  'голосовых сообщения',
                  'голосовых сообщений',
                )}
              </span>
            </div>
          )}
          {media.photos > 0 && (
            <div className="media-item">
              <strong>{formatInt(media.photos)}</strong>
              <span>фото</span>
            </div>
          )}
          {media.stickers > 0 && (
            <div className="media-item">
              <strong>{formatInt(media.stickers)}</strong>
              <span>
                {pluralize(media.stickers, 'стикер', 'стикера', 'стикеров')}
              </span>
            </div>
          )}
          {media.videoNotes > 0 && (
            <div className="media-item">
              <strong>{formatInt(media.videoNotes)}</strong>
              <span>
                {pluralize(
                  media.videoNotes,
                  'видеокружок',
                  'видеокружка',
                  'видеокружков',
                )}
              </span>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
