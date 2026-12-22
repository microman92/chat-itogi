import {
  formatDateRu,
  formatDecimal,
  formatDurationRu,
  formatInt,
  pluralize,
} from './formatters';
import { sanitizeQuote } from './privacy';
import { buildWordBackground, computeLogOdds, groupWordForms } from './stemmer';
import type {
  DailyBucket,
  EmojiStat,
  NormalizedMessage,
  ParticipantFingerprint,
  ParticipantMetrics,
  PeriodComparison,
  PeriodMetricsSnapshot,
  QuizQuoteCandidate,
  ScaleMetric,
  TimelineMilestone,
  WordStat,
} from '../types/telegram';

const URL_STRIP_RE = /(?:https?:\/\/|www\.)\S+/gi;
const WORD_TOKEN_RE = /\p{L}{2,}/gu;
const LAUGH_TEXT_RE = /(?:аха+[хха]*|хах+[ах]*|хех+[ех]*|ахха+|лол|кек|lol|lmao|haha+)/iu;
const LAUGH_EMOJIS = new Set(['😂', '🤣', '😆', '😹']);

const MIN_REPLIES_FOR_PACE = 5;
const REPLY_WINDOW_SEC = 6 * 3600;
const MARATHON_GAP_SEC = 30 * 60;
const MIN_MARATHON_MESSAGES = 15;

export interface ParticipantExtraAccumulator {
  nightMessages: number;
  questions: number;
  laughs: number;
  hourly: number[];
  emojis: Map<string, number>;
}

function calcMedian(sortedValues: number[]): number | null {
  if (sortedValues.length === 0) return null;
  const mid = Math.floor(sortedValues.length / 2);
  if (sortedValues.length % 2 === 1) return sortedValues[mid] ?? null;
  return ((sortedValues[mid - 1] ?? 0) + (sortedValues[mid] ?? 0)) / 2;
}

function parseDateDayNum(dateKey: string): number {
  const parts = dateKey.split('-');
  if (parts.length !== 3) return 0;
  return Math.floor(
    Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])) / 86_400_000,
  );
}

export function isLaughMessage(text: string, emojis: string[] | null): boolean {
  if (LAUGH_TEXT_RE.test(text)) return true;
  if (emojis) {
    for (const emoji of emojis) {
      if (LAUGH_EMOJIS.has(emoji)) return true;
    }
  }
  return false;
}

export function buildScaleMetrics(
  totalWords: number,
  voiceTotalSec: number,
  videoNotes: number,
): ScaleMetric[] {
  if (totalWords < 50) return [];

  const pages = Math.max(1, Math.round(totalWords / 250));
  const novels = totalWords / 80_000;
  const readMinutes = Math.max(1, Math.round(totalWords / 200));
  const typeMinutes = Math.max(1, Math.round(totalWords / 35));

  const metrics: ScaleMetric[] = [
    {
      id: 'pages',
      label: 'Книжный объём',
      value: `${formatInt(pages)} ${pluralize(pages, 'страница', 'страницы', 'страниц')}`,
      formula: 'В среднем 250 слов на страницу.',
    },
    {
      id: 'novels',
      label: 'В крупных романах',
      value: novels >= 1 ? `${formatDecimal(novels)} тома` : `${Math.max(1, Math.round(novels * 100))}% тома`,
      formula: 'Один роман — 80 000 слов.',
    },
    {
      id: 'read_time',
      label: 'Время на чтение',
      value: formatDurationRu(readMinutes * 60),
      formula: 'При скорости чтения 200 слов в минуту.',
    },
    {
      id: 'type_time',
      label: 'Время на набор',
      value: formatDurationRu(typeMinutes * 60),
      formula: 'При скорости печати 35 слов в минуту.',
    },
  ];

  if (voiceTotalSec >= 60) {
    metrics.push({
      id: 'voice_time',
      label: 'Голосовые',
      value: formatDurationRu(voiceTotalSec),
      formula:
        videoNotes > 0
          ? `Общая длительность аудио. Ещё ${formatInt(videoNotes)} ${pluralize(videoNotes, 'кружок', 'кружка', 'кружков')}.`
          : 'Общая длительность голосовых сообщений.',
    });
  }

  return metrics;
}

function createPeriod(label: string) {
  let dateFrom = '';
  let dateTo = '';
  let count = 0;
  const days = new Set<string>();
  const wordCounts = new Map<string, number>();
  const repliesSec: number[] = [];
  let words = 0;
  let nightMessages = 0;
  let voiceCount = 0;
  let photoCount = 0;
  let prev: NormalizedMessage | null = null;

  function add(msg: NormalizedMessage, tokenCount: number) {
    if (!count) dateFrom = msg.dateKey;
    dateTo = msg.dateKey;
    count++;
    words += tokenCount;
    days.add(msg.dateKey);
    if (msg.hour >= 0 && msg.hour <= 5) nightMessages += 1;
    if (msg.isVoice) voiceCount += 1;
    if (msg.hasPhoto) photoCount += 1;

    if (prev && msg.senderId !== prev.senderId) {
      const delta = msg.timestampSec - prev.timestampSec;
      if (delta > 0 && delta <= REPLY_WINDOW_SEC) {
        repliesSec.push(delta);
      }
    }
    prev = msg;
    return wordCounts;
  }

  function snapshot(): PeriodMetricsSnapshot {
    repliesSec.sort((a, b) => a - b);
    const activeDays = days.size;
    return {
      label,
      dateFrom,
      dateTo,
      messages: count,
      words,
      activeDays,
      avgPerActiveDay: activeDays > 0 ? Math.round((count / activeDays) * 10) / 10 : 0,
      nightSharePercent: count > 0 ? Math.round((nightMessages / count) * 100) : 0,
      voiceCount,
      photoCount,
      medianReplySec:
        repliesSec.length >= MIN_REPLIES_FOR_PACE ? calcMedian(repliesSec) : null,
    };
  }

  return { add, snapshot, wordCounts };
}

function pctDelta(prevValue: number, nextValue: number): number | null {
  if (prevValue <= 0) return null;
  return Math.round(((nextValue - prevValue) / prevValue) * 100);
}

// Reuse the main analysis pass and its tokens instead of keeping two
// extra arrays of messages and running the tokenizer again.
export function createPeriodComparison(filtered: NormalizedMessage[], years: number[]) {
  const mode = years.length >= 2 ? 'years' : 'halves';
  const year1 = years[years.length - 2];
  const year2 = years[years.length - 1];
  const middle = (filtered[0]!.timestampSec + filtered[filtered.length - 1]!.timestampSec) / 2;
  const first = createPeriod(mode === 'years' ? String(year1) : 'Первая половина');
  const second = createPeriod(mode === 'years' ? String(year2) : 'Вторая половина');

  function add(msg: NormalizedMessage, tokenCount: number) {
    if (mode === 'halves') {
      return (msg.timestampSec <= middle ? first : second).add(msg, tokenCount);
    }
    if (msg.year === year1) return first.add(msg, tokenCount);
    if (msg.year === year2) return second.add(msg, tokenCount);
  }

  function finish(): PeriodComparison | null {
    const a = first.snapshot();
    const b = second.snapshot();
    if (a.messages < 8 || b.messages < 8) return null;

    const groupedFirst = groupWordForms(first.wordCounts);
    const groupedSecond = groupWordForms(second.wordCounts);
    const firstMap = new Map<string, number>(groupedFirst.map((w) => [w.word, w.count]));
    const secondMap = new Map<string, number>(groupedSecond.map((w) => [w.word, w.count]));

    const appearedWords: WordStat[] = groupedSecond
      .filter((w) => w.count >= 3 && (firstMap.get(w.word) ?? 0) === 0)
      .slice(0, 6);

    const fadedWords: WordStat[] = groupedFirst
      .filter((w) => w.count >= 3 && (secondMap.get(w.word) ?? 0) === 0)
      .slice(0, 6);

    const replyDeltaSec =
      a.medianReplySec !== null && b.medianReplySec !== null
        ? Math.round(b.medianReplySec - a.medianReplySec)
        : null;

    return {
      mode,
      first: a,
      second: b,
      messagesDeltaPercent: pctDelta(a.messages, b.messages),
      avgPerDayDeltaPercent: pctDelta(
        a.avgPerActiveDay,
        b.avgPerActiveDay,
      ),
      replyDeltaSec,
      appearedWords,
      fadedWords,
    };
  }

  return { add, finish };
}

export function buildTimelineMilestones(
  filtered: NormalizedMessage[],
  daily: DailyBucket[],
  longestDayStreak: number,
  longestPauseSec: number,
  longestPauseFrom: string,
  longestPauseTo: string,
  comebackAuthorName: string | null,
): TimelineMilestone[] {
  if (filtered.length === 0) return [];
  const milestones: TimelineMilestone[] = [];

  const firstMsg = filtered[0]!;
  milestones.push({
    id: 'start',
    kind: 'start',
    dateLabel: formatDateRu(firstMsg.dateKey),
    title: 'Точка отсчёта',
    detail: `Первое сообщение в выбранном срезе (всего ${formatInt(filtered.length)} за период).`,
  });

  // Самый длинный непрерывный диалог (пауза между репликами <= 30 мин)
  let bestStart = filtered[0]!;
  let bestEnd = filtered[0]!;
  let bestCount = 1;
  let curStart = filtered[0]!;
  let curCount = 1;
  const participantsInSession = new Set<string>([filtered[0]!.senderId]);
  let bestParticipantsCount = 1;

  for (let i = 1; i < filtered.length; i += 1) {
    const prev = filtered[i - 1]!;
    const cur = filtered[i]!;
    if (cur.timestampSec - prev.timestampSec <= MARATHON_GAP_SEC) {
      curCount += 1;
      participantsInSession.add(cur.senderId);
      if (curCount > bestCount && participantsInSession.size >= 2) {
        bestCount = curCount;
        bestStart = curStart;
        bestEnd = cur;
        bestParticipantsCount = participantsInSession.size;
      }
    } else {
      curStart = cur;
      curCount = 1;
      participantsInSession.clear();
      participantsInSession.add(cur.senderId);
    }
  }

  if (bestCount >= MIN_MARATHON_MESSAGES && bestParticipantsCount >= 2) {
    const sessionSec = Math.max(60, bestEnd.timestampSec - bestStart.timestampSec);
    milestones.push({
      id: 'marathon',
      kind: 'marathon',
      dateLabel: formatDateRu(bestStart.dateKey),
      title: 'Главный диалог без пауз',
      detail: `${formatInt(bestCount)} ${pluralize(bestCount, 'сообщение', 'сообщения', 'сообщений')} за ${formatDurationRu(sessionSec)} (интервал не длиннее 30 мин).`,
    });
  }

  // Самая длинная серия дней
  if (longestDayStreak >= 5 && daily.length >= longestDayStreak) {
    let bestStreakStart = daily[0]!.dateKey;
    let bestStreakEnd = daily[0]!.dateKey;
    let streakLen = 1;
    let curStartDate = daily[0]!.dateKey;
    for (let i = 1; i < daily.length; i += 1) {
      const prevNum = parseDateDayNum(daily[i - 1]!.dateKey);
      const curNum = parseDateDayNum(daily[i]!.dateKey);
      if (curNum - prevNum === 1) {
        streakLen += 1;
        if (streakLen === longestDayStreak) {
          bestStreakStart = curStartDate;
          bestStreakEnd = daily[i]!.dateKey;
          break;
        }
      } else {
        streakLen = 1;
        curStartDate = daily[i]!.dateKey;
      }
    }
    milestones.push({
      id: 'streak',
      kind: 'streak',
      dateLabel: `${formatDateRu(bestStreakStart)} — ${formatDateRu(bestStreakEnd)}`,
      title: 'Марафон активности',
      detail: `${formatInt(longestDayStreak)} ${pluralize(longestDayStreak, 'день', 'дня', 'дней')} переписки подряд без пропусков.`,
    });
  }

  // Самый активный день
  let busiest: DailyBucket | null = null;
  for (const d of daily) {
    if (!busiest || d.count > busiest.count) busiest = d;
  }
  if (busiest && busiest.count >= 5) {
    milestones.push({
      id: 'peak',
      kind: 'peak',
      dateLabel: formatDateRu(busiest.dateKey),
      title: 'Пиковый день',
      detail: `${formatInt(busiest.count)} ${pluralize(busiest.count, 'сообщение', 'сообщения', 'сообщений')} за одни сутки.`,
    });
  }

  // Самая длинная пауза
  if (longestPauseSec >= 24 * 3600 && longestPauseFrom && longestPauseTo) {
    milestones.push({
      id: 'pause',
      kind: 'pause',
      dateLabel: `${formatDateRu(longestPauseFrom)} → ${formatDateRu(longestPauseTo)}`,
      title: 'Рекордная тишина',
      detail: comebackAuthorName
        ? `Затишье на ${formatDurationRu(longestPauseSec)}, прервал(а) ${comebackAuthorName}.`
        : `Затишье на ${formatDurationRu(longestPauseSec)}.`,
    });
  }

  return milestones;
}

function roleBenchmarks(
  cohort: ParticipantMetrics[],
  extras: Map<string, ParticipantExtraAccumulator>,
) {
  let maxAvgWords = 0;
  let minReply = Infinity;
  let maxNightShare = 0;
  let maxQuestionShare = 0;
  let maxLaughRate = 0;

  for (const other of cohort) {
    if (other.avgWordsPerMessage > maxAvgWords) maxAvgWords = other.avgWordsPerMessage;
    if (other.medianReplySec !== null && other.medianReplySec < minReply) {
      minReply = other.medianReplySec;
    }
    const oe = extras.get(other.id);
    if (oe && other.messageCount > 0) {
      maxNightShare = Math.max(maxNightShare, oe.nightMessages / other.messageCount);
      maxQuestionShare = Math.max(maxQuestionShare, oe.questions / other.messageCount);
      maxLaughRate = Math.max(maxLaughRate, oe.laughs / other.messageCount);
    }
  }

  return { maxAvgWords, minReply, maxNightShare, maxQuestionShare, maxLaughRate, size: cohort.length };
}

function pickParticipantRole(
  p: ParticipantMetrics,
  extra: ParticipantExtraAccumulator,
  benchmarks: ReturnType<typeof roleBenchmarks>,
): string {
  const { maxAvgWords, minReply, maxNightShare, maxQuestionShare, maxLaughRate, size } = benchmarks;
  const nightShare = p.messageCount > 0 ? extra.nightMessages / p.messageCount : 0;
  const questionShare = p.messageCount > 0 ? extra.questions / p.messageCount : 0;
  const laughRate = p.messageCount > 0 ? extra.laughs / p.messageCount : 0;

  if (nightShare >= 0.18 && nightShare >= maxNightShare - 0.001) {
    return 'Ночная смена';
  }
  if (p.medianReplySec !== null && p.medianReplySec <= 180 && p.medianReplySec <= minReply + 1) {
    return 'Молниеносный ответ';
  }
  if (p.avgWordsPerMessage >= 10 && p.avgWordsPerMessage >= maxAvgWords - 0.1) {
    return 'Автор развёрнутых мыслей';
  }
  if (extra.laughs >= 6 && laughRate >= 0.08 && laughRate >= maxLaughRate - 0.001) {
    return 'Генератор смеха';
  }
  if (questionShare >= 0.18 && questionShare >= maxQuestionShare - 0.001) {
    return 'Двигатель вопросов';
  }
  if (size >= 2 && p.sharePercent >= 45) {
    return 'Локомотив чата';
  }
  return 'В общем ритме';
}

export function buildParticipantFingerprints(
  participants: ParticipantMetrics[],
  extras: Map<string, ParticipantExtraAccumulator>,
  byParticipantRaw: Map<string, Map<string, number>>,
): ParticipantFingerprint[] {
  const eligible = participants.filter((p) => p.messageCount >= 15);
  const benchmarks = roleBenchmarks(eligible, extras);
  const background = buildWordBackground(byParticipantRaw);
  return participants.map((p) => {
    const extra = extras.get(p.id) ?? {
      nightMessages: 0,
      questions: 0,
      laughs: 0,
      hourly: Array.from({ length: 24 }, () => 0),
      emojis: new Map<string, number>(),
    };

    let peakHour = 0;
    let peakCount = -1;
    for (let h = 0; h < 24; h += 1) {
      if ((extra.hourly[h] ?? 0) > peakCount) {
        peakCount = extra.hourly[h] ?? 0;
        peakHour = h;
      }
    }

    const topEmojis: EmojiStat[] = Array.from(extra.emojis.entries())
      .map(([emoji, count]) => ({ emoji, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 3);

    return {
      participantId: p.id,
      participantName: p.name,
      roleTitle: p.messageCount < 15 ? 'Мало данных для роли' : pickParticipantRole(p, extra, benchmarks),
      peakHour,
      avgWordsPerMessage: Math.round(p.avgWordsPerMessage * 10) / 10,
      medianReplySec: p.medianReplySec,
      questionSharePercent:
        p.messageCount > 0 ? Math.round((extra.questions / p.messageCount) * 100) : 0,
      laughCount: extra.laughs,
      topEmojis,
      characteristicWords: p.messageCount < 15 ? [] : computeLogOdds(byParticipantRaw, p.id, 5, background),
    };
  });
}

export function collectQuizQuotes(
  filtered: NormalizedMessage[],
  nameById: Map<string, string>,
  showQuotes: boolean,
): QuizQuoteCandidate[] {
  if (!showQuotes) return [];

  const pool: QuizQuoteCandidate[] = [];
  const seenNormalized = new Set<string>();

  for (const msg of filtered) {
    if (msg.isForwarded || !msg.text) continue;
    const textNoUrls = msg.text.replace(URL_STRIP_RE, ' ').trim();
    const tokens = textNoUrls.match(WORD_TOKEN_RE);
    if (!tokens || tokens.length < 4 || tokens.length > 24) continue;

    const safe = sanitizeQuote(textNoUrls, 130);
    if (!safe || safe.includes('[скрыто]')) continue;
    const safeWords = safe.match(WORD_TOKEN_RE);
    if (!safeWords || safeWords.length < 4) continue;

    const normKey = safe.toLowerCase();
    if (seenNormalized.has(normKey)) continue;
    seenNormalized.add(normKey);

    pool.push({
      senderId: msg.senderId,
      senderName: nameById.get(msg.senderId) ?? msg.senderName,
      text: safe,
      dateKey: msg.dateKey,
    });
  }

  if (pool.length <= 40) return pool;
  const step = pool.length / 40;
  const sampled: QuizQuoteCandidate[] = [];
  for (let i = 0; i < 40; i += 1) {
    const item = pool[Math.floor(i * step)];
    if (item) sampled.push(item);
  }
  return sampled;
}
