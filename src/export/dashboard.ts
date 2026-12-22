import type { AnalysisReport, CardFormatKey } from '../types/telegram';
import type { CardTheme } from './cardRenderer';
import { downloadBlob, sanitizeFilenamePart } from './download';
import { escapeHtml } from './exporters';

export interface OfflineSnapshot {
  report: AnalysisReport;
  theme: CardTheme;
  format: CardFormatKey;
}

// В отчёте могут быть Telegram ID или ключи, составленные из настоящих имён.
// Для связей между таблицами, CSV, портретами и викториной достаточно локальных ключей.
function portableReport(report: AnalysisReport): AnalysisReport {
  const ids = new Map(report.participants.map((p, index) => [p.id, 'p' + index]));
  const localId = (id: string) => {
    const key = ids.get(id);
    if (key === undefined) throw new Error('Неизвестный участник отчёта');
    return key;
  };
  function remapCounts<T extends { byParticipant: Record<string, number> }>(row: T) {
    const counts = Object.entries(row.byParticipant).map(([id, count]) => [localId(id), count]);
    return { ...row, byParticipant: Object.fromEntries(counts) };
  }
  const remapCountItem = <T extends { participantId: string }>(item: T): T => ({
    ...item,
    participantId: localId(item.participantId),
  });
  const coupleStats = report.coupleStats
    ? {
        ...report.coupleStats,
        loveConfessions: {
          ...report.coupleStats.loveConfessions,
          byParticipant: report.coupleStats.loveConfessions.byParticipant.map(remapCountItem),
          firstConfession: report.coupleStats.loveConfessions.firstConfession
            ? {
                ...report.coupleStats.loveConfessions.firstConfession,
                participantId: localId(report.coupleStats.loveConfessions.firstConfession.participantId),
              }
            : null,
        },
        cuteWords: {
          ...report.coupleStats.cuteWords,
          byParticipant: report.coupleStats.cuteWords.byParticipant.map(remapCountItem),
        },
        hearts: {
          ...report.coupleStats.hearts,
          byParticipant: report.coupleStats.hearts.byParticipant.map(remapCountItem),
        },
        rituals: report.coupleStats.rituals.map((r) => ({
          ...r,
          byParticipant: r.byParticipant.map(remapCountItem),
        })),
        initiative: {
          ...report.coupleStats.initiative,
          dayFirst: report.coupleStats.initiative.dayFirst.map(remapCountItem),
          conversationStarter: report.coupleStats.initiative.conversationStarter.map(remapCountItem),
        },
        tenderness: report.coupleStats.tenderness.map((t) => ({
          ...t,
          participantId: localId(t.participantId),
        })),
        sharedLanguage: report.coupleStats.sharedLanguage.map((w) => ({
          ...w,
          counts: w.counts.map(remapCountItem),
        })),
      }
    : undefined;
  return {
    ...report,
    chatKey: 'offline',
    participants: report.participants.map((p) => ({ ...p, id: localId(p.id) })),
    fingerprints: report.fingerprints.map((fp) => ({ ...fp, participantId: localId(fp.participantId) })),
    quizQuotes: report.quizQuotes.map((q) => ({ ...q, senderId: localId(q.senderId) })),
    daily: report.daily.map(remapCounts),
    monthly: report.monthly.map(remapCounts),
    ...(coupleStats ? { coupleStats } : {}),
  };
}

export async function buildDashboardHtml(
  report: AnalysisReport,
  theme: CardTheme,
  format: CardFormatKey = '9:16',
): Promise<string> {
  const [{ default: script }, { default: styles }] = await Promise.all([
    import('virtual:offline-report'),
    import('virtual:offline-styles'),
  ]);
  const snapshot: OfflineSnapshot = { report: portableReport(report), theme, format };
  // Даже имя чата с закрывающим тегом script должно остаться текстом.
  const data = JSON.stringify(snapshot).replace(/</g, '\\u003c');
  const csp = [
    "default-src 'none'",
    "script-src 'sha256-" + script.hash + "'",
    "style-src 'sha256-" + styles.hash + "'",
    'font-src data:',
    'img-src data: blob:',
    "connect-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');
  return `<!doctype html>
<html lang="ru" data-theme="${theme}" data-style="${report.nominationStyle}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="referrer" content="no-referrer">
<title>${escapeHtml(report.chatName)} — Чат-Итоги</title>
<style>${styles.content}</style>
</head>
<body>
<div id="root">Откройте этот файл в браузере с включённым JavaScript, чтобы посмотреть итоги.</div>
<script id="report-data" type="application/json">${data}</script>
<script>${script.content}</script>
</body>
</html>`;
}

export async function exportDashboardHtml(
  report: AnalysisReport,
  theme: CardTheme,
  format: CardFormatKey,
): Promise<void> {
  const html = await buildDashboardHtml(report, theme, format);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  downloadBlob(blob, sanitizeFilenamePart(report.chatName) + '-itogi.html');
}
