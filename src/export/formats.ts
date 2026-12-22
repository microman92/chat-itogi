import type { CardFormatKey } from '../types/telegram';

export interface CardSizeOption {
  width: number;
  height: number;
  label: string;
}

export interface CardFormatSpec {
  key: CardFormatKey;
  name: string;
  baseWidth: number;
  baseHeight: number;
  sizes: CardSizeOption[];
}

export const CARD_FORMATS: Record<CardFormatKey, CardFormatSpec> = {
  '9:16': {
    key: '9:16',
    name: 'Stories 9:16',
    baseWidth: 1080,
    baseHeight: 1920,
    sizes: [
      { width: 1080, height: 1920, label: '1080×1920' },
      {
        width: 2160,
        height: 3840,
        label: '2160×3840 (чётче, файлы больше)',
      },
    ],
  },
  '4:5': {
    key: '4:5',
    name: 'Пост 4:5',
    baseWidth: 1080,
    baseHeight: 1350,
    sizes: [
      { width: 1080, height: 1350, label: '1080×1350' },
      {
        width: 2160,
        height: 2700,
        label: '2160×2700 (чётче, файлы больше)',
      },
    ],
  },
  '1:1': {
    key: '1:1',
    name: 'Квадрат 1:1',
    baseWidth: 1080,
    baseHeight: 1080,
    sizes: [
      { width: 1080, height: 1080, label: '1080×1080' },
      {
        width: 2160,
        height: 2160,
        label: '2160×2160 (чётче, файлы больше)',
      },
    ],
  },
  '16:9': {
    key: '16:9',
    name: 'Экран 16:9',
    baseWidth: 1920,
    baseHeight: 1080,
    sizes: [
      { width: 1920, height: 1080, label: '1920×1080' },
      {
        width: 3840,
        height: 2160,
        label: '3840×2160 (чётче, файлы больше)',
      },
    ],
  },
};

export const CARD_FORMAT_LIST: CardFormatSpec[] = [
  CARD_FORMATS['9:16'],
  CARD_FORMATS['4:5'],
  CARD_FORMATS['1:1'],
  CARD_FORMATS['16:9'],
];

/**
 * Возвращает итоговый размер PNG. В безопасном режиме ограничивает длинную сторону до 960 px
 * для стабильной работы на старых телефонах и Safari.
 */
export function resolveExportSize(
  formatKey: CardFormatKey,
  sizeIndex: number,
  safeMode: boolean,
): { width: number; height: number } {
  const spec = CARD_FORMATS[formatKey];
  const chosen = spec.sizes[sizeIndex] ?? spec.sizes[0]!;
  if (!safeMode) {
    return { width: chosen.width, height: chosen.height };
  }

  const maxSide = 960;
  const scale = maxSide / Math.max(spec.baseWidth, spec.baseHeight);
  return {
    width: Math.round(spec.baseWidth * scale),
    height: Math.round(spec.baseHeight * scale),
  };
}
