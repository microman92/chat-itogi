import { NOMINATION_STYLE_LABELS } from '../core/nominations';
import type {
  NominationCard,
  NominationStyle,
  SkippedNomination,
} from '../types/telegram';

interface NominationsSectionProps {
  nominations: NominationCard[];
  skipped: SkippedNomination[];
  nominationStyle: NominationStyle;
  canShare: boolean;
  isExporting: boolean;
  onDownloadCardPng: (nomination: NominationCard) => void;
  onShareCardPng: (nomination: NominationCard) => void;
}

export function NominationsSection({
  nominations,
  skipped,
  nominationStyle,
  canShare,
  isExporting,
  onDownloadCardPng,
  onShareCardPng,
}: NominationsSectionProps) {
  if (nominations.length === 0 && skipped.length === 0) {
    return null;
  }

  return (
    <section
      id="nominations"
      className="section-block"
      aria-labelledby="nominations-heading"
    >
      <div className="section-heading-row">
        <h2 id="nominations-heading" className="section-title">
          {nominationStyle === 'love' ? 'Номинации для любимых' : 'Номинации чата'}
        </h2>
        <p className="section-sub">
          Открыто {nominations.length} номинаций · стиль «
          {NOMINATION_STYLE_LABELS[nominationStyle]}» — все они попадают в
          Stories. Категории без надёжных данных скрываются автоматически.
        </p>
      </div>

      {nominations.length > 0 ? (
        <div className="nominations-grid">
          {nominations.map((nom) => (
            <article key={nom.id} className={`nom-card tone-${nom.tone}`}>
              <div className="nom-head">
                <span className="nom-tag">
                  <span className="nom-tag-dot" aria-hidden="true" />
                  {nom.title}
                </span>
                <h3 className="nom-winner">{nom.winnerName}</h3>
                <p className="nom-metric">{nom.metricValue}</p>
              </div>

              <p className="nom-comment">{nom.comment}</p>

              {nom.quote && <p className="nom-quote">«{nom.quote}»</p>}

              <p className="nom-formula">Как посчитано: {nom.formula}</p>

              <div className="nom-footer">
                <button
                  type="button"
                  className="btn btn--primary btn--sm"
                  disabled={isExporting}
                  onClick={() => onDownloadCardPng(nom)}
                >
                  Скачать PNG
                </button>
                {canShare && (
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm"
                    disabled={isExporting}
                    onClick={() => onShareCardPng(nom)}
                  >
                    Поделиться
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="empty-filter-box">
          <p className="section-sub">
            В выбранной выборке недостаточно сообщений для надёжного подсчёта
            номинаций.
          </p>
        </div>
      )}

      {skipped.length > 0 && (
        <details className="skipped-details">
          <summary>
            Скрытые номинации ({skipped.length}) — почему они не показаны
          </summary>
          <ul className="skipped-list">
            {skipped.map((item) => (
              <li key={item.id}>
                <strong>{item.title}:</strong> {item.reason}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
