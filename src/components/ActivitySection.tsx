import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import { formatDateRu, formatHourLabel, formatInt, pluralize } from '../core/formatters';
import type { AnalysisReport } from '../types/telegram';

interface ActivitySectionProps {
  report: AnalysisReport;
}

interface BarInfo {
  bar: SVGRectElement;
  label: string;
  messages: string;
}

function BarTooltip({ bar, label, messages }: BarInfo) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const tip = ref.current!;
    const rect = bar.getBoundingClientRect();
    const section = tip.parentElement!.getBoundingClientRect();
    const center = rect.left + rect.width / 2;
    const maxLeft = document.documentElement.clientWidth - tip.offsetWidth - 8;
    const left = Math.max(8, Math.min(center - tip.offsetWidth / 2, maxLeft));
    const above = rect.top - tip.offsetHeight - 10;
    const headerBottom = document.querySelector('.site-nav')?.getBoundingClientRect().bottom ?? 0;
    const top = above < headerBottom + 4 ? rect.bottom + 10 : above;
    tip.style.left = left - section.left + 'px';
    tip.style.top = top - section.top + 'px';
  }, [bar, messages]);

  return (
    <div ref={ref} className="bar-tooltip" role="tooltip">
      <span>{label}</span>
      <strong>{messages}</strong>
    </div>
  );
}

export function ActivitySection({ report }: ActivitySectionProps) {
  const [active, setActive] = useState<BarInfo | null>(null);

  useEffect(() => {
    if (!active) return;
    const hide = () => setActive(null);
    const outside = (event: Event) => {
      if (event.target !== active.bar) hide();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') hide();
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', escape);
    window.addEventListener('resize', hide);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', escape);
      window.removeEventListener('resize', hide);
    };
  }, [active]);

  function barProps(label: string, count: number) {
    const messages = formatInt(count) + ' ' + pluralize(count, 'сообщение', 'сообщения', 'сообщений');
    const show = (bar: SVGRectElement) => setActive({ bar, label, messages });
    return {
      tabIndex: 0,
      role: 'img',
      'aria-label': label + ', ' + messages,
      onPointerEnter: (event: PointerEvent<SVGRectElement>) => show(event.currentTarget),
      onPointerLeave: (event: PointerEvent<SVGRectElement>) => {
        if (event.pointerType !== 'touch') setActive(null);
      },
      onFocus: (event: React.FocusEvent<SVGRectElement>) => show(event.currentTarget),
      onBlur: () => setActive(null),
    };
  }

  const maxHourly = Math.max(1, ...report.hourly.map((h) => h.count));
  const maxWeekday = Math.max(1, ...report.weekdays.map((w) => w.count));
  const maxMonthly = Math.max(1, ...report.monthly.map((m) => m.count));

  const chartHeight = 140;
  const barAreaHeight = 112;

  return (
    <section
      id="activity"
      className="section-block"
      aria-labelledby="activity-heading"
    >
      {active && <BarTooltip {...active} />}
      <div className="section-heading-row">
        <h2 id="activity-heading" className="section-title">
          Ритм переписки
        </h2>
        <p className="section-sub">
          Распределение по времени суток и дням недели (по локальному времени
          экспорта).
        </p>
      </div>

      <div className="charts-grid">
        <article className="panel-card">
          <h3 className="panel-title">Часы суток (00:00 — 23:00)</h3>
          <p className="panel-caption">
            Самый активный час — {formatHourLabel(report.general.peakHour)} (
            {formatInt(report.general.peakHourMessages)} сообщений).
          </p>

          <svg
            className="chart-svg"
            viewBox="0 0 600 150"
            role="group"
            aria-label="График сообщений по 24 часам суток"
          >
            {report.hourly.map((bucket, idx) => {
              const slotW = 600 / 24;
              const barW = slotW - 5;
              const barH =
                bucket.count === 0
                  ? 2
                  : Math.max(
                      6,
                      Math.round((bucket.count / maxHourly) * barAreaHeight),
                    );
              const x = idx * slotW + 2.5;
              const y = chartHeight - 24 - barH;
              const cls =
                bucket.hour === report.general.peakHour
                  ? 'chart-bar-peak'
                  : bucket.hour <= 5
                    ? 'chart-bar-night'
                    : 'chart-bar-default';

              return (
                <g key={bucket.hour}>
                  <rect
                    {...barProps(formatHourLabel(bucket.hour), bucket.count)}
                    x={x}
                    y={y}
                    width={barW}
                    height={barH}
                    rx={3}
                    className={cls}
                  />
                  {idx % 3 === 0 && (
                    <text
                      x={x + barW / 2}
                      y={140}
                      textAnchor="middle"
                      className="chart-axis-text"
                    >
                      {String(bucket.hour).padStart(2, '0')}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>

          <div className="chart-legend">
            <span>
              <i className="legend-dot is-peak" aria-hidden="true" />
              Пиковый час
            </span>
            <span>
              <i className="legend-dot is-night" aria-hidden="true" />
              Ночная зона (00–05)
            </span>
            <span>
              <i className="legend-dot is-day" aria-hidden="true" />
              Остальное время
            </span>
          </div>
        </article>

        <article className="panel-card">
          <h3 className="panel-title">Дни недели</h3>
          <p className="panel-caption">
            Показывает, в какие дни недели переписка оживает чаще всего.
          </p>

          <svg
            className="chart-svg"
            viewBox="0 0 360 150"
            role="group"
            aria-label="График сообщений по дням недели"
          >
            {report.weekdays.map((bucket, idx) => {
              const slotW = 360 / 7;
              const barW = slotW - 14;
              const barH =
                bucket.count === 0
                  ? 2
                  : Math.max(8, Math.round((bucket.count / maxWeekday) * 96));
              const x = idx * slotW + 7;
              const y = 118 - barH;
              const isMax = bucket.count === maxWeekday && bucket.count > 0;

              return (
                <g key={bucket.weekday}>
                  <rect
                    {...barProps(bucket.label, bucket.count)}
                    x={x}
                    y={y}
                    width={barW}
                    height={barH}
                    rx={4}
                    className={isMax ? 'chart-bar-peak' : 'chart-bar-default'}
                  />
                  <text
                    x={x + barW / 2}
                    y={y - 6}
                    textAnchor="middle"
                    className="chart-axis-text"
                  >
                    {formatInt(bucket.count)}
                  </text>
                  <text
                    x={x + barW / 2}
                    y={140}
                    textAnchor="middle"
                    className="chart-value-text"
                  >
                    {bucket.label}
                  </text>
                </g>
              );
            })}
          </svg>
        </article>
      </div>

      {report.monthly.length >= 2 && (
        <article className="panel-card">
          <h3 className="panel-title">Динамика по месяцам</h3>
          <p className="panel-caption">
            Отображается, если выбранный период охватывает от двух месяцев.
          </p>

          <svg
            className="chart-svg"
            viewBox={`0 0 ${Math.max(480, report.monthly.length * 56)} 148`}
            role="group"
            aria-label="График сообщений по месяцам"
          >
            {report.monthly.map((bucket, idx) => {
              const totalW = Math.max(480, report.monthly.length * 56);
              const slotW = totalW / report.monthly.length;
              const barW = Math.min(38, slotW - 10);
              const barH =
                bucket.count === 0
                  ? 2
                  : Math.max(8, Math.round((bucket.count / maxMonthly) * 94));
              const x = idx * slotW + (slotW - barW) / 2;
              const y = 116 - barH;
              const isMax = bucket.count === maxMonthly && bucket.count > 0;

              return (
                <g key={bucket.monthKey}>
                  <rect
                    {...barProps(bucket.label, bucket.count)}
                    x={x}
                    y={y}
                    width={barW}
                    height={barH}
                    rx={4}
                    className={isMax ? 'chart-bar-peak' : 'chart-bar-night'}
                  />
                  <text
                    x={x + barW / 2}
                    y={138}
                    textAnchor="middle"
                    className="chart-axis-text"
                  >
                    {bucket.label}
                  </text>
                </g>
              );
            })}
          </svg>
        </article>
      )}

      {report.daily.length >= 10 && report.monthly.length >= 1 && (
        <article className="panel-card">
          <div className="heatmap-header">
            <div>
              <h3 className="panel-title">Тепловая карта по дням</h3>
              <p className="panel-caption">
                Интенсивность переписки по числам месяца (наведите на клетку,
                чтобы увидеть дату и число сообщений).
              </p>
            </div>
            <div className="heatmap-legend" aria-hidden="true">
              <span>Меньше</span>
              <span className="heatmap-swatch heat-0" />
              <span className="heatmap-swatch heat-1" />
              <span className="heatmap-swatch heat-2" />
              <span className="heatmap-swatch heat-3" />
              <span className="heatmap-swatch heat-4" />
              <span>Больше</span>
            </div>
          </div>

          {(() => {
            const visibleMonths = report.monthly.slice(-12);
            const dayMap = new Map(report.daily.map((d) => [d.dateKey, d.count]));
            const maxDayCount = Math.max(1, ...report.daily.map((d) => d.count));
            const labelW = 86;
            const cellSize = 14;
            const gap = 3;
            const rowStep = cellSize + gap;
            const svgWidth = labelW + 31 * rowStep + 6;
            const svgHeight = 22 + visibleMonths.length * rowStep + 4;

            return (
              <div className="heatmap-scroll">
                <svg
                  className="heatmap-svg"
                  viewBox={`0 0 ${svgWidth} ${svgHeight}`}
                  role="img"
                  aria-label="Календарная тепловая карта переписки по дням"
                >
                  {[1, 5, 10, 15, 20, 25, 30].map((dayNum) => (
                    <text
                      key={dayNum}
                      x={labelW + (dayNum - 1) * rowStep + cellSize / 2}
                      y={12}
                      textAnchor="middle"
                      className="chart-axis-text"
                    >
                      {dayNum}
                    </text>
                  ))}

                  {visibleMonths.map((month, rowIdx) => {
                    const [yearStr, monthStr] = month.monthKey.split('-');
                    const yearNum = Number(yearStr);
                    const monthIndex = Number(monthStr) - 1;
                    const y = 20 + rowIdx * rowStep;

                    return (
                      <g key={month.monthKey}>
                        <text x={0} y={y + 11} className="chart-axis-text">
                          {month.label}
                        </text>
                        {Array.from({ length: 31 }, (_, idx) => idx + 1).map((dayNum) => {
                          const probe = new Date(Date.UTC(yearNum, monthIndex, dayNum));
                          if (probe.getUTCMonth() !== monthIndex) {
                            return null;
                          }
                          const dateKey = `${month.monthKey}-${String(dayNum).padStart(2, '0')}`;
                          const count = dayMap.get(dateKey) ?? 0;
                          const ratio = count / maxDayCount;
                          const tier =
                            count === 0
                              ? 0
                              : ratio <= 0.25
                                ? 1
                                : ratio <= 0.5
                                  ? 2
                                  : ratio <= 0.78
                                    ? 3
                                    : 4;
                          const x = labelW + (dayNum - 1) * rowStep;

                          return (
                            <rect
                              key={dateKey}
                              x={x}
                              y={y}
                              width={cellSize}
                              height={cellSize}
                              rx={3}
                              className={`heat-cell heat-${tier}`}
                            >
                              <title>
                                {formatDateRu(dateKey)}: {formatInt(count)} сообщ.
                              </title>
                            </rect>
                          );
                        })}
                      </g>
                    );
                  })}
                </svg>
              </div>
            );
          })()}
        </article>
      )}

      {report.milestones.length > 0 && (
        <article className="panel-card">
          <h3 className="panel-title">Вехи и повороты архива</h3>
          <p className="panel-caption">
            Главные события выбранного периода — без домыслов, строго по отметкам времени.
          </p>
          <ol className="timeline-list">
            {report.milestones.map((item) => (
              <li key={item.id} className="timeline-item">
                <span className="timeline-date">{item.dateLabel}</span>
                <div className="timeline-body">
                  <strong>{item.title}</strong>
                  <p>{item.detail}</p>
                </div>
              </li>
            ))}
          </ol>
        </article>
      )}
    </section>
  );
}
