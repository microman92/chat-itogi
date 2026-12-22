export type AppErrorCode =
  | 'FILE_TOO_LARGE'
  | 'EMPTY_FILE'
  | 'INVALID_JSON'
  | 'INVALID_ZIP'
  | 'UNSUPPORTED_FORMAT'
  | 'NO_MESSAGES'
  | 'WORKER_ERROR';

export type NominationStyle = 'work' | 'family' | 'love' | 'friends18';

export interface RawTextEntity {
  type?: unknown;
  text?: unknown;
  href?: unknown;
}

export interface RawMessage {
  id?: unknown;
  type?: unknown;
  date?: unknown;
  date_unixtime?: unknown;
  edited?: unknown;
  edited_unixtime?: unknown;
  reply_to_message_id?: unknown;
  from?: unknown;
  from_id?: unknown;
  text?: unknown;
  text_entities?: unknown;
  media_type?: unknown;
  duration_seconds?: unknown;
  photo?: unknown;
  file?: unknown;
  file_name?: unknown;
  mime_type?: unknown;
  forwarded_from?: unknown;
}

export interface RawChat {
  name?: unknown;
  type?: unknown;
  id?: unknown;
  messages?: unknown;
}

export interface RawTelegramExport {
  name?: unknown;
  type?: unknown;
  id?: unknown;
  messages?: unknown;
  chats?: {
    list?: unknown;
  };
}

export interface NormalizedMessage {
  id: number;
  timestampSec: number;
  dateKey: string; // YYYY-MM-DD (локальное время экспорта)
  monthKey: string; // YYYY-MM
  year: number;
  hour: number; // 0..23
  weekday: number; // 0 (Пн) .. 6 (Вс)
  senderId: string;
  senderName: string;
  isBot: boolean;
  text: string;
  charLength: number;
  linkCount: number;
  isVoice: boolean;
  voiceDurationSec: number;
  isVideoNote: boolean;
  isVideoFile: boolean;
  isAnimation: boolean;
  isSticker: boolean;
  hasPhoto: boolean;
  hasFile: boolean;
  isForwarded: boolean;
  isEdited: boolean;
  replyToMessageId: number | null;
}

export interface ParticipantSummary {
  id: string;
  name: string;
  messageCount: number;
  isBot: boolean;
}

export interface NormalizedChat {
  key: string;
  name: string;
  chatType: string;
  messages: NormalizedMessage[];
  participants: ParticipantSummary[];
  minDateKey: string;
  maxDateKey: string;
  availableYears: number[];
}

export interface ChatDescriptor {
  key: string;
  name: string;
  chatType: string;
  messageCount: number;
  participantCount: number;
  minDateKey: string;
  maxDateKey: string;
  availableYears: number[];
  participants: ParticipantSummary[];
}

export type CardFormatKey = '9:16' | '4:5' | '1:1' | '16:9';
export type CardAspect = CardFormatKey;

export interface AnalysisFilters {
  chatKey: string;
  dateFrom: string;
  dateTo: string;
  selectedParticipantIds: string[];
  showQuotes: boolean;
  anonymizeNames: boolean;
  nominationStyle?: NominationStyle;
}

export interface GeneralStats {
  totalMessages: number;
  totalWords: number;
  activeDays: number;
  totalRangeDays: number;
  activeDaysPercent: number;
  longestDayStreak: number;
  avgMessagesPerActiveDay: number;
  peakHour: number;
  peakHourMessages: number;
  busiestDay: {
    dateKey: string;
    count: number;
  } | null;
  longestPause: {
    durationSec: number;
    fromDateKey: string;
    toDateKey: string;
  } | null;
}

export interface MediaStats {
  links: number;
  voices: number;
  voiceTotalSec: number;
  videoNotes: number;
  videos: number;
  animations: number;
  files: number;
  photos: number;
  stickers: number;
}

export interface HourlyBucket {
  hour: number;
  count: number;
}

export interface WeekdayBucket {
  weekday: number;
  label: string;
  count: number;
}

export interface DailyBucket {
  dateKey: string;
  count: number;
  wordCount: number;
  byParticipant: Record<string, number>;
}

export interface MonthlyBucket {
  monthKey: string;
  label: string;
  count: number;
  activeDays: number;
  wordCount: number;
  byParticipant: Record<string, number>;
}

export interface ParticipantMetrics {
  id: string;
  name: string;
  messageCount: number;
  isBot: boolean;
  activeDays: number;
  sharePercent: number;
  wordCount: number;
  avgWordsPerMessage: number;
  medianReplySec: number | null;
  replySampleSize: number;
}

export interface WordStat {
  word: string;
  count: number;
}

export interface CharacteristicWord {
  word: string;
  count: number;
  zScore: number;
}

export interface ScaleMetric {
  id: string;
  label: string;
  value: string;
  formula: string;
}

export interface PeriodMetricsSnapshot {
  label: string;
  dateFrom: string;
  dateTo: string;
  messages: number;
  words: number;
  activeDays: number;
  avgPerActiveDay: number;
  nightSharePercent: number;
  voiceCount: number;
  photoCount: number;
  medianReplySec: number | null;
}

export interface PeriodComparison {
  mode: 'years' | 'halves';
  first: PeriodMetricsSnapshot;
  second: PeriodMetricsSnapshot;
  messagesDeltaPercent: number | null;
  avgPerDayDeltaPercent: number | null;
  replyDeltaSec: number | null;
  appearedWords: WordStat[];
  fadedWords: WordStat[];
}

export type MilestoneKind = 'start' | 'peak' | 'streak' | 'pause' | 'marathon';

export interface TimelineMilestone {
  id: string;
  kind: MilestoneKind;
  dateLabel: string;
  title: string;
  detail: string;
}

export interface ParticipantFingerprint {
  participantId: string;
  participantName: string;
  roleTitle: string;
  peakHour: number;
  avgWordsPerMessage: number;
  medianReplySec: number | null;
  questionSharePercent: number;
  laughCount: number;
  topEmojis: EmojiStat[];
  characteristicWords: CharacteristicWord[];
}

export interface QuizQuoteCandidate {
  senderId: string;
  senderName: string;
  text: string;
  dateKey: string;
}

export interface EmojiStat {
  emoji: string;
  count: number;
}

export type NominationTone = 'cobalt' | 'lime' | 'coral' | 'ink' | 'rose';

export interface CoupleParticipantCount {
  participantId: string;
  participantName: string;
  count: number;
}

export interface CoupleCuteParticipant extends CoupleParticipantCount {
  topWords: WordStat[];
}

export interface CoupleLoveConfessions {
  totalMessages: number;
  totalOccurrences: number;
  loveDaysCount: number;
  loveDayKeys: string[];
  byParticipant: CoupleParticipantCount[];
  firstConfession: {
    dateKey: string;
    hour: number;
    participantId: string;
    participantName: string;
  } | null;
  breakdown: {
    love: number;
    ambiguous: number;
    negated: number;
    other: number;
  };
}

export interface CoupleCuteStats {
  total: number;
  topWords: WordStat[];
  byParticipant: CoupleCuteParticipant[];
}

export interface CoupleHeartsStats {
  total: number;
  topEmojis: EmojiStat[];
  byParticipant: CoupleParticipantCount[];
}

export type CoupleRitualKey =
  | 'goodMorning'
  | 'goodNight'
  | 'missYou'
  | 'kiss'
  | 'hug'
  | 'thanks'
  | 'sorry';

export interface CoupleRitualStat {
  key: CoupleRitualKey;
  label: string;
  total: number;
  byParticipant: CoupleParticipantCount[];
}

export interface CoupleSynchrony {
  lowData: boolean;
  index: number;
  jaccardPercent: number;
  cosinePercent: number;
  stylePercent: number;
  hourSimPercent: number;
  lengthRatioPercent: number;
  emojiRatioPercent: number;
  laughRatioPercent: number;
  questionRatioPercent: number;
}

export interface CoupleSharedWord {
  word: string;
  total: number;
  counts: CoupleParticipantCount[];
}

export interface CoupleTendernessItem {
  participantId: string;
  participantName: string;
  scorePer100: number;
}

export interface CoupleStats {
  loveConfessions: CoupleLoveConfessions;
  cuteWords: CoupleCuteStats;
  hearts: CoupleHeartsStats;
  rituals: CoupleRitualStat[];
  pronouns: {
    weCount: number;
    iCount: number;
    weSharePercent: number;
  };
  initiative: {
    dayFirst: CoupleParticipantCount[];
    conversationStarter: CoupleParticipantCount[];
    totalConversations: number;
  };
  tenderness: CoupleTendernessItem[];
  synchrony: CoupleSynchrony | null;
  sharedLanguage: CoupleSharedWord[];
}

export interface NominationCard {
  id: string;
  title: string;
  winnerName: string;
  metricValue: string;
  comment: string;
  formula: string;
  tone: NominationTone;
  quote?: string;
}

export interface SkippedNomination {
  id: string;
  title: string;
  reason: string;
}

export interface AnalysisReport {
  chatKey: string;
  chatName: string;
  chatType: string;
  dateFrom: string;
  dateTo: string;
  nominationStyle: NominationStyle;
  participantCount: number;
  general: GeneralStats;
  media: MediaStats;
  hourly: HourlyBucket[];
  weekdays: WeekdayBucket[];
  daily: DailyBucket[];
  monthly: MonthlyBucket[];
  participants: ParticipantMetrics[];
  wordOfYear: WordStat | null;
  topWords: WordStat[];
  topEmojis: EmojiStat[];
  nominations: NominationCard[];
  skippedNominations: SkippedNomination[];
  scaleMetrics: ScaleMetric[];
  periodComparison: PeriodComparison | null;
  milestones: TimelineMilestone[];
  fingerprints: ParticipantFingerprint[];
  quizQuotes: QuizQuoteCandidate[];
  coupleStats?: CoupleStats;
  quizActivity?: Pick<GeneralStats, 'totalMessages' | 'totalWords' | 'busiestDay' | 'longestDayStreak' | 'peakHour' | 'peakHourMessages'> & {
    hourly: HourlyBucket[];
  };
}

export type WorkerRequest =
  | {
      type: 'loadFile';
      requestId: number;
      file: File;
    }
  | {
      type: 'loadExport';
      requestId: number;
      rawExport: unknown;
      sourceLabel: string;
      initialChatName?: string;
      initialStyle?: NominationStyle;
    }
  | {
      type: 'analyze';
      requestId: number;
      filters: AnalysisFilters;
    }
  | {
      type: 'reset';
    };

export type WorkerResponse =
  | {
      type: 'progress';
      requestId: number;
      percent: number;
      stage: string;
      detail?: string;
    }
  | {
      type: 'loaded';
      requestId: number;
      chats: ChatDescriptor[];
      defaultFilters: AnalysisFilters;
      report: AnalysisReport;
      sourceLabel: string;
      largeFileWarning: boolean;
    }
  | {
      type: 'report';
      requestId: number;
      report: AnalysisReport;
    }
  | {
      type: 'error';
      requestId: number;
      code: AppErrorCode;
    };
