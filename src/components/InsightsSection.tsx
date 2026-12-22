import {
  formatDateRu,
  formatDecimal,
  formatDurationRu,
  formatInt,
} from '../core/formatters';
import type { AnalysisReport } from '../types/telegram';

interface InsightsSectionProps {
  report: AnalysisReport;
}

function formatDeltaPercent(delta: number | null): string | null {
  if (delta === null) return null;
  if (delta > 0) return `+${delta}%`;
  return `${delta}%`;
}

export function InsightsSection({ report }: InsightsSectionProps) {
  const hasScale = report.scaleMetrics.length > 0;
  const cmp = report.periodComparison;

  if (!hasScale && !cmp) {
    return null;
  }

  return (
    <section
      id="insights"
      className="section-block"
      aria-labelledby="insights-heading"
    >
      <div className="section-heading-row">
        <h2 id="insights-heading" className="section-title">
          Масштаб и перемены
        </h2>
        <p className="section-sub">
          Перевод объёма переписки в наглядные ориентиры и сравнение двух
          отрезков времени по темпу и словарю.
        </p>
      </div>

      {hasScale && (
        <div className="scale-grid">
          {report.scaleMetrics.map((metric) => (
            <article key={metric.id} className="scale-card">
              <span className="scale-label">{metric.label}</span>
              <strong className="scale-value">
                {metric.value.split(/ (?=\d)/).map((part) => {
                  const [amount, unit] = part.split(' ');
                  return (
                    <span key={part}>
                      {amount} <small>{unit}</small>
                    </span>
                  );
                })}
              </strong>
              <p className="scale-formula">{metric.formula}</p>
            </article>
          ))}
        </div>
      )}

      {cmp && (
        <article className="panel-card comparison-panel">
          <div className="comparison-head">
            <div>
              <h3 className="panel-title">
                {cmp.mode === 'years'
                  ? `Сравнение лет: ${cmp.first.label} → ${cmp.second.label}`
                  : 'Первая и вторая половины периода'}
              </h3>
              <p className="panel-caption">
                {formatDateRu(cmp.first.dateFrom)} — {formatDateRu(cmp.first.dateTo)}{' '}
                против {formatDateRu(cmp.second.dateFrom)} —{' '}
                {formatDateRu(cmp.second.dateTo)}.
              </p>
            </div>
            {cmp.messagesDeltaPercent !== null && (
              <span
                className={`delta-badge ${
                  cmp.messagesDeltaPercent > 0
                    ? 'is-up'
                    : cmp.messagesDeltaPercent < 0
                      ? 'is-down'
                      : 'is-flat'
                }`}
              >
                {formatDeltaPercent(cmp.messagesDeltaPercent)} к объёму сообщений
              </span>
            )}
          </div>

          <div className="comparison-columns">
            <div className="comparison-col">
              <span className="comparison-period-tag">{cmp.first.label}</span>
              <dl className="comparison-dl">
                <div>
                  <dt>Сообщений</dt>
                  <dd>{formatInt(cmp.first.messages)}</dd>
                </div>
                <div>
                  <dt>В активный день</dt>
                  <dd>{formatDecimal(cmp.first.avgPerActiveDay, 1)}</dd>
                </div>
                <div>
                  <dt>Ночная доля</dt>
                  <dd>{cmp.first.nightSharePercent}%</dd>
                </div>
                <div>
                  <dt>Медиана ответа</dt>
                  <dd>
                    {cmp.first.medianReplySec !== null
                      ? formatDurationRu(cmp.first.medianReplySec)
                      : 'мало данных'}
                  </dd>
                </div>
                <div>
                  <dt>Голосовых / фото</dt>
                  <dd>
                    {formatInt(cmp.first.voiceCount)} / {formatInt(cmp.first.photoCount)}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="comparison-col comparison-col--accent">
              <span className="comparison-period-tag">
                {cmp.second.label}
                {cmp.avgPerDayDeltaPercent !== null && (
                  <em> ({formatDeltaPercent(cmp.avgPerDayDeltaPercent)} в день)</em>
                )}
              </span>
              <dl className="comparison-dl">
                <div>
                  <dt>Сообщений</dt>
                  <dd>{formatInt(cmp.second.messages)}</dd>
                </div>
                <div>
                  <dt>В активный день</dt>
                  <dd>{formatDecimal(cmp.second.avgPerActiveDay, 1)}</dd>
                </div>
                <div>
                  <dt>Ночная доля</dt>
                  <dd>{cmp.second.nightSharePercent}%</dd>
                </div>
                <div>
                  <dt>Медиана ответа</dt>
                  <dd>
                    {cmp.second.medianReplySec !== null
                      ? formatDurationRu(cmp.second.medianReplySec)
                      : 'мало данных'}
                  </dd>
                </div>
                <div>
                  <dt>Голосовых / фото</dt>
                  <dd>
                    {formatInt(cmp.second.voiceCount)} / {formatInt(cmp.second.photoCount)}
                  </dd>
                </div>
              </dl>
            </div>
          </div>

          {(cmp.appearedWords.length > 0 || cmp.fadedWords.length > 0) && (
            <div className="comparison-words-row">
              {cmp.appearedWords.length > 0 && (
                <div className="comparison-words-col">
                  <span className="fingerprint-words-label">
                    Появились во втором отрезке:
                  </span>
                  <div className="fingerprint-chips">
                    {cmp.appearedWords.map((w) => (
                      <span key={w.word} className="fingerprint-chip is-new">
                        +{w.word} ({formatInt(w.count)})
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {cmp.fadedWords.length > 0 && (
                <div className="comparison-words-col">
                  <span className="fingerprint-words-label">
                    Остались в первом отрезке:
                  </span>
                  <div className="fingerprint-chips">
                    {cmp.fadedWords.map((w) => (
                      <span key={w.word} className="fingerprint-chip is-faded">
                        {w.word} ({formatInt(w.count)})
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </article>
      )}
    </section>
  );
}
