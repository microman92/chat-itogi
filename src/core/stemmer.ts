/**
 * Локальный стеммер Snowball (алгоритм М. Портера для русского языка)
 * и вычисление характерных слов участников методом Log-Odds Ratio с сглаживанием Дирихле.
 * Не использует внешние словари и не сохраняет исходные сообщения.
 */

import type { CharacteristicWord, WordStat } from '../types/telegram';

const RU_VOWELS = 'аеиоуыэюя';
const PG1 = ['вшись', 'вши', 'в'];
const PG2 = ['ившись', 'ывшись', 'ивши', 'ывши', 'ив', 'ыв'];
const ADJ = [
  'ими',
  'ыми',
  'его',
  'ого',
  'ему',
  'ому',
  'ее',
  'ие',
  'ые',
  'ое',
  'ей',
  'ий',
  'ый',
  'ой',
  'ем',
  'им',
  'ым',
  'ом',
  'их',
  'ых',
  'ую',
  'юю',
  'ая',
  'яя',
  'ою',
  'ею',
];
const PART1 = ['ем', 'нн', 'вш', 'ющ', 'щ'];
const PART2 = ['ивш', 'ывш', 'ующ'];
const REFL = ['ся', 'сь'];
const VERB1 = [
  'ла',
  'на',
  'ете',
  'йте',
  'ли',
  'й',
  'л',
  'ем',
  'н',
  'ло',
  'но',
  'ет',
  'ют',
  'ны',
  'ть',
  'ешь',
  'нно',
];
const VERB2 = [
  'ила',
  'ыла',
  'ена',
  'ейте',
  'уйте',
  'ите',
  'или',
  'ыли',
  'ей',
  'уй',
  'ил',
  'ыл',
  'им',
  'ым',
  'ен',
  'ило',
  'ыло',
  'ено',
  'ят',
  'ует',
  'уют',
  'ит',
  'ыт',
  'ены',
  'ить',
  'ыть',
  'ишь',
  'ую',
  'ю',
];
const NOUN = [
  'иями',
  'ями',
  'ами',
  'ией',
  'иям',
  'ием',
  'иях',
  'ев',
  'ов',
  'ие',
  'ье',
  'еи',
  'ии',
  'ей',
  'ой',
  'ий',
  'ям',
  'ем',
  'ам',
  'ом',
  'ах',
  'ях',
  'ию',
  'ью',
  'ия',
  'ья',
  'а',
  'е',
  'и',
  'й',
  'о',
  'у',
  'ы',
  'ь',
  'ю',
  'я',
];

const STEM_CACHE = new Map<string, string>();

function among(str: string, group1: string[], group2: string[]): string | null {
  let best: string | null = null;
  let isGroup1 = false;
  for (const suffix of group1) {
    if (str.endsWith(suffix) && (!best || suffix.length > best.length)) {
      best = suffix;
      isGroup1 = true;
    }
  }
  for (const suffix of group2) {
    if (str.endsWith(suffix) && (!best || suffix.length > best.length)) {
      best = suffix;
      isGroup1 = false;
    }
  }
  if (!best) return null;
  if (isGroup1) {
    const prevChar = str[str.length - best.length - 1];
    if (prevChar !== 'а' && prevChar !== 'я') return null;
  }
  return str.slice(0, str.length - best.length);
}

/**
 * Сжимает растянутые одинаковые буквы (3+ подряд -> 2, например «огооо» -> «огоо»).
 * Для «хахаха» и обычной речи сохраняет читаемую форму и не ломает короткие слова.
 */
export function squeezeRepeatedLetters(word: string): string {
  return word.toLowerCase().replace(/(.)\1{2,}/g, '$1$1');
}

/**
 * Стеммер Snowball для русского слова (в нижнем регистре).
 * Для латиницы и коротких слов (< 3 символов) возвращает слово с заменой ё->е.
 */
export function stemRu(word: string): string {
  const normalized = squeezeRepeatedLetters(word).replace(/ё/g, 'е');
  if (!/^[а-я-]+$/.test(normalized) || normalized.length < 3) {
    return normalized;
  }
  const cached = STEM_CACHE.get(normalized);
  if (cached) return cached;

  let rvIndex = normalized.length;
  for (let i = 0; i < normalized.length; i += 1) {
    if (RU_VOWELS.includes(normalized.charAt(i))) {
      rvIndex = i + 1;
      break;
    }
  }

  let r1 = normalized.length;
  let r2 = normalized.length;
  for (let i = 1; i < normalized.length; i += 1) {
    if (
      !RU_VOWELS.includes(normalized.charAt(i)) &&
      RU_VOWELS.includes(normalized.charAt(i - 1))
    ) {
      r1 = i + 1;
      break;
    }
  }
  for (let i = r1 + 1; i < normalized.length; i += 1) {
    if (
      !RU_VOWELS.includes(normalized.charAt(i)) &&
      RU_VOWELS.includes(normalized.charAt(i - 1))
    ) {
      r2 = i + 1;
      break;
    }
  }

  const prefix = normalized.slice(0, rvIndex);
  let rv = normalized.slice(rvIndex);

  // Шаг 1: деепричастия, возвратные суффиксы, прилагательные/причастия, глаголы, существительные
  let next = among(rv, PG1, PG2);
  if (next !== null) {
    rv = next;
  } else {
    next = among(rv, [], REFL);
    if (next !== null) rv = next;

    next = among(rv, [], ADJ);
    if (next !== null) {
      rv = next;
      const part = among(rv, PART1, PART2);
      if (part !== null) rv = part;
    } else {
      next = among(rv, VERB1, VERB2);
      if (next !== null) {
        rv = next;
      } else {
        next = among(rv, [], NOUN);
        if (next !== null) rv = next;
      }
    }
  }

  // Шаг 2: конечная «и»
  if (rv.endsWith('и')) {
    rv = rv.slice(0, -1);
  }

  // Шаг 3: словообразовательные -ость/-ост в R2
  let full = prefix + rv;
  for (const deriv of ['ость', 'ост']) {
    if (full.endsWith(deriv) && full.length - deriv.length >= r2) {
      full = full.slice(0, -deriv.length);
      break;
    }
  }
  rv = full.slice(prefix.length);

  // Шаг 4: суперлатив -ейш/-ейше и двойная «н» / мягкий знак
  if (rv.endsWith('нн')) {
    rv = rv.slice(0, -1);
  } else {
    const sup = among(rv, [], ['ейше', 'ейш']);
    if (sup !== null) {
      rv = sup;
      if (rv.endsWith('нн')) rv = rv.slice(0, -1);
    } else if (rv.endsWith('ь')) {
      rv = rv.slice(0, -1);
    }
  }

  const stemmed = prefix + rv;
  if (STEM_CACHE.size < 100000) {
    STEM_CACHE.set(normalized, stemmed);
  }
  return stemmed;
}

export interface GroupedWordForm {
  stem: string;
  word: string;
  count: number;
}

/**
 * Группирует частотный словарь словоформ по русской основе Snowball.
 * Представителем группы выбирается самая частая конкретная форма слова.
 */
export function groupWordForms(rawCounts: Map<string, number>): WordStat[] {
  const buckets = new Map<
    string,
    {
      total: number;
      bestWord: string;
      bestWordCount: number;
    }
  >();

  for (const [rawWord, count] of rawCounts.entries()) {
    if (count <= 0) continue;
    const stemKey = stemRu(rawWord);
    const existing = buckets.get(stemKey);
    if (!existing) {
      buckets.set(stemKey, {
        total: count,
        bestWord: rawWord,
        bestWordCount: count,
      });
      continue;
    }
    existing.total += count;
    if (
      count > existing.bestWordCount ||
      (count === existing.bestWordCount && rawWord.length < existing.bestWord.length)
    ) {
      existing.bestWord = rawWord;
      existing.bestWordCount = count;
    }
  }

  return Array.from(buckets.values())
    .map((item) => ({ word: item.bestWord, count: item.total }))
    .sort((a, b) => b.count - a.count || a.word.localeCompare(b.word, 'ru'));
}

// Общий словарь рассчитывается один раз, даже если в чате сотни портретов.
export function buildWordBackground(byParticipantRaw: Map<string, Map<string, number>>) {
  const stems = new Map<string, number>();
  let total = 0;
  for (const words of byParticipantRaw.values()) {
    for (const [word, count] of words) {
      const stem = stemRu(word);
      total += count;
      stems.set(stem, (stems.get(stem) ?? 0) + count);
    }
  }
  return { stems, total };
}

/**
 * Выделяет характерные слова конкретного участника на фоне остальных участников чата
 * по Log-Odds Ratio со сглаживанием Дирихле (Monroe et al.).
 */
export function computeLogOdds(
  byParticipantRaw: Map<string, Map<string, number>>,
  targetId: string,
  limit = 5,
  background = buildWordBackground(byParticipantRaw),
): CharacteristicWord[] {
  if (byParticipantRaw.size < 2) return [];
  const targetRaw = byParticipantRaw.get(targetId);
  if (!targetRaw || targetRaw.size === 0) return [];

  const targetStems = new Map<string, number>();
  const formWinner = new Map<string, { word: string; count: number }>();
  let nTarget = 0;
  for (const [rawWord, count] of targetRaw) {
    const stem = stemRu(rawWord);
    nTarget += count;
    targetStems.set(stem, (targetStems.get(stem) ?? 0) + count);
    const currentBest = formWinner.get(stem);
    if (!currentBest || count > currentBest.count) {
      formWinner.set(stem, { word: rawWord, count });
    }
  }

  const nOther = background.total - nTarget;
  if (nTarget < 20 || nOther < 20) return [];

  const totalPool = nTarget + nOther;
  // Адаптивный вес априорного распределения: 500 для крупных архивов и пропорционально меньше для коротких срезов
  const alphaZero = Math.min(500, Math.max(25, Math.round(totalPool * 0.5)));
  const results: CharacteristicWord[] = [];

  for (const [stem, targetCount] of targetStems.entries()) {
    if (targetCount < 3) continue;
    const backgroundCount = background.stems.get(stem) ?? targetCount;
    const otherCount = backgroundCount - targetCount;
    const alpha = Math.max(0.5, (alphaZero * backgroundCount) / totalPool);

    const pTarget = (targetCount + alpha) / (nTarget + alphaZero - targetCount - alpha);
    const pOther = (otherCount + alpha) / (nOther + alphaZero - otherCount - alpha);
    const delta = Math.log(pTarget) - Math.log(pOther);
    const variance = 1 / (targetCount + alpha) + 1 / (otherCount + alpha);
    const zScore = delta / Math.sqrt(variance);

    if (zScore >= 1.96) {
      results.push({
        word: formWinner.get(stem)?.word ?? stem,
        count: targetCount,
        zScore: Math.round(zScore * 100) / 100,
      });
    }
  }

  return results.sort((a, b) => b.zScore - a.zScore || b.count - a.count).slice(0, limit);
}
