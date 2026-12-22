import {
  formatDecimal,
  formatDurationRu,
  formatHourLabel,
  formatInt,
} from '../core/formatters';
import type { AnalysisReport } from '../types/telegram';

interface ParticipantsSectionProps {
  report: AnalysisReport;
}

export function ParticipantsSection({ report }: ParticipantsSectionProps) {
  if (report.participants.length === 0) {
    return null;
  }

  return (
    <section
      id="participants"
      className="section-block"
      aria-labelledby="participants-heading"
    >
      <div className="section-heading-row">
        <h2 id="participants-heading" className="section-title">
          Активность и темп ответов
        </h2>
        <p className="section-sub">
          {report.participants.some((p) => p.isBot) && (
            <>Боты входят в общую статистику. В рейтингах, портретах, номинациях и викторине участвуют только люди. </>
          )}
          Медиана паузы при ответе другому участнику в пределах 6 часов
          (рассчитывается от 5 ответов, чтобы ночной сон не искажал результат).
        </p>
      </div>

      <div className="participants-table-wrap">
        <table className="participants-table">
          <thead>
            <tr>
              <th>Участник</th>
              <th>Сообщений</th>
              <th>Доля в чате</th>
              <th>Слов / сообщение</th>
              <th>Медиана ответа</th>
            </tr>
          </thead>
          <tbody>
            {report.participants.map((person) => {
              const barWidth = Math.max(4, Math.round(person.sharePercent * 1.2));
              return (
                <tr key={person.id}>
                  <td>
                    <strong>{person.name}</strong>
                    {person.isBot && <span className="bot-label">бот</span>}
                  </td>
                  <td>{formatInt(person.messageCount)}</td>
                  <td>
                    <div className="share-cell">
                      <svg
                        className="share-svg"
                        viewBox="0 0 120 10"
                        role="img"
                        aria-label={`Доля ${person.sharePercent.toFixed(1)}%`}
                      >
                        <rect
                          x={0}
                          y={1}
                          width={120}
                          height={8}
                          rx={4}
                          className="share-track"
                        />
                        <rect
                          x={0}
                          y={1}
                          width={barWidth}
                          height={8}
                          rx={4}
                          className="share-fill"
                        />
                      </svg>
                      <span>{formatDecimal(person.sharePercent, 1)}%</span>
                    </div>
                  </td>
                  <td>{formatDecimal(person.avgWordsPerMessage, 1)}</td>
                  <td>
                    {person.medianReplySec !== null
                      ? `${formatDurationRu(person.medianReplySec)} (${formatInt(person.replySampleSize)})`
                      : 'мало данных'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {report.fingerprints.length > 0 && (
        <div className="fingerprints-block">
          <div className="fingerprints-head">
            <h3 className="panel-title">Речевые портреты участников</h3>
            <p className="panel-caption">
              Роль и характерные слова определяем от 15 сообщений. Характерные слова отобраны алгоритмом Log-Odds (слова, которые
              звучат у конкретного участника заметно чаще, чем у остальных в чате).
            </p>
          </div>

          <div className="fingerprints-grid">
            {report.fingerprints.map((fp) => (
              <article key={fp.participantId} className="fingerprint-card">
                <div className="fingerprint-top">
                  <div>
                    <h4 className="fingerprint-name">{fp.participantName}</h4>
                    <span className="fingerprint-role">{fp.roleTitle}</span>
                  </div>
                  {fp.topEmojis.length > 0 && (
                    <div className="fingerprint-emojis" aria-label="Частые эмодзи">
                      {fp.topEmojis.map((em) => (
                        <span key={em.emoji} title={`${formatInt(em.count)} раз`}>
                          {em.emoji}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <dl className="fingerprint-stats">
                  <div>
                    <dt>Пик активности</dt>
                    <dd>{formatHourLabel(fp.peakHour)}</dd>
                  </div>
                  <div>
                    <dt>Слов в реплике</dt>
                    <dd>{formatDecimal(fp.avgWordsPerMessage, 1)}</dd>
                  </div>
                  <div>
                    <dt>Вопросов</dt>
                    <dd>{fp.questionSharePercent}%</dd>
                  </div>
                  <div>
                    <dt>Реплик со смехом</dt>
                    <dd>{formatInt(fp.laughCount)}</dd>
                  </div>
                </dl>

                {fp.characteristicWords.length > 0 && (
                  <div className="fingerprint-words">
                    <span className="fingerprint-words-label">Фирменные слова:</span>
                    <div className="fingerprint-chips">
                      {fp.characteristicWords.map((cw) => (
                        <span
                          key={cw.word}
                          className="fingerprint-chip"
                          title={`Упомянуто ${formatInt(cw.count)} раз, z-оценка ${cw.zScore}`}
                        >
                          {cw.word}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </article>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
