import { analyzeChat } from '../core/analytics';
import {
  AppError,
  LARGE_FILE_WARN_BYTES,
  MAX_FILE_SIZE_BYTES,
} from '../core/privacy';
import { parseTelegramExport, toChatDescriptor } from '../core/telegramParser';
import { parseExportStream } from '../core/streamExport';
import { openZipJson } from '../core/zipReader';
import type {
  AnalysisFilters,
  AppErrorCode,
  NormalizedChat,
  WorkerRequest,
  WorkerResponse,
} from '../types/telegram';

let cachedChats: NormalizedChat[] = [];

function post(message: WorkerResponse): void {
  self.postMessage(message);
}

function sendProgress(requestId: number, percent: number, stage: string, detail?: string): void {
  post({
    type: 'progress',
    requestId,
    percent: Math.max(0, Math.min(100, Math.round(percent))),
    stage,
    detail,
  });
}

function isZipSignature(bytes: Uint8Array, fileName: string): boolean {
  if (fileName.toLowerCase().endsWith('.zip')) {
    return true;
  }
  return (
    bytes.byteLength >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04
  );
}

function phaseProgress(requestId: number, start: number, end: number, stage: string) {
  const started = performance.now();
  let lastUpdate = started;
  const format = new Intl.NumberFormat('ru-RU');
  sendProgress(requestId, start, stage);
  return (ratio: number, count: number) => {
    const now = performance.now();
    if (now - lastUpdate < 200 && ratio < 1) return;
    lastUpdate = now;
    let detail = 'Обработано сообщений: ' + format.format(count);
    if (now - started >= 500 && ratio > 0 && ratio < 1) {
      const seconds = Math.ceil((now - started) * (1 - ratio) / ratio / 1000);
      const eta = seconds < 60 ? seconds + ' с' : Math.ceil(seconds / 60) + ' мин';
      detail += ' · До конца этапа около ' + eta;
    }
    sendProgress(requestId, start + ratio * (end - start), stage, detail);
  };
}

async function loadChats(file: File, requestId: number) {
  const signature = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  const zipped = isZipSignature(signature, file.name);
  try {
    if (zipped) sendProgress(requestId, 2, 'Открываем ZIP-архив…');
    const { stream, size } = zipped
      ? await openZipJson(file)
      : { stream: file.stream(), size: file.size };
    const update = phaseProgress(requestId, 3, 50, 'Читаем сообщения');
    const chats = await parseExportStream(stream, (bytes, count) => update(bytes / size, count));
    return { chats, size };
  } catch (error) {
    if (zipped && !(error instanceof AppError)) throw new AppError('INVALID_ZIP');
    throw error;
  }
}

function finalizeExport(
  requestId: number,
  chats: NormalizedChat[],
  sourceLabel: string,
  largeFileWarning: boolean,
  initialChatName?: string,
  initialStyle?: AnalysisFilters['nominationStyle'],
): void {
  cachedChats = chats;

  const primaryChat =
    (initialChatName
      ? cachedChats.find((c) => c.name === initialChatName)
      : undefined) ?? cachedChats[0]!;
  const defaultFilters: AnalysisFilters = {
    chatKey: primaryChat.key,
    dateFrom: primaryChat.minDateKey,
    dateTo: primaryChat.maxDateKey,
    selectedParticipantIds: primaryChat.participants.map((p) => p.id),
    showQuotes: false,
    anonymizeNames: false,
    nominationStyle: initialStyle ?? 'family',
  };

  const update = phaseProgress(requestId, 50, 90, 'Считаем статистику');
  const report = analyzeChat(primaryChat, defaultFilters, (processed, total) => {
    if (processed === total) {
      sendProgress(requestId, 90, 'Сравниваем периоды и составляем портреты',
        'Сообщений в чате: ' + total.toLocaleString('ru-RU'));
    } else {
      update(processed / total, processed);
    }
  });
  const descriptors = cachedChats.map(toChatDescriptor);

  sendProgress(requestId, 100, 'Готово');
  post({
    type: 'loaded',
    requestId,
    chats: descriptors,
    defaultFilters,
    report,
    sourceLabel,
    largeFileWarning,
  });
}

function toErrorCode(err: unknown): AppErrorCode {
  if (err instanceof AppError) {
    return err.code;
  }
  return 'WORKER_ERROR';
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const payload = event.data;

  if (payload.type === 'reset') {
    cachedChats = [];
    return;
  }

  if (payload.type === 'analyze') {
    const targetChat =
      cachedChats.find((c) => c.key === payload.filters.chatKey) ??
      cachedChats[0];
    if (!targetChat) {
      post({
        type: 'error',
        requestId: payload.requestId,
        code: 'NO_MESSAGES',
      });
      return;
    }

    try {
      const report = analyzeChat(targetChat, payload.filters);
      post({
        type: 'report',
        requestId: payload.requestId,
        report,
      });
    } catch (err) {
      post({
        type: 'error',
        requestId: payload.requestId,
        code: toErrorCode(err),
      });
    }
    return;
  }

  if (payload.type === 'loadExport') {
    try {
      sendProgress(payload.requestId, 45, 'Подготавливаем демо-чат…');
      finalizeExport(
        payload.requestId,
        parseTelegramExport(payload.rawExport),
        payload.sourceLabel,
        false,
        payload.initialChatName,
        payload.initialStyle,
      );
    } catch (err) {
      post({
        type: 'error',
        requestId: payload.requestId,
        code: toErrorCode(err),
      });
    }
    return;
  }

  if (payload.type === 'loadFile') {
    const { file, requestId } = payload;
    try {
      if (file.size === 0) {
        throw new AppError('EMPTY_FILE');
      }
      if (file.size > MAX_FILE_SIZE_BYTES) {
        throw new AppError('FILE_TOO_LARGE');
      }

      cachedChats = [];
      const { chats, size } = await loadChats(file, requestId);
      finalizeExport(requestId, chats, file.name, size >= LARGE_FILE_WARN_BYTES);
    } catch (err) {
      cachedChats = [];
      post({
        type: 'error',
        requestId,
        code: toErrorCode(err),
      });
    }
  }
};
