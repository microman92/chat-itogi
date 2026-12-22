import {
  formatDateRu,
  formatDecimal,
  formatHourLabel,
  formatInt,
  pluralize,
} from '../core/formatters';
import type { AnalysisReport, CoupleParticipantCount } from '../types/telegram';

interface CoupleSectionProps {
  report: AnalysisReport;
}

function CoupleSplitBar({
  items,
  caption,
}: {
  items: CoupleParticipantCount[];
  caption: string;
}) {
  const topTwo = items.slice(0, 2);
  const total = topTwo.reduce((sum, item) => sum + item.count, 0);
  if (total === 0 || topTwo.length === 0) {
    return null;
  }

  const first = topTwo[0]!;
  const second = topTwo[1];
  const firstPct = Math.round((first.count / total) * 100);
  const firstWidth = Math.max(4, Math.round((first.count / total) * 240));

  return (
    <div className="couple-split-block">
      <div className="couple-split-caption">{caption}</div>
      <svg
        className="couple-split-svg"
        viewBox="0 0 240 12"
        role="img"
        aria-label={`${first.participantName}: ${firstPct}%${second ? `, ${second.participantName}: ${100 - firstPct}%` : ''}`}
      >
        <rect
          x={0}
          y={0}
          width={240}
          height={12}
          rx={6}
          className="couple-split-track"
        />
        <rect
          x={0}
          y={0}
          width={firstWidth}
          height={12}
          rx={6}
          className="couple-split-fill"
        />
      </svg>
      <div className="couple-split-legend">
        <span className="is-first">
          {first.participantName}: <strong>{formatInt(first.count)}</strong> ({firstPct}%)
        </span>
        {second && (
          <span className="is-second">
            {second.participantName}: <strong>{formatInt(second.count)}</strong> ({100 - firstPct}%)
          </span>
        )}
      </div>
    </div>
  );
}

export function CoupleSection({ report }: CoupleSectionProps) {
  const cs = report.coupleStats;
  if (report.nominationStyle !== 'love' || !cs) {
    return null;
  }

  const {
    loveConfessions,
    cuteWords,
    hearts,
    rituals,
    pronouns,
    initiative,
    tenderness,
    synchrony,
    sharedLanguage,
  } = cs;

  const nonZeroRituals = rituals.filter((r) => r.total > 0);
  const breakdownTotal =
    loveConfessions.breakdown.ambiguous +
    loveConfessions.breakdown.negated +
    loveConfessions.breakdown.other;
  const hasRomanticSignals =
    loveConfessions.totalMessages > 0 ||
    cuteWords.total > 0 ||
    hearts.total > 0 ||
    nonZeroRituals.length > 0;
  const pronounTotal = pronouns.weCount + pronouns.iCount;
  const weWidth =
    pronounTotal > 0 ? Math.max(4, Math.round((pronouns.weCount / pronounTotal) * 240)) : 0;

  return (
    <section
      id="couple"
      className="section-block"
      aria-labelledby="couple-heading"
    >
      <div className="section-heading-row">
        <h2 id="couple-heading" className="section-title">
          Между нами: любовь и нежность
        </h2>
        <p className="section-sub">
          Считаем признания, ласковые слова, сердечки, ритуалы и синхронность
          по словарям и правилам прямо в браузере — без ИИ и отправки переписки.
        </p>
      </div>

      {!hasRomanticSignals && (
        <div className="couple-note-box">
          <strong>Романтических маркеров пока немного</strong>
          <p>
            В этом срезе почти не нашлось прямых признаний, ласковых обращений
            или сердечек — зато ниже доступны инициатива, баланс «мы/я»,
            синхронность речи и общие слова.
          </p>
        </div>
      )}

      {loveConfessions.totalMessages > 0 && (
        <article className="panel-card couple-confessions-card">
          <div className="couple-hero-grid">
            <div className="couple-hero-stat">
              <span className="stat-label">Признания в любви</span>
              <strong className="couple-big-number">
                {formatInt(loveConfessions.totalMessages)}
              </strong>
              <p className="stat-detail">
                {pluralize(
                  loveConfessions.totalMessages,
                  'сообщение с признанием',
                  'сообщения с признаниями',
                  'сообщений с признаниями',
                )}{' '}
                · дней с «люблю»: <strong>{formatInt(loveConfessions.loveDaysCount)}</strong>.
                {loveConfessions.firstConfession && (
                  <>
                    {' '}
                    Первое в срезе —{' '}
                    <strong>{formatDateRu(loveConfessions.firstConfession.dateKey)}</strong>{' '}
                    ({loveConfessions.firstConfession.participantName},{' '}
                    {formatHourLabel(loveConfessions.firstConfession.hour)}).
                  </>
                )}
              </p>
            </div>

            <div className="couple-hero-side">
              <CoupleSplitBar
                items={loveConfessions.byParticipant}
                caption="Кто чаще признаётся"
              />
            </div>
          </div>

          {breakdownTotal > 0 && (
            <div className="couple-breakdown">
              <span className="fingerprint-words-label">
                Честный подсчёт (не каждое «люблю» — признание)
              </span>
              <div className="couple-breakdown-grid">
                <div className="couple-breakdown-cell is-love">
                  <span>Признания</span>
                  <strong>{formatInt(loveConfessions.breakdown.love)}</strong>
                </div>
                <div className="couple-breakdown-cell">
                  <span>Неоднозначно</span>
                  <strong>{formatInt(loveConfessions.breakdown.ambiguous)}</strong>
                </div>
                <div className="couple-breakdown-cell">
                  <span>«Не люблю…»</span>
                  <strong>{formatInt(loveConfessions.breakdown.negated)}</strong>
                </div>
                <div className="couple-breakdown-cell">
                  <span>«Люблю пиццу» и др.</span>
                  <strong>{formatInt(loveConfessions.breakdown.other)}</strong>
                </div>
              </div>
            </div>
          )}
        </article>
      )}

      {(cuteWords.total > 0 || hearts.total > 0) && (
        <div className="couple-pair-grid">
          {cuteWords.total > 0 && (
            <article className="panel-card">
              <div className="couple-card-head">
                <div>
                  <h3 className="panel-title">Ласковые обращения</h3>
                  <p className="panel-caption">
                    Слова из словаря нежности: котик, зайка, солнышко, родной и др.
                  </p>
                </div>
                <strong className="couple-inline-count">
                  {formatInt(cuteWords.total)}
                </strong>
              </div>

              <div className="fingerprint-chips">
                {cuteWords.topWords.map((w) => (
                  <span key={w.word} className="couple-chip">
                    {w.word} <strong>{formatInt(w.count)}</strong>
                  </span>
                ))}
              </div>

              {cuteWords.byParticipant.length >= 2 && (
                <div className="couple-partner-cols">
                  {cuteWords.byParticipant.slice(0, 2).map((p) => (
                    <div key={p.participantId} className="couple-partner-col">
                      <span className="couple-partner-name">
                        {p.participantName} · {formatInt(p.count)}
                      </span>
                      <span className="couple-partner-words">
                        {p.topWords.length > 0
                          ? p.topWords.map((w) => `${w.word} (${formatInt(w.count)})`).join(', ')
                          : 'Пока без совпадений'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </article>
          )}

          {hearts.total > 0 && (
            <article className="panel-card">
              <div className="couple-card-head">
                <div>
                  <h3 className="panel-title">Сердечки и поцелуи</h3>
                  <p className="panel-caption">
                    Сердца, влюблённые смайлы, объятия и поцелуи в тексте.
                  </p>
                </div>
                <strong className="couple-inline-count">
                  {formatInt(hearts.total)}
                </strong>
              </div>

              <div className="emoji-grid">
                {hearts.topEmojis.map((em) => (
                  <div key={em.emoji} className="emoji-cell">
                    <span className="emoji-char">{em.emoji}</span>
                    <span className="emoji-count">{formatInt(em.count)}</span>
                  </div>
                ))}
              </div>

              <CoupleSplitBar
                items={hearts.byParticipant}
                caption="Кто чаще отправляет сердечки"
              />
            </article>
          )}
        </div>
      )}

      {(nonZeroRituals.length > 0 || pronounTotal > 0 || initiative.totalConversations > 0) && (
        <div className="couple-pair-grid">
          {nonZeroRituals.length > 0 && (
            <article className="panel-card">
              <h3 className="panel-title">Наши ритуалы</h3>
              <p className="panel-caption">
                Маленькие привычки, из которых складывается тепло каждый день.
              </p>
              <div className="couple-rituals-grid">
                {nonZeroRituals.map((r) => {
                  const leader = r.byParticipant[0];
                  return (
                    <div key={r.key} className="couple-ritual-cell">
                      <span className="couple-ritual-label">{r.label}</span>
                      <strong className="couple-ritual-value">
                        {formatInt(r.total)}
                      </strong>
                      {leader && leader.count > 0 && (
                        <span className="couple-ritual-leader">
                          {leader.participantName} · {formatInt(leader.count)}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </article>
          )}

          <article className="panel-card couple-balance-card">
            <h3 className="panel-title">Баланс и инициатива</h3>
            {pronounTotal > 0 && (
              <div className="couple-split-block">
                <div className="couple-split-caption">
                  Местоимения «мы» vs «я» ({pronouns.weSharePercent}% «мы»)
                </div>
                <svg
                  className="couple-split-svg"
                  viewBox="0 0 240 12"
                  role="img"
                  aria-label={`Мы: ${pronouns.weSharePercent}%, Я: ${100 - pronouns.weSharePercent}%`}
                >
                  <rect
                    x={0}
                    y={0}
                    width={240}
                    height={12}
                    rx={6}
                    className="couple-split-track"
                  />
                  <rect
                    x={0}
                    y={0}
                    width={weWidth}
                    height={12}
                    rx={6}
                    className="couple-split-fill"
                  />
                </svg>
                <div className="couple-split-legend">
                  <span className="is-first">
                    «Мы / наш»: <strong>{formatInt(pronouns.weCount)}</strong>
                  </span>
                  <span className="is-second">
                    «Я / мой»: <strong>{formatInt(pronouns.iCount)}</strong>
                  </span>
                </div>
              </div>
            )}

            <CoupleSplitBar
              items={initiative.dayFirst}
              caption="Кто пишет первым за день"
            />
            <CoupleSplitBar
              items={initiative.conversationStarter}
              caption={`Кто начинает новый разговор (после паузы от 1 ч, всего ${formatInt(initiative.totalConversations)})`}
            />

            {tenderness.length >= 2 && (
              <div className="couple-tenderness-row">
                <span className="fingerprint-words-label">
                  Индекс нежности (на 100 сообщений)
                </span>
                <div className="couple-tenderness-list">
                  {tenderness.slice(0, 2).map((t) => (
                    <span key={t.participantId} className="couple-chip">
                      {t.participantName} <strong>{formatDecimal(t.scorePer100)}</strong>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </article>
        </div>
      )}

      {(synchrony !== null || sharedLanguage.length > 0) && (
        <article className="panel-card">
          <div className="couple-sync-layout">
            <div className="couple-sync-main">
              <h3 className="panel-title">Синхронность вдвоём</h3>
              {synchrony && !synchrony.lowData ? (
                <>
                  <div className="couple-sync-score">
                    <strong>{synchrony.index}%</strong>
                    <span>
                      сходства словаря, манеры письма и часов активности
                      (не психологическая совместимость).
                    </span>
                  </div>
                  <div className="couple-sync-bars">
                    {[
                      { label: 'Общие слова (Жаккар)', pct: synchrony.jaccardPercent },
                      { label: 'Частоты слов (косинус)', pct: synchrony.cosinePercent },
                      { label: 'Стиль сообщений', pct: synchrony.stylePercent },
                      { label: 'Время активности', pct: synchrony.hourSimPercent },
                    ].map((row) => (
                      <div key={row.label} className="couple-sync-row">
                        <span>{row.label}</span>
                        <svg
                          className="word-bar-svg"
                          viewBox="0 0 160 8"
                          aria-hidden="true"
                        >
                          <rect x={0} y={0} width={160} height={8} rx={4} className="share-track" />
                          <rect
                            x={0}
                            y={0}
                            width={Math.max(row.pct > 0 ? 6 : 0, Math.round((row.pct / 100) * 160))}
                            height={8}
                            rx={4}
                            className="share-fill"
                          />
                        </svg>
                        <strong>{row.pct}%</strong>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <p className="panel-caption">
                  Мало текста для надёжного сравнения: нужно минимум 2
                  участника и по 100 значимых слов у каждого.
                </p>
              )}
            </div>

            {sharedLanguage.length > 0 && (
              <div className="couple-shared-side">
                <h3 className="panel-title">Наш общий язык</h3>
                <p className="panel-caption">
                  Слова, которые часто встречаются у обоих (минимум по 3 раза у каждого).
                </p>
                <div className="fingerprint-chips">
                  {sharedLanguage.map((item) => (
                    <span
                      key={item.word}
                      className="couple-chip"
                      title={item.counts
                        .map((c) => `${c.participantName}: ${formatInt(c.count)}`)
                        .join(' · ')}
                    >
                      {item.word} <strong>{formatInt(item.total)}</strong>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </article>
      )}
    </section>
  );
}
