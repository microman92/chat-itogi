import { formatFileSize } from '../core/formatters';

interface ProgressScreenProps {
  percent: number;
  stage: string;
  detail?: string;
  fileName: string;
  fileSizeBytes: number | null;
  onCancel: () => void;
}

export function ProgressScreen({
  percent,
  stage,
  detail,
  fileName,
  fileSizeBytes,
  onCancel,
}: ProgressScreenProps) {
  return (
    <section className="progress-section" aria-live="polite">
      <div className="wrap">
        <div className="progress-card">
          <div className="progress-header">
            <h1 className="progress-stage">{stage}</h1>
            <span className="progress-percent">{percent}%</span>
          </div>

          <progress className="native-progress" value={percent} max={100} />

          {detail && <p className="progress-meta">{detail}</p>}
          <p className="progress-meta">
            Файл: {fileName}
            {fileSizeBytes !== null ? ` (${formatFileSize(fileSizeBytes)})` : ''}
            {'. '}Обработка идёт локально в Web Worker.
          </p>

          <div>
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={onCancel}
            >
              Отменить и вернуться
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
