import { formatInt } from '../core/formatters';
import type { AnalysisReport } from '../types/telegram';

interface VocabularySectionProps {
  report: AnalysisReport;
}

export function VocabularySection({ report }: VocabularySectionProps) {
  const hasWords = report.wordOfYear !== null && report.topWords.length > 0;
  const hasEmojis = report.topEmojis.length > 0;

  if (!hasWords && !hasEmojis) {
    return null;
  }

  const maxWordCount = Math.max(
    1,
    ...(report.topWords.map((w) => w.count) ?? [1]),
  );

  return (
    <section
      id="vocabulary"
      className="section-block"
      aria-labelledby="vocab-heading"
    >
      <div className="section-heading-row">
        <h2 id="vocab-heading" className="section-title">
          Слова и эмодзи
        </h2>
        <p className="section-sub">
          Близкие словоформы объединяются русским стеммером Snowball (в списке
          показана самая частая форма группы); исключены предлоги, местоимения,
          частые связки и ссылки.
        </p>
      </div>

      <div className="vocab-grid">
        {report.wordOfYear && (
          <article className="word-of-year-card">
            <span className="word-of-year-label">Слово года в чате</span>
            <p className="word-of-year-big">«{report.wordOfYear.word}»</p>
            <span className="word-of-year-meta">
              Встречалось {formatInt(report.wordOfYear.count)} раз в выбранном
              периоде.
            </span>
          </article>
        )}

        {hasWords && (
          <article className="panel-card">
            <h3 className="panel-title">Топ-10 частых слов</h3>
            <div className="word-list">
              {report.topWords.map((item) => {
                const width = Math.max(
                  8,
                  Math.round((item.count / maxWordCount) * 160),
                );
                return (
                  <div key={item.word} className="word-row">
                    <span className="word-name">{item.word}</span>
                    <svg
                      className="word-bar-svg"
                      viewBox="0 0 160 8"
                      aria-hidden="true"
                    >
                      <rect
                        x={0}
                        y={0}
                        width={160}
                        height={8}
                        rx={4}
                        className="share-track"
                      />
                      <rect
                        x={0}
                        y={0}
                        width={width}
                        height={8}
                        rx={4}
                        className="share-fill"
                      />
                    </svg>
                    <strong>{formatInt(item.count)}</strong>
                  </div>
                );
              })}
            </div>
          </article>
        )}

        {hasEmojis && (
          <article className="panel-card">
            <h3 className="panel-title">Топ-10 эмодзи</h3>
            <div className="emoji-grid">
              {report.topEmojis.map((item) => (
                <div key={item.emoji} className="emoji-cell">
                  <span className="emoji-char">{item.emoji}</span>
                  <span className="emoji-count">{formatInt(item.count)}</span>
                </div>
              ))}
            </div>
          </article>
        )}
      </div>
    </section>
  );
}
