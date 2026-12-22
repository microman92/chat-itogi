const MONTHS_GENITIVE = [
  'января',
  'февраля',
  'марта',
  'апреля',
  'мая',
  'июня',
  'июля',
  'августа',
  'сентября',
  'октября',
  'ноября',
  'декабря',
];

const MONTHS_SHORT = [
  'Янв',
  'Фев',
  'Мар',
  'Апр',
  'Май',
  'Июн',
  'Июл',
  'Авг',
  'Сен',
  'Окт',
  'Ноя',
  'Дек',
];

export const WEEKDAY_SHORT_LABELS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

export function pluralize(
  count: number,
  one: string,
  few: string,
  many: string,
): string {
  const abs = Math.abs(Math.trunc(count));
  const mod100 = abs % 100;
  const mod10 = abs % 10;

  if (mod100 >= 11 && mod100 <= 19) {
    return many;
  }
  if (mod10 === 1) {
    return one;
  }
  if (mod10 >= 2 && mod10 <= 4) {
    return few;
  }
  return many;
}

export function formatInt(value: number): string {
  return new Intl.NumberFormat('ru-RU').format(Math.round(value));
}

export function formatDecimal(value: number, digits = 1): string {
  return new Intl.NumberFormat('ru-RU', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
}

export function formatDateRu(dateKey: string): string {
  const parts = dateKey.split('-');
  if (parts.length !== 3) {
    return dateKey;
  }
  const year = Number(parts[0]);
  const monthIdx = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  const monthName = MONTHS_GENITIVE[monthIdx];
  if (!monthName || Number.isNaN(day) || Number.isNaN(year)) {
    return dateKey;
  }
  return `${day} ${monthName} ${year}`;
}

export function formatMonthShort(monthKey: string): string {
  const parts = monthKey.split('-');
  if (parts.length !== 2) {
    return monthKey;
  }
  const yearShort = (parts[0] ?? '').slice(-2);
  const monthIdx = Number(parts[1]) - 1;
  const monthName = MONTHS_SHORT[monthIdx];
  if (!monthName) {
    return monthKey;
  }
  return `${monthName} ’${yearShort}`;
}

export function formatHourLabel(hour: number): string {
  return `${String(hour).padStart(2, '0')}:00`;
}

export function formatDurationRu(totalSeconds: number): string {
  const sec = Math.max(0, Math.round(totalSeconds));
  if (sec < 60) {
    return `${sec} сек.`;
  }

  const totalMinutes = Math.floor(sec / 60);
  const remSec = sec % 60;
  if (totalMinutes < 60) {
    return remSec > 0 && totalMinutes < 5
      ? `${totalMinutes} мин. ${remSec} сек.`
      : `${totalMinutes} мин.`;
  }

  const totalHours = Math.floor(totalMinutes / 60);
  const remMin = totalMinutes % 60;
  if (totalHours < 24) {
    return remMin > 0 ? `${totalHours} ч. ${remMin} мин.` : `${totalHours} ч.`;
  }

  const days = Math.floor(totalHours / 24);
  const remHours = totalHours % 24;
  return remHours > 0 ? `${days} дн. ${remHours} ч.` : `${days} дн.`;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} Б`;
  }
  if (bytes < 1024 * 1024) {
    return `${formatDecimal(bytes / 1024, 1)} КБ`;
  }
  return `${formatDecimal(bytes / (1024 * 1024), 1)} МБ`;
}

export function formatChatTypeRu(rawType: string): string {
  switch (rawType) {
    case 'personal_chat':
      return 'Личный чат';
    case 'private_group':
      return 'Группа';
    case 'private_supergroup':
    case 'public_supergroup':
      return 'Супергруппа';
    case 'saved_messages':
      return 'Избранное';
    case 'public_channel':
    case 'private_channel':
      return 'Канал';
    case 'bot_chat':
      return 'Чат с ботом';
    default:
      return 'Чат';
  }
}
