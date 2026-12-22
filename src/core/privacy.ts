import type { AppErrorCode } from '../types/telegram';

export const MAX_FILE_SIZE_BYTES = 2 * 1024 ** 3; // 2 ГБ
export const LARGE_FILE_WARN_BYTES = 80 * 1024 * 1024; // 80 МБ

export class AppError extends Error {
  public readonly code: AppErrorCode;

  constructor(code: AppErrorCode) {
    super(code);
    this.name = 'AppError';
    this.code = code;
  }
}

export const ERROR_MESSAGES: Record<
  AppErrorCode,
  { title: string; hint: string }
> = {
  FILE_TOO_LARGE: {
    title: 'Файл слишком большой',
    hint: 'Максимальный размер файла и JSON внутри ZIP — 2 ГБ. Экспортируйте чат без медиа или сократите период.',
  },
  EMPTY_FILE: {
    title: 'Выбран пустой файл',
    hint: 'В файле нет данных. Проверьте, что вы выбрали именно файл result.json или ZIP-архив из папки экспорта Telegram Desktop.',
  },
  INVALID_JSON: {
    title: 'Не удалось прочитать JSON',
    hint: 'Файл повреждён или не является корректным JSON. Убедитесь, что в настройках экспорта Telegram Desktop выбран формат «Машиночитаемый JSON», а не HTML.',
  },
  INVALID_ZIP: {
    title: 'Не удалось открыть ZIP-архив',
    hint: 'Внутри архива не найден корректный result.json или архив повреждён. Попробуйте распаковать его вручную и выбрать файл result.json напрямую.',
  },
  UNSUPPORTED_FORMAT: {
    title: 'Неподходящая структура файла',
    hint: 'Файл не похож на экспорт переписки Telegram Desktop (не найден список сообщений или чатов).',
  },
  NO_MESSAGES: {
    title: 'В экспорте нет текстовых или медиа-сообщений',
    hint: 'Найдены только служебные события (например, смена названия чата) либо чат полностью пуст.',
  },
  WORKER_ERROR: {
    title: 'Не получилось обработать файл в браузере',
    hint: 'Попробуйте закрыть лишние вкладки или выбрать отдельный чат поменьше.',
  },
};

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const URL_RE = /(?:https?:\/\/|www\.)\S+/gi;
const CARD_OR_LONG_NUM_RE = /(?<!\d)(?:\d[\s-]?){13,19}(?!\d)/g;
const PHONE_RE = /(?<!\d)(?:\+?\d[\d\s().-]{7,}\d)(?!\d)/g;
const MENTION_RE = /@[A-Za-z0-9_]{3,}/g;
const TOKEN_RE = /\b[A-Za-z0-9_-]{24,}\b/g;

/**
 * Скрывает чувствительные фрагменты (почту, телефоны, длинные номера, ссылки,
 * @username и токены) перед показом цитаты в интерфейсе или экспорте.
 */
export function sanitizeQuote(rawText: string, maxLength = 150): string {
  const normalized = rawText.replace(/\s+/g, ' ').trim();
  if (!normalized) {
    return '';
  }

  const masked = normalized
    .replace(EMAIL_RE, '[email скрыт]')
    .replace(URL_RE, '[ссылка]')
    .replace(CARD_OR_LONG_NUM_RE, '[номер скрыт]')
    .replace(PHONE_RE, '[телефон скрыт]')
    .replace(MENTION_RE, '@участник')
    .replace(TOKEN_RE, '[токен скрыт]')
    .replace(/\s+/g, ' ')
    .trim();

  if (masked.length <= maxLength) {
    return masked;
  }

  const sliced = masked.slice(0, maxLength - 1).trimEnd();
  return `${sliced}…`;
}
