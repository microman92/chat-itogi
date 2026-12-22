import { createRoot } from 'react-dom/client';
import { Viewer } from './Viewer';
import type { OfflineSnapshot } from './export/dashboard';

const data = document.getElementById('report-data')!;
const snapshot: OfflineSnapshot = JSON.parse(data.textContent!);
data.remove();

createRoot(document.getElementById('root')!).render(
  <Viewer
    report={snapshot.report}
    initialTheme={snapshot.theme}
    initialFormat={snapshot.format}
  />,
);
