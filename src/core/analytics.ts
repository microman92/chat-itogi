import { buildCoupleStats } from './coupleAnalytics';
import {
  buildParticipantFingerprints,
  createPeriodComparison,
  buildScaleMetrics,
  buildTimelineMilestones,
  collectQuizQuotes,
  isLaughMessage,
  type ParticipantExtraAccumulator,
} from './insights';
import {
  formatChatTypeRu,
  formatMonthShort,
  WEEKDAY_SHORT_LABELS,
} from './formatters';
import {
  buildAllNominations,
  type ParticipantNominationStats,
} from './nominations';
import { groupWordForms, squeezeRepeatedLetters } from './stemmer';
import {
  FILLER_WORDS,
  isProfanityToken,
  POLITE_WORDS,
  STOP_WORDS,
} from './stopwords';
import type {
  AnalysisFilters,
  AnalysisReport,
  DailyBucket,
  EmojiStat,
  HourlyBucket,
  MonthlyBucket,
  NominationStyle,
  NormalizedChat,
  NormalizedMessage,
  ParticipantMetrics,
  WeekdayBucket,
  WordStat,
} from '../types/telegram';

const URL_STRIP_RE = /(?:https?:\/\/|www\.)\S+/gi;
const WORD_TOKEN_RE = /\p{L}{2,}/gu;
const EMOJI_RE =
  /\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*/gu;

const REPLY_WINDOW_SEC = 6 * 3600;
const BURST_GAP_SEC = 10 * 60;
const SESSION_GAP_SEC = 30 * 60;
const SILENCE_ENDER_SEC = 3 * 3600;
const LATE_REPLY_SEC = 24 * 3600;
const MIN_PAUSE_DISPLAY_SEC = 3600;

const MIN_REPLIES_FOR_PACE = 5;

function parseDateKeyToDayNumber(dateKey: string): number {
  const parts = dateKey.split('-');
  if (parts.length !== 3) {
    return 0;
  }
  const ms = Date.UTC(
    Number(parts[0]),
    Number(parts[1]) - 1,
    Number(parts[2]),
  );
  return Math.floor(ms / 86_400_000);
}

function calcMedian(sortedValues: number[]): number | null {
  if (sortedValues.length === 0) {
    return null;
  }
  const mid = Math.floor(sortedValues.length / 2);
  if (sortedValues.length % 2 === 1) {
    return sortedValues[mid] ?? null;
  }
  const a = sortedValues[mid - 1] ?? 0;
  const b = sortedValues[mid] ?? 0;
  return (a + b) / 2;
}

function buildDisplayNameMap(
  chat: NormalizedChat,
  anonymize: boolean,
): Map<string, string> {
  const map = new Map<string, string>();
  chat.participants.forEach((p, idx) => {
    map.set(p.id, anonymize ? `Участник ${idx + 1}` : p.name);
  });
  return map;
}

function dayStats(dayCountMap: Map<string, number>) {
  const sortedDateKeys = Array.from(dayCountMap.keys()).sort();
  let busiestDay: { dateKey: string; count: number } | null = null;
  for (const [dateKey, count] of dayCountMap.entries()) {
    if (!busiestDay || count > busiestDay.count) {
      busiestDay = { dateKey, count };
    }
  }

  let longestDayStreak = sortedDateKeys.length > 0 ? 1 : 0;
  let currentStreak = sortedDateKeys.length > 0 ? 1 : 0;
  for (let i = 1; i < sortedDateKeys.length; i += 1) {
    const prevDayNum = parseDateKeyToDayNumber(sortedDateKeys[i - 1]!);
    const curDayNum = parseDateKeyToDayNumber(sortedDateKeys[i]!);
    if (curDayNum - prevDayNum === 1) {
      currentStreak += 1;
      if (currentStreak > longestDayStreak) {
        longestDayStreak = currentStreak;
      }
    } else {
      currentStreak = 1;
    }
  }

  return { sortedDateKeys, busiestDay, longestDayStreak };
}

function peakStats(hourly: HourlyBucket[]) {
  let peakHour = 0;
  let peakHourMessages = 0;
  for (const bucket of hourly) {
    if (bucket.count > peakHourMessages) {
      peakHourMessages = bucket.count;
      peakHour = bucket.hour;
    }
  }

  return { peakHour, peakHourMessages };
}

function quizActivity(messages: NormalizedMessage[], totalWords: number) {
  const hourly = Array.from({ length: 24 }, (_, hour) => ({ hour, count: 0 }));
  const days = new Map<string, number>();
  for (const msg of messages) {
    hourly[msg.hour]!.count += 1;
    days.set(msg.dateKey, (days.get(msg.dateKey) ?? 0) + 1);
  }
  const { busiestDay, longestDayStreak } = dayStats(days);
  return { totalMessages: messages.length, totalWords, busiestDay, longestDayStreak, hourly, ...peakStats(hourly) };
}

export function analyzeChat(
  chat: NormalizedChat,
  filters: AnalysisFilters,
  onProgress?: (processed: number, total: number) => void,
): AnalysisReport {
  const nominationStyle: NominationStyle = filters.nominationStyle ?? 'family';
  const selectedSet = new Set(filters.selectedParticipantIds);
  const nameById = buildDisplayNameMap(chat, filters.anonymizeNames);
  const displayChatName = filters.anonymizeNames
    ? formatChatTypeRu(chat.chatType)
    : chat.name;

  const allDates = (!filters.dateFrom || filters.dateFrom <= chat.minDateKey)
    && (!filters.dateTo || filters.dateTo >= chat.maxDateKey);
  const allSenders = !selectedSet.size || chat.participants.every((p) => selectedSet.has(p.id));
  const filtered = allDates && allSenders ? chat.messages : chat.messages.filter((msg) =>
    (!filters.dateFrom || msg.dateKey >= filters.dateFrom)
    && (!filters.dateTo || msg.dateKey <= filters.dateTo)
    && (allSenders || selectedSet.has(msg.senderId)),
  );

  // A reply can reference a message outside the selected period.
  const daysByYear = new Map<number, Set<string>>();
  const msgTimestampById = new Map<number, number | undefined>();
  for (const msg of filtered) {
    let days = daysByYear.get(msg.year);
    if (!days) {
      days = new Set();
      daysByYear.set(msg.year, days);
    }
    days.add(msg.dateKey);
    if (msg.replyToMessageId !== null) msgTimestampById.set(msg.replyToMessageId, undefined);
  }
  if (msgTimestampById.size) {
    for (const msg of chat.messages) {
      if (!msg.isBot && msgTimestampById.has(msg.id)) msgTimestampById.set(msg.id, msg.timestampSec);
    }
  }

  const hourly: HourlyBucket[] = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    count: 0,
  }));
  const weekdays: WeekdayBucket[] = WEEKDAY_SHORT_LABELS.map((label, idx) => ({
    weekday: idx,
    label,
    count: 0,
  }));

  if (filtered.length === 0) {
    return {
      chatKey: chat.key,
      chatName: displayChatName,
      chatType: chat.chatType,
      dateFrom: filters.dateFrom || chat.minDateKey,
      dateTo: filters.dateTo || chat.maxDateKey,
      nominationStyle,
      participantCount: 0,
      general: {
        totalMessages: 0,
        totalWords: 0,
        activeDays: 0,
        totalRangeDays: 0,
        activeDaysPercent: 0,
        longestDayStreak: 0,
        avgMessagesPerActiveDay: 0,
        peakHour: 0,
        peakHourMessages: 0,
        busiestDay: null,
        longestPause: null,
      },
      media: {
        links: 0,
        voices: 0,
        voiceTotalSec: 0,
        videoNotes: 0,
        videos: 0,
        animations: 0,
        files: 0,
        photos: 0,
        stickers: 0,
      },
      hourly,
      weekdays,
      daily: [],
      monthly: [],
      participants: [],
      wordOfYear: null,
      topWords: [],
      topEmojis: [],
      nominations: [],
      skippedNominations: [],
      scaleMetrics: [],
      periodComparison: null,
      milestones: [],
      fingerprints: [],
      quizQuotes: [],
    };
  }

  const firstDateKey = filtered[0]!.dateKey;
  const lastDateKey = filtered[filtered.length - 1]!.dateKey;
  const effectiveFrom = filters.dateFrom || firstDateKey;
  const effectiveTo = filters.dateTo || lastDateKey;

  const rangeStartNum = parseDateKeyToDayNumber(effectiveFrom);
  const rangeEndNum = parseDateKeyToDayNumber(effectiveTo);
  const totalRangeDays = Math.max(
    Array.from(daysByYear.values()).reduce((sum, days) => sum + days.size, 0),
    rangeEndNum - rangeStartNum + 1,
  );
  const fullYears = Array.from(daysByYear)
    .filter(([, days]) => days.size >= 30)
    .map(([year]) => year)
    .sort((a, b) => a - b);
  const periods = filtered.length >= 20 && totalRangeDays >= 30
    ? createPeriodComparison(filtered, fullYears)
    : null;

  const dayCountMap = new Map<string, number>();
  const dayWordMap = new Map<string, number>();
  const dayByParticipantMap = new Map<string, Record<string, number>>();
  const dayFirstSenderMap = new Map<string, string>();
  const monthCountMap = new Map<string, number>();
  const monthWordMap = new Map<string, number>();
  const monthActiveDaysMap = new Map<string, Set<string>>();
  const monthByParticipantMap = new Map<string, Record<string, number>>();

  const participantStatsMap = new Map<
    string,
    ParticipantNominationStats & { lastOwnTimestampSec: number | null; activeDaysSet: Set<string> }
  >();

  const wordCounts = new Map<string, number>();
  const wordsBySender = new Map<string, Map<string, number>>();
  const participantExtraMap = new Map<string, ParticipantExtraAccumulator>();
  const fillerCounts = new Map<string, number>();
  const fillerBySender = new Map<string, Map<string, number>>();
  const emojiCounts = new Map<string, number>();

  let totalWords = 0;
  let totalLinks = 0;
  let totalVoices = 0;
  let totalVoiceSec = 0;
  let totalVideoNotes = 0;
  let totalVideoFiles = 0;
  let totalAnimations = 0;
  let totalFiles = 0;
  let totalPhotos = 0;
  let totalStickers = 0;

  let longestWallMsg: NormalizedMessage | null = null;
  let longestPauseSec = 0;
  let longestPauseFrom = '';
  let longestPauseTo = '';
  let comebackMsg: NormalizedMessage | null = null;

  let bestBurstSenderId = '';
  let bestBurstLen = 0;
  let bestBurstDateKey = '';

  let curBurstSenderId = '';
  let curBurstLen = 0;
  let curBurstDateKey = '';
  let prevAny: NormalizedMessage | null = null;
  let generalComeback: NormalizedMessage | null = null;
  let generalPause: AnalysisReport['general']['longestPause'] = null;
  let prevMsg: NormalizedMessage | null = null;
  const curSessionSenders = new Set<string>();

  let processed = 0;
  for (const msg of filtered) {
    if (++processed % 4096 === 0) onProgress?.(processed, filtered.length);
    if (prevAny) {
      const durationSec = msg.timestampSec - prevAny.timestampSec;
      if (durationSec >= MIN_PAUSE_DISPLAY_SEC && durationSec > (generalPause?.durationSec ?? 0)) {
        generalComeback = msg;
        generalPause = { durationSec, fromDateKey: prevAny.dateKey, toDateKey: msg.dateKey };
      }
    }
    prevAny = msg;
    const senderName = nameById.get(msg.senderId) ?? msg.senderName;
    let pStat = participantStatsMap.get(msg.senderId);
    if (!pStat) {
      pStat = {
        id: msg.senderId,
        name: senderName,
        messages: 0,
        words: 0,
        textMessages: 0,
        editedCount: 0,
        lateReplyCount: 0,
        workdayMessages: 0,
        silenceEnderCount: 0,
        videoNotesCount: 0,
        videoFilesCount: 0,
        voicesCount: 0,
        voiceTotalSec: 0,
        maxVoiceDurationSec: 0,
        questionsCount: 0,
        sessionCount: 0,
        maxOwnPauseSec: 0,
        politeCount: 0,
        profanityCount: 0,
        memeForwardedCount: 0,
        nightMessages: 0,
        shortRepliesCount: 0,
        maxDailyCount: 0,
        maxDailyDateKey: '',
        activeDaysCount: 0,
        filesCount: 0,
        linksCount: 0,
        photosCount: 0,
        repliesSec: [],
        lastOwnTimestampSec: null,
        activeDaysSet: new Set<string>(),
      };
      participantStatsMap.set(msg.senderId, pStat);
    }

    pStat.messages += 1;
    pStat.linksCount += msg.linkCount;
    pStat.activeDaysSet.add(msg.dateKey);
    if (pStat.lastOwnTimestampSec !== null) {
      const ownGap = msg.timestampSec - pStat.lastOwnTimestampSec;
      if (ownGap > pStat.maxOwnPauseSec) {
        pStat.maxOwnPauseSec = ownGap;
      }
    }
    pStat.lastOwnTimestampSec = msg.timestampSec;

    if (msg.text.trim().length > 0) {
      pStat.textMessages += 1;
    }
    if (msg.isEdited) {
      pStat.editedCount += 1;
    }
    if (msg.replyToMessageId !== null) {
      const repliedTs = msgTimestampById.get(msg.replyToMessageId);
      if (
        repliedTs !== undefined &&
        msg.timestampSec - repliedTs >= LATE_REPLY_SEC
      ) {
        pStat.lateReplyCount += 1;
      }
    }
    if (msg.weekday >= 0 && msg.weekday <= 4 && msg.hour >= 10 && msg.hour <= 17) {
      pStat.workdayMessages += 1;
    }
    if (msg.hour >= 0 && msg.hour <= 5) {
      pStat.nightMessages += 1;
    }
    if (msg.text.includes('?')) {
      pStat.questionsCount += 1;
    }
    if (
      msg.charLength >= 1 &&
      msg.charLength <= 10 &&
      msg.linkCount === 0 &&
      !msg.isVoice &&
      !msg.isVideoNote &&
      !msg.isVideoFile &&
      !msg.isAnimation &&
      !msg.isSticker &&
      !msg.hasPhoto &&
      !msg.hasFile
    ) {
      pStat.shortRepliesCount += 1;
    }
    if (msg.isForwarded || msg.isAnimation || msg.isSticker) {
      pStat.memeForwardedCount += 1;
    }

    let pExtra = participantExtraMap.get(msg.senderId);
    if (!pExtra) {
      pExtra = {
        nightMessages: 0,
        questions: 0,
        laughs: 0,
        hourly: Array.from({ length: 24 }, () => 0),
        emojis: new Map<string, number>(),
      };
      participantExtraMap.set(msg.senderId, pExtra);
    }
    if (msg.hour >= 0 && msg.hour <= 5) {
      pExtra.nightMessages += 1;
    }
    if (msg.hour >= 0 && msg.hour < 24) {
      pExtra.hourly[msg.hour] = (pExtra.hourly[msg.hour] ?? 0) + 1;
    }
    if (msg.text.includes('?')) {
      pExtra.questions += 1;
    }

    const hourBucket = hourly[msg.hour];
    if (hourBucket) {
      hourBucket.count += 1;
    }
    const wdBucket = weekdays[msg.weekday];
    if (wdBucket) {
      wdBucket.count += 1;
    }

    dayCountMap.set(msg.dateKey, (dayCountMap.get(msg.dateKey) ?? 0) + 1);
    const dayPer = dayByParticipantMap.get(msg.dateKey) ?? {};
    dayPer[msg.senderId] = (dayPer[msg.senderId] ?? 0) + 1;
    dayByParticipantMap.set(msg.dateKey, dayPer);

    if (!msg.isBot && !dayFirstSenderMap.has(msg.dateKey)) {
      dayFirstSenderMap.set(msg.dateKey, msg.senderId);
    }
    monthCountMap.set(msg.monthKey, (monthCountMap.get(msg.monthKey) ?? 0) + 1);
    let mDays = monthActiveDaysMap.get(msg.monthKey);
    if (!mDays) {
      mDays = new Set<string>();
      monthActiveDaysMap.set(msg.monthKey, mDays);
    }
    mDays.add(msg.dateKey);
    const monthPer = monthByParticipantMap.get(msg.monthKey) ?? {};
    monthPer[msg.senderId] = (monthPer[msg.senderId] ?? 0) + 1;
    monthByParticipantMap.set(msg.monthKey, monthPer);

    totalLinks += msg.linkCount;
    if (msg.isVoice) {
      totalVoices += 1;
      totalVoiceSec += msg.voiceDurationSec;
      pStat.voicesCount += 1;
      pStat.voiceTotalSec += msg.voiceDurationSec;
      if (msg.voiceDurationSec > pStat.maxVoiceDurationSec) {
        pStat.maxVoiceDurationSec = msg.voiceDurationSec;
      }
    }
    if (msg.isVideoNote) {
      totalVideoNotes += 1;
      pStat.videoNotesCount += 1;
    }
    if (msg.isVideoFile) {
      totalVideoFiles += 1;
      pStat.videoFilesCount += 1;
    }
    if (msg.isAnimation) {
      totalAnimations += 1;
    }
    if (msg.hasFile) {
      totalFiles += 1;
      pStat.filesCount += 1;
    }
    if (msg.hasPhoto) {
      totalPhotos += 1;
      pStat.photosCount += 1;
    }
    if (msg.isSticker) {
      totalStickers += 1;
    }

    if (
      !msg.isBot && !msg.isForwarded &&
      msg.charLength > (longestWallMsg?.charLength ?? 0)
    ) {
      longestWallMsg = msg;
    }

    const tokens = msg.text ? msg.text.replace(URL_STRIP_RE, ' ').match(WORD_TOKEN_RE) : null;
    const periodWords = periods?.add(msg, tokens?.length ?? 0);
    if (tokens) {
      pStat.words += tokens.length;
      totalWords += tokens.length;
      dayWordMap.set(
        msg.dateKey,
        (dayWordMap.get(msg.dateKey) ?? 0) + tokens.length,
      );
      monthWordMap.set(
        msg.monthKey,
        (monthWordMap.get(msg.monthKey) ?? 0) + tokens.length,
      );
    }

    if (msg.isBot) continue;
    if (tokens) {
      for (const rawWord of tokens) {
        const w = rawWord.toLowerCase();
        if (FILLER_WORDS.has(w)) {
          fillerCounts.set(w, (fillerCounts.get(w) ?? 0) + 1);
          let senderMap = fillerBySender.get(w);
          if (!senderMap) {
            senderMap = new Map<string, number>();
            fillerBySender.set(w, senderMap);
          }
          senderMap.set(msg.senderId, (senderMap.get(msg.senderId) ?? 0) + 1);
        }

        if (POLITE_WORDS.has(w)) {
          pStat.politeCount += 1;
        }
        if (isProfanityToken(w)) {
          pStat.profanityCount += 1;
        }

        const squeezed = squeezeRepeatedLetters(w);
        if (squeezed.length >= 3 && !STOP_WORDS.has(squeezed)) {
          if (periodWords) periodWords.set(squeezed, (periodWords.get(squeezed) ?? 0) + 1);
          wordCounts.set(squeezed, (wordCounts.get(squeezed) ?? 0) + 1);
          let pWords = wordsBySender.get(msg.senderId);
          if (!pWords) {
            pWords = new Map<string, number>();
            wordsBySender.set(msg.senderId, pWords);
          }
          pWords.set(squeezed, (pWords.get(squeezed) ?? 0) + 1);
        }
      }
    }
    if (msg.text.length > 0) {
      const emojis = msg.text.match(EMOJI_RE);
      if (emojis) {
        for (const em of emojis) {
          emojiCounts.set(em, (emojiCounts.get(em) ?? 0) + 1);
          pExtra.emojis.set(em, (pExtra.emojis.get(em) ?? 0) + 1);
        }
      }
      if (isLaughMessage(msg.text, emojis)) {
        pExtra.laughs += 1;
      }
    }

    if (prevMsg) {
      const delta = msg.timestampSec - prevMsg.timestampSec;
      if (delta >= SILENCE_ENDER_SEC) {
        const prevSenderStat = participantStatsMap.get(prevMsg.senderId);
        if (prevSenderStat) {
          prevSenderStat.silenceEnderCount += 1;
        }
      }
      if (delta > longestPauseSec) {
        longestPauseSec = delta;
        longestPauseFrom = prevMsg.dateKey;
        longestPauseTo = msg.dateKey;
        comebackMsg = msg;
      }

      if (delta > SESSION_GAP_SEC) {
        if (curSessionSenders.size >= 2) {
          for (const participantId of curSessionSenders) {
            const sessionStat = participantStatsMap.get(participantId);
            if (sessionStat) {
              sessionStat.sessionCount += 1;
            }
          }
        }
        curSessionSenders.clear();
      }
      curSessionSenders.add(msg.senderId);

      if (msg.senderId !== prevMsg.senderId) {
        if (delta > 0 && delta <= REPLY_WINDOW_SEC) {
          pStat.repliesSec.push(delta);
        }
        curBurstSenderId = msg.senderId;
        curBurstLen = 1;
        curBurstDateKey = msg.dateKey;
      } else if (delta <= BURST_GAP_SEC) {
        curBurstLen += 1;
      } else {
        curBurstSenderId = msg.senderId;
        curBurstLen = 1;
        curBurstDateKey = msg.dateKey;
      }
    } else {
      curSessionSenders.add(msg.senderId);
      curBurstSenderId = msg.senderId;
      curBurstLen = 1;
      curBurstDateKey = msg.dateKey;
    }

    if (curBurstLen > bestBurstLen) {
      bestBurstLen = curBurstLen;
      bestBurstSenderId = curBurstSenderId;
      bestBurstDateKey = curBurstDateKey;
    }

    prevMsg = msg;
  }

  if (curSessionSenders.size >= 2) {
    for (const participantId of curSessionSenders) {
      const sessionStat = participantStatsMap.get(participantId);
      if (sessionStat) {
        sessionStat.sessionCount += 1;
      }
    }
  }

  onProgress?.(filtered.length, filtered.length);
  for (const p of participantStatsMap.values()) {
    p.activeDaysCount = p.activeDaysSet.size;
  }
  for (const [dateKey, byParticipant] of dayByParticipantMap.entries()) {
    for (const [senderId, count] of Object.entries(byParticipant)) {
      const p = participantStatsMap.get(senderId);
      if (p && count > p.maxDailyCount) {
        p.maxDailyCount = count;
        p.maxDailyDateKey = dateKey;
      }
    }
  }

  const { sortedDateKeys, busiestDay, longestDayStreak } = dayStats(dayCountMap);

  const activeDays = sortedDateKeys.length;
  const activeDaysPercent =
    totalRangeDays > 0 ? Math.round((activeDays / totalRangeDays) * 100) : 0;

  const { peakHour, peakHourMessages } = peakStats(hourly);

  const daily: DailyBucket[] = sortedDateKeys.map((dateKey) => ({
    dateKey,
    count: dayCountMap.get(dateKey) ?? 0,
    wordCount: dayWordMap.get(dateKey) ?? 0,
    byParticipant: dayByParticipantMap.get(dateKey) ?? {},
  }));

  const monthly: MonthlyBucket[] = Array.from(monthCountMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([monthKey, count]) => ({
      monthKey,
      label: formatMonthShort(monthKey),
      count,
      activeDays: monthActiveDaysMap.get(monthKey)?.size ?? 0,
      wordCount: monthWordMap.get(monthKey) ?? 0,
      byParticipant: monthByParticipantMap.get(monthKey) ?? {},
    }));

  const botIds = new Set(chat.participants.filter((p) => p.isBot).map((p) => p.id));
  const participants: ParticipantMetrics[] = Array.from(
    participantStatsMap.values(),
  )
    .map((p) => {
      const sortedReplies = p.repliesSec.sort((a, b) => a - b);
      const medianReplySec =
        sortedReplies.length >= MIN_REPLIES_FOR_PACE
          ? calcMedian(sortedReplies)
          : null;
      return {
        id: p.id,
        name: p.name,
        messageCount: p.messages,
        isBot: botIds.has(p.id),
        activeDays: p.activeDaysCount,
        sharePercent: (p.messages / filtered.length) * 100,
        wordCount: p.words,
        avgWordsPerMessage: p.messages > 0 ? p.words / p.messages : 0,
        medianReplySec,
        replySampleSize: sortedReplies.length,
      };
    })
    .sort((a, b) => b.messageCount - a.messageCount);

  const people = participants.filter((p) => !p.isBot);
  const humanMessages = people.length === participants.length ? filtered : filtered.filter((m) => !m.isBot);
  const humanWords = people.reduce((sum, p) => sum + p.wordCount, 0);
  const sortedWords: WordStat[] = groupWordForms(wordCounts);

  const hasReliableWords =
    humanWords >= 30 && (sortedWords[0]?.count ?? 0) >= 5;
  const topWords = hasReliableWords ? sortedWords.slice(0, 10) : [];
  const wordOfYear = hasReliableWords ? (sortedWords[0] ?? null) : null;

  let totalEmojiCount = 0;
  for (const c of emojiCounts.values()) {
    totalEmojiCount += c;
  }
  const topEmojis: EmojiStat[] =
    totalEmojiCount >= 5
      ? Array.from(emojiCounts.entries())
          .map(([emoji, count]) => ({ emoji, count }))
          .sort((a, b) => b.count - a.count)
          .slice(0, 10)
      : [];

  const humanStats = Array.from(participantStatsMap.values()).filter((p) => !botIds.has(p.id));
  const coupleStats =
    nominationStyle === 'love' && humanMessages.length > 0
      ? buildCoupleStats({
          humanMessages,
          people,
          nameById,
          dayFirstSenderMap,
          wordsBySender,
          participantExtraMap,
        })
      : undefined;

  const { nominations, skippedNominations } = buildAllNominations({
    style: nominationStyle,
    displayChatName,
    anonymizeNames: filters.anonymizeNames,
    showQuotes: filters.showQuotes,
    nameById,
    stats: humanStats,
    participants: people,
    activeDays: dayFirstSenderMap.size,
    totalLinks: humanStats.reduce((sum, p) => sum + p.linksCount, 0),
    totalFiles: humanStats.reduce((sum, p) => sum + p.filesCount, 0),
    totalMessages: humanMessages.length,
    longestWallMsg,
    comebackMsg,
    longestPauseSec,
    longestPauseFrom,
    longestPauseTo,
    fillerCounts,
    fillerBySender,
    bestBurstSenderId,
    bestBurstLen,
    bestBurstDateKey,
    dayFirstSenderMap,
    coupleStats,
  });

  const scaleMetrics = buildScaleMetrics(
    totalWords,
    totalVoiceSec,
    totalVideoNotes,
  );
  const periodComparison = periods?.finish() ?? null;
  const comebackAuthorName = generalComeback && !generalComeback.isBot
    ? (nameById.get(generalComeback.senderId) ?? generalComeback.senderName)
    : null;
  const milestones = buildTimelineMilestones(
    filtered,
    daily,
    longestDayStreak,
    generalPause?.durationSec ?? 0,
    generalPause?.fromDateKey ?? '',
    generalPause?.toDateKey ?? '',
    comebackAuthorName,
  );
  const fingerprints = buildParticipantFingerprints(
    people,
    participantExtraMap,
    wordsBySender,
  );
  const quizQuotes = collectQuizQuotes(humanMessages, nameById, filters.showQuotes);

  return {
    chatKey: chat.key,
    chatName: displayChatName,
    chatType: chat.chatType,
    dateFrom: effectiveFrom,
    dateTo: effectiveTo,
    nominationStyle,
    participantCount: participants.length,
    general: {
      totalMessages: filtered.length,
      totalWords,
      activeDays,
      totalRangeDays,
      activeDaysPercent,
      longestDayStreak,
      avgMessagesPerActiveDay:
        activeDays > 0 ? filtered.length / activeDays : 0,
      peakHour,
      peakHourMessages,
      busiestDay,
      longestPause: generalPause,
    },
    media: {
      links: totalLinks,
      voices: totalVoices,
      voiceTotalSec: totalVoiceSec,
      videoNotes: totalVideoNotes,
      videos: totalVideoFiles,
      animations: totalAnimations,
      files: totalFiles,
      photos: totalPhotos,
      stickers: totalStickers,
    },
    hourly,
    weekdays,
    daily,
    monthly,
    participants,
    wordOfYear,
    topWords,
    topEmojis,
    nominations,
    skippedNominations,
    scaleMetrics,
    periodComparison,
    milestones,
    fingerprints,
    quizQuotes,
    ...(coupleStats ? { coupleStats } : {}),
    quizActivity: humanMessages === filtered ? undefined : quizActivity(humanMessages, humanWords),
  };
}
