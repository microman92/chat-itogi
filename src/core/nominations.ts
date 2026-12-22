import {
  formatDateRu,
  formatDurationRu,
  formatInt,
  pluralize,
} from './formatters';
import { sanitizeQuote } from './privacy';
import type {
  CoupleRitualKey,
  CoupleStats,
  NominationCard,
  NominationStyle,
  NominationTone,
  NormalizedMessage,
  ParticipantMetrics,
  SkippedNomination,
} from '../types/telegram';

const URL_STRIP_RE = /(?:https?:\/\/|www\.)\S+/gi;
const WORD_TOKEN_RE = /\p{L}{2,}/gu;

export const NOMINATION_STYLE_LABELS: Record<NominationStyle, string> = {
  work: 'Коллеги',
  family: 'Семья',
  love: 'Любимые',
  friends18: 'Друзья 18+',
};

type GroupNominationStyle = Exclude<NominationStyle, 'love'>;

export interface ParticipantNominationStats {
  id: string;
  name: string;
  messages: number;
  words: number;
  textMessages: number;
  editedCount: number;
  lateReplyCount: number;
  workdayMessages: number;
  silenceEnderCount: number;
  videoNotesCount: number;
  videoFilesCount: number;
  voicesCount: number;
  voiceTotalSec: number;
  maxVoiceDurationSec: number;
  questionsCount: number;
  sessionCount: number;
  maxOwnPauseSec: number;
  politeCount: number;
  profanityCount: number;
  memeForwardedCount: number;
  nightMessages: number;
  shortRepliesCount: number;
  maxDailyCount: number;
  maxDailyDateKey: string;
  activeDaysCount: number;
  filesCount: number;
  linksCount: number;
  photosCount: number;
  repliesSec: number[];
}

export interface NominationBuildContext {
  style: NominationStyle;
  displayChatName: string;
  anonymizeNames: boolean;
  showQuotes: boolean;
  nameById: Map<string, string>;
  stats: ParticipantNominationStats[];
  participants: ParticipantMetrics[];
  activeDays: number;
  totalLinks: number;
  totalFiles: number;
  totalMessages: number;
  longestWallMsg: NormalizedMessage | null;
  comebackMsg: NormalizedMessage | null;
  longestPauseSec: number;
  longestPauseFrom: string;
  longestPauseTo: string;
  fillerCounts: Map<string, number>;
  fillerBySender: Map<string, Map<string, number>>;
  bestBurstSenderId: string;
  bestBurstLen: number;
  bestBurstDateKey: string;
  dayFirstSenderMap: Map<string, string>;
  coupleStats?: CoupleStats;
}

const MIN_EDITED = 3;
const MIN_LATE_REPLIES = 2;
const MIN_WORKDAY_TOTAL = 15;
const MIN_WORKDAY_SHARE = 35;
const MIN_SILENCE_ENDERS = 3;
const MIN_VIDEO_NOTES = 3;
const MIN_VOICES = 3;
const MIN_VOICE_DURATION_SEC = 120;
const MIN_QUESTIONS = 5;
const MIN_SESSIONS = 5;
const MIN_OWN_PAUSE_MESSAGES = 10;
const MIN_OWN_PAUSE_SEC = 72 * 3600;
const MIN_TEXT_MESSAGES = 15;
const MIN_TONE_LEXICON = 3;
const MIN_MEME_FORWARDED = 5;
const MIN_NIGHT_MESSAGES = 5;
const MIN_SHORT_REPLIES = 5;
const MIN_DAILY_RECORD = 10;
const MIN_ACTIVE_DAYS_KING = 5;
const MIN_FILES_AND_LINKS = 3;
const MIN_PHOTOS = 3;
const MIN_VIDEOS = 3;

const MIN_LOVE_CONFESSIONS = 2;
const MIN_CUTE_WORDS = 3;
const MIN_HEARTS = 5;
const MIN_RITUAL_MORNING_NIGHT = 3;
const MIN_RITUAL_MISS_YOU = 2;
const MIN_RITUAL_HUGS_KISSES = 3;
const MIN_RITUAL_THANKS = 3;
const MIN_CONVERSATION_STARTER = 3;

const MIN_WALL_CHARS = 180;
const MIN_COMEBACK_PAUSE_SEC = 24 * 3600;
const MIN_REPLIES_FOR_PING_PONG = 10;
const MIN_FILLER_COUNT = 5;
const MIN_BURST_LENGTH = 4;
const MIN_ALARM_ACTIVE_DAYS = 5;

function pickStyleTitle(
  style: GroupNominationStyle,
  titles: Record<GroupNominationStyle, string>,
): string {
  return titles[style];
}

function findTopParticipant(
  stats: ParticipantNominationStats[],
  scoreFn: (p: ParticipantNominationStats) => number,
): { winner: ParticipantNominationStats; score: number } | null {
  let winner: ParticipantNominationStats | null = null;
  let bestScore = -1;
  for (const p of stats) {
    const score = scoreFn(p);
    if (score > bestScore) {
      bestScore = score;
      winner = p;
    }
  }
  return winner ? { winner, score: bestScore } : null;
}

function pickTopCoupleCount(
  items: Array<{ participantId: string; participantName: string; count: number }>,
): { participantName: string; count: number } | null {
  let best: { participantName: string; count: number } | null = null;
  for (const item of items) {
    if (!best || item.count > best.count) {
      best = { participantName: item.participantName, count: item.count };
    }
  }
  return best;
}

function sumCoupleRituals(
  coupleStats: CoupleStats,
  keys: CoupleRitualKey[],
): Array<{ participantId: string; participantName: string; count: number }> {
  const map = new Map<string, { participantId: string; participantName: string; count: number }>();
  for (const key of keys) {
    const ritual = coupleStats.rituals.find((r) => r.key === key);
    if (!ritual) continue;
    for (const item of ritual.byParticipant) {
      const prev = map.get(item.participantId);
      if (prev) {
        prev.count += item.count;
      } else {
        map.set(item.participantId, { ...item });
      }
    }
  }
  return Array.from(map.values());
}

/**
 * Отдельный набор номинаций для режима «Любимые»:
 * 8 романтических (по coupleStats) и 11 уместных для диалога вдвоём
 * без групповых номинаций вроде «В каждом треде» или «Тихий наблюдатель».
 */
function buildLoveNominations(ctx: NominationBuildContext): {
  nominations: NominationCard[];
  skippedNominations: SkippedNomination[];
} {
  const nominations: NominationCard[] = [];
  const skippedNominations: SkippedNomination[] = [];
  const activeParticipantCount = ctx.participants.length;
  const cs = ctx.coupleStats;

  const pushLove = (
    id: string,
    title: string,
    winnerName: string,
    metricValue: string,
    comment: string,
    formula: string,
    tone: NominationTone,
    quote?: string,
  ) => {
    nominations.push({
      id,
      title,
      winnerName,
      metricValue,
      comment,
      formula,
      tone,
      quote: quote || undefined,
    });
  };

  const skipLove = (id: string, title: string, reason: string) => {
    skippedNominations.push({ id, title, reason });
  };

  // --- 1–8. Романтические номинации (только в режиме «Любимые») ---
  if (cs) {
    // 1. Признания в любви
    const topLove = pickTopCoupleCount(cs.loveConfessions.byParticipant);
    if (topLove && topLove.count >= MIN_LOVE_CONFESSIONS) {
      pushLove(
        'love_confessions',
        'Главный по «люблю тебя»',
        topLove.participantName,
        `${formatInt(topLove.count)} ${pluralize(topLove.count, 'признание', 'признания', 'признаний')}`,
        'Чаще всех произносит те самые слова, от которых на душе становится тепло.',
        `Считаем сообщения с признаниями («люблю тебя», «обожаю тебя», «влюблён в тебя», «ily») без отрицаний и фраз вроде «люблю пиццу». Порог: от ${MIN_LOVE_CONFESSIONS} у лидера.`,
        'rose',
      );
    } else {
      skipLove(
        'love_confessions',
        'Главный по «люблю тебя»',
        `В срезе меньше ${MIN_LOVE_CONFESSIONS} прямых признаний у лидера.`,
      );
    }

    // 2. Ласковые обращения
    const topCute = pickTopCoupleCount(cs.cuteWords.byParticipant);
    if (topCute && topCute.count >= MIN_CUTE_WORDS) {
      pushLove(
        'cute_words',
        'Самый ласковый',
        topCute.participantName,
        `${formatInt(topCute.count)} ${pluralize(topCute.count, 'нежное слово', 'нежных слова', 'нежных слов')}`,
        'Словарь нежности в этом чате пополняется в первую очередь благодаря этому человеку.',
        `Подсчёт ласковых обращений из словаря («котик», «зайка», «солнышко», «малыш», «родной» и др.). Порог: от ${MIN_CUTE_WORDS} у лидера.`,
        'rose',
      );
    } else {
      skipLove(
        'cute_words',
        'Самый ласковый',
        `Ласковых обращений встретилось меньше ${MIN_CUTE_WORDS} у лидера.`,
      );
    }

    // 3. Сердечки и нежные эмодзи
    const topHearts = pickTopCoupleCount(cs.hearts.byParticipant);
    if (topHearts && topHearts.count >= MIN_HEARTS) {
      pushLove(
        'hearts_master',
        'Мастер сердечек',
        topHearts.participantName,
        `${formatInt(topHearts.count)} ${pluralize(topHearts.count, 'сердечко', 'сердечка', 'сердечек')}`,
        'Там, где не хватает букв, на помощь приходят сердечки, объятия и поцелуи.',
        `Считаем эмодзи сердечек, влюблённых смайлов, объятий и поцелуев. Порог: от ${MIN_HEARTS} у лидера.`,
        'coral',
      );
    } else {
      skipLove(
        'hearts_master',
        'Мастер сердечек',
        `В переписке меньше ${MIN_HEARTS} сердечек и нежных эмодзи у лидера.`,
      );
    }

    // 4. Утро и спокойной ночи
    const topMorningNight = pickTopCoupleCount(
      sumCoupleRituals(cs, ['goodMorning', 'goodNight']),
    );
    if (topMorningNight && topMorningNight.count >= MIN_RITUAL_MORNING_NIGHT) {
      pushLove(
        'ritual_morning_night',
        'Хранитель утра и снов',
        topMorningNight.participantName,
        `${formatInt(topMorningNight.count)} ${pluralize(topMorningNight.count, 'пожелание', 'пожелания', 'пожеланий')}`,
        'Открывает и закрывает день заботливыми словами — лучший ритуал вдвоём.',
        `Сумма пожеланий «доброе утро», «спокойной ночи», «сладких снов» и похожих фраз. Порог: от ${MIN_RITUAL_MORNING_NIGHT} у лидера.`,
        'lime',
      );
    } else {
      skipLove(
        'ritual_morning_night',
        'Хранитель утра и снов',
        `Пожеланий доброго утра и спокойной ночи меньше ${MIN_RITUAL_MORNING_NIGHT} у лидера.`,
      );
    }

    // 5. Скучаю
    const missRitual = cs.rituals.find((r) => r.key === 'missYou');
    const topMiss = missRitual ? pickTopCoupleCount(missRitual.byParticipant) : null;
    if (topMiss && topMiss.count >= MIN_RITUAL_MISS_YOU) {
      pushLove(
        'ritual_miss_you',
        'Скучает сильнее всех',
        topMiss.participantName,
        `${formatInt(topMiss.count)} ${pluralize(topMiss.count, 'раз', 'раза', 'раз')} «скучаю»`,
        'Даже несколько часов врозь превращаются в повод напомнить, как важна встреча.',
        `Количество фраз «скучаю», «соскучился», «соскучилась», «miss you». Порог: от ${MIN_RITUAL_MISS_YOU} у лидера.`,
        'rose',
      );
    } else {
      skipLove(
        'ritual_miss_you',
        'Скучает сильнее всех',
        `Фраз «скучаю» встретилось меньше ${MIN_RITUAL_MISS_YOU} у лидера.`,
      );
    }

    // 6. Обнимашки и поцелуи
    const topHugsKisses = pickTopCoupleCount(sumCoupleRituals(cs, ['kiss', 'hug']));
    if (topHugsKisses && topHugsKisses.count >= MIN_RITUAL_HUGS_KISSES) {
      pushLove(
        'ritual_hugs_kisses',
        'Обнимашки и поцелуи',
        topHugsKisses.participantName,
        `${formatInt(topHugsKisses.count)} ${pluralize(topHugsKisses.count, 'раз', 'раза', 'раз')}`,
        'Даже через экран умудряется крепко обнять и отправить поцелуй.',
        `Сумма слов и фраз «целую», «чмок», «обнимаю», «обнимашки» и похожих. Порог: от ${MIN_RITUAL_HUGS_KISSES} у лидера.`,
        'coral',
      );
    } else {
      skipLove(
        'ritual_hugs_kisses',
        'Обнимашки и поцелуи',
        `Слов об объятиях и поцелуях меньше ${MIN_RITUAL_HUGS_KISSES} у лидера.`,
      );
    }

    // 7. Благодарности
    const thanksRitual = cs.rituals.find((r) => r.key === 'thanks');
    const topThanks = thanksRitual ? pickTopCoupleCount(thanksRitual.byParticipant) : null;
    if (topThanks && topThanks.count >= MIN_RITUAL_THANKS) {
      pushLove(
        'ritual_thanks',
        'Спасибо, что ты рядом',
        topThanks.participantName,
        `${formatInt(topThanks.count)} ${pluralize(topThanks.count, 'раз', 'раза', 'раз')}`,
        'Не забывает говорить «спасибо» за мелочи и большие поступки — от этого рядом особенно тепло.',
        `Количество слов благодарности («спасибо», «благодарю», «благодарен», «благодарна»). Порог: от ${MIN_RITUAL_THANKS} у лидера.`,
        'lime',
      );
    } else {
      skipLove(
        'ritual_thanks',
        'Спасибо, что ты рядом',
        `Слов благодарности встретилось меньше ${MIN_RITUAL_THANKS} у лидера.`,
      );
    }

    // 8. Инициатор разговоров
    const topStarter = pickTopCoupleCount(cs.initiative.conversationStarter);
    if (
      activeParticipantCount >= 2 &&
      topStarter &&
      topStarter.count >= MIN_CONVERSATION_STARTER
    ) {
      const share =
        cs.initiative.totalConversations > 0
          ? Math.round((topStarter.count / cs.initiative.totalConversations) * 100)
          : 0;
      pushLove(
        'conversation_starter',
        'Инициатор разговоров',
        topStarter.participantName,
        `${formatInt(topStarter.count)} ${pluralize(topStarter.count, 'разговор', 'разговора', 'разговоров')} (${share}%)`,
        'Чаще всех делает первый шаг и снова запускает разговор после перерыва в делах.',
        `Кто чаще начинает новый диалог после паузы от 1 часа (порог: от ${MIN_CONVERSATION_STARTER} разговоров и от 2 участников).`,
        'cobalt',
      );
    } else {
      skipLove(
        'conversation_starter',
        'Инициатор разговоров',
        activeParticipantCount < 2
          ? 'Нужно минимум 2 участника в чате.'
          : `В срезе меньше ${MIN_CONVERSATION_STARTER} новых разговоров после паузы от 1 часа.`,
      );
    }
  } else {
    skipLove('love_confessions', 'Главный по «люблю тебя»', 'Недостаточно данных для подсчёта.');
    skipLove('cute_words', 'Самый ласковый', 'Недостаточно данных для подсчёта.');
    skipLove('hearts_master', 'Мастер сердечек', 'Недостаточно данных для подсчёта.');
    skipLove('ritual_morning_night', 'Хранитель утра и снов', 'Недостаточно данных для подсчёта.');
    skipLove('ritual_miss_you', 'Скучает сильнее всех', 'Недостаточно данных для подсчёта.');
    skipLove('ritual_hugs_kisses', 'Обнимашки и поцелуи', 'Недостаточно данных для подсчёта.');
    skipLove('ritual_thanks', 'Спасибо, что ты рядом', 'Недостаточно данных для подсчёта.');
    skipLove('conversation_starter', 'Инициатор разговоров', 'Недостаточно данных для подсчёта.');
  }

  // --- 9–19. Уместные для диалога вдвоём номинации с романтическим тоном ---

  // 9. Кто первым пишет с утра
  if (activeParticipantCount >= 2 && ctx.activeDays >= MIN_ALARM_ACTIVE_DAYS) {
    const startsBySender = new Map<string, number>();
    for (const senderId of ctx.dayFirstSenderMap.values()) {
      startsBySender.set(senderId, (startsBySender.get(senderId) ?? 0) + 1);
    }

    let alarmSenderId = '';
    let alarmDays = 0;
    for (const [senderId, count] of startsBySender.entries()) {
      if (count > alarmDays) {
        alarmDays = count;
        alarmSenderId = senderId;
      }
    }

    if (alarmDays > 0) {
      const share = Math.round((alarmDays / ctx.activeDays) * 100);
      pushLove(
        'alarm_clock',
        'Кто первым пишет с утра',
        ctx.nameById.get(alarmSenderId) ?? 'Участник',
        `${formatInt(alarmDays)} ${pluralize(alarmDays, 'день', 'дня', 'дней')} из ${formatInt(ctx.activeDays)}`,
        `Открывает ваш день первым сообщением в ${share}% активных дней — главное утреннее уведомление.`,
        `Количество дней, когда первое сообщение дня принадлежит этому участнику (порог: от ${MIN_ALARM_ACTIVE_DAYS} активных дней и от 2 участников).`,
        'ink',
      );
    } else {
      skipLove(
        'alarm_clock',
        'Кто первым пишет с утра',
        `В выбранном периоде меньше ${MIN_ALARM_ACTIVE_DAYS} активных дней.`,
      );
    }
  } else {
    skipLove(
      'alarm_clock',
      'Кто первым пишет с утра',
      activeParticipantCount < 2
        ? 'Нужно минимум 2 участника в чате.'
        : `В выбранном периоде меньше ${MIN_ALARM_ACTIVE_DAYS} активных дней.`,
    );
  }

  // 10. Быстрее всех летит ответ
  const eligiblePingPong = ctx.participants
    .filter(
      (p) =>
        p.medianReplySec !== null &&
        p.replySampleSize >= MIN_REPLIES_FOR_PING_PONG,
    )
    .sort((a, b) => (a.medianReplySec ?? Infinity) - (b.medianReplySec ?? Infinity));

  if (eligiblePingPong.length >= 2) {
    const fastest = eligiblePingPong[0]!;
    pushLove(
      'ping_pong',
      'Быстрее всех летит ответ',
      fastest.name,
      `медиана ${formatDurationRu(fastest.medianReplySec ?? 0)}`,
      `Телефон почти не успевает погаснуть — учтено ${formatInt(fastest.replySampleSize)} быстрых ответов в ваших диалогах.`,
      `Наименьшее медианное время ответа другому участнику в пределах 6 часов (минимум ${MIN_REPLIES_FOR_PING_PONG} ответов и минимум 2 участника).`,
      'lime',
    );
  } else {
    skipLove(
      'ping_pong',
      'Быстрее всех летит ответ',
      `Нужно минимум 2 участника с ${MIN_REPLIES_FOR_PING_PONG}+ диалоговыми ответами в пределах 6 часов.`,
    );
  }

  // 11. Ночные разговоры до утра
  const topNight = findTopParticipant(ctx.stats, (p) => p.nightMessages);
  if (topNight && topNight.score >= MIN_NIGHT_MESSAGES) {
    const share =
      topNight.winner.messages > 0
        ? Math.round((topNight.score / topNight.winner.messages) * 100)
        : 0;
    pushLove(
      'night_watch',
      'Ночные разговоры до утра',
      topNight.winner.name,
      `${formatInt(topNight.score)} ${pluralize(topNight.score, 'сообщение', 'сообщения', 'сообщений')} (${share}%)`,
      'Когда город уже спит, именно от него(неё) прилетают самые тёплые полуночные сообщения.',
      `Максимум сообщений с 00:00 до 05:59 по времени экспорта (порог: от ${MIN_NIGHT_MESSAGES} ночных сообщений).`,
      'ink',
    );
  } else {
    skipLove(
      'night_watch',
      'Ночные разговоры до утра',
      `Слишком мало ночных сообщений с 00:00 до 05:59 (нужно минимум ${MIN_NIGHT_MESSAGES}).`,
    );
  }

  // 12. Письмо от всего сердца
  if (ctx.longestWallMsg && ctx.longestWallMsg.charLength >= MIN_WALL_CHARS) {
    const wallAuthor =
      ctx.nameById.get(ctx.longestWallMsg.senderId) ??
      ctx.longestWallMsg.senderName;
    const wallWords =
      ctx.longestWallMsg.text.replace(URL_STRIP_RE, ' ').match(WORD_TOKEN_RE)
        ?.length ?? 0;
    const quote = ctx.showQuotes
      ? sanitizeQuote(ctx.longestWallMsg.text, 160)
      : undefined;

    pushLove(
      'wall_of_text',
      'Письмо от всего сердца',
      wallAuthor,
      `${formatInt(ctx.longestWallMsg.charLength)} ${pluralize(ctx.longestWallMsg.charLength, 'символ', 'символа', 'символов')}`,
      `Самое длинное послание от ${formatDateRu(ctx.longestWallMsg.dateKey)} (${formatInt(wallWords)} ${pluralize(wallWords, 'слово', 'слова', 'слов')} в одном сообщении) — когда чувств и новостей слишком много для двух строк.`,
      `Самое длинное собственное сообщение без пересылок (порог: от ${MIN_WALL_CHARS} символов).`,
      'cobalt',
      quote,
    );
  } else {
    skipLove(
      'wall_of_text',
      'Письмо от всего сердца',
      `Нет собственных (непересланных) сообщений длиннее ${MIN_WALL_CHARS} символов.`,
    );
  }

  // 13. Снова рядом после паузы
  if (ctx.comebackMsg && ctx.longestPauseSec >= MIN_COMEBACK_PAUSE_SEC) {
    const comebackAuthor =
      ctx.nameById.get(ctx.comebackMsg.senderId) ?? ctx.comebackMsg.senderName;
    const quote = ctx.showQuotes
      ? sanitizeQuote(ctx.comebackMsg.text, 140)
      : undefined;

    pushLove(
      'comeback',
      'Снова рядом после паузы',
      comebackAuthor,
      `после паузы ${formatDurationRu(ctx.longestPauseSec)}`,
      `Пауза длилась с ${formatDateRu(ctx.longestPauseFrom)} до ${formatDateRu(ctx.longestPauseTo)} — именно это сообщение снова вернуло вас к разговору.`,
      'Автор первого сообщения после самой длинной паузы в переписке (порог: пауза от 24 часов).',
      'coral',
      quote,
    );
  } else {
    skipLove(
      'comeback',
      'Снова рядом после паузы',
      'В выбранном периоде не было пауз длиннее 24 часов.',
    );
  }

  // 14. А ты поел(а)?
  const topQuestions = findTopParticipant(ctx.stats, (p) => p.questionsCount);
  if (topQuestions && topQuestions.score >= MIN_QUESTIONS) {
    pushLove(
      'questions_master',
      'А ты поел(а)?',
      topQuestions.winner.name,
      `${formatInt(topQuestions.score)} ${pluralize(topQuestions.score, 'вопрос', 'вопроса', 'вопросов')}`,
      'Главный по заботливым вопросам и искреннему интересу к каждому твоему дню.',
      `Количество сообщений со знаком «?» (порог: от ${MIN_QUESTIONS} сообщений с вопросом).`,
      'lime',
    );
  } else {
    skipLove(
      'questions_master',
      'А ты поел(а)?',
      `Слишком мало сообщений с вопросительным знаком (нужно от ${MIN_QUESTIONS} у лидера).`,
    );
  }

  // 15. Любимый голос в наушниках
  const topVoiceCount = findTopParticipant(ctx.stats, (p) => p.voicesCount);
  if (topVoiceCount && topVoiceCount.score >= MIN_VOICES) {
    pushLove(
      'voice_count',
      'Любимый голос в наушниках',
      topVoiceCount.winner.name,
      `${formatInt(topVoiceCount.score)} ${pluralize(topVoiceCount.score, 'голосовое', 'голосовых', 'голосовых')}`,
      'Вместо сухих букв предпочитает дарить живые интонации — голос, который хочется переслушивать.',
      `Больше всего голосовых сообщений. Учитываем участников с ${MIN_VOICES} голосовыми и более.`,
      'cobalt',
    );
  } else {
    skipLove(
      'voice_count',
      'Любимый голос в наушниках',
      `В срезе мало голосовых сообщений (нужно минимум ${MIN_VOICES} у лидера).`,
    );
  }

  // 16. Подкаст для любимого человека
  const topVoiceDuration = findTopParticipant(ctx.stats, (p) => p.voiceTotalSec);
  if (topVoiceDuration && topVoiceDuration.score >= MIN_VOICE_DURATION_SEC) {
    const recSec = topVoiceDuration.winner.maxVoiceDurationSec;
    pushLove(
      'voice_longest',
      'Подкаст для любимого человека',
      topVoiceDuration.winner.name,
      recSec > 0
        ? `${formatDurationRu(topVoiceDuration.score)} (макс. ${formatDurationRu(recSec)})`
        : formatDurationRu(topVoiceDuration.score),
      'Надиктовал(а) столько тёплых историй, что хватит на целый личный подкаст перед сном.',
      'Складываем длительность всех голосовых каждого участника. Для номинации нужно хотя бы 2 минуты.',
      'ink',
    );
  } else {
    skipLove(
      'voice_longest',
      'Подкаст для любимого человека',
      'Суммарная длительность голосовых у лидера меньше 2 минут или данные отсутствуют.',
    );
  }

  // 17. Кружочек для любимого человека
  const topVideoNotes = findTopParticipant(ctx.stats, (p) => p.videoNotesCount);
  if (topVideoNotes && topVideoNotes.score >= MIN_VIDEO_NOTES) {
    pushLove(
      'video_notes',
      'Кружочек для любимого человека',
      topVideoNotes.winner.name,
      `${formatInt(topVideoNotes.score)} ${pluralize(topVideoNotes.score, 'кружочек', 'кружочка', 'кружочков')}`,
      'Лучший способ увидеть улыбку и оказаться рядом, даже когда между вами километры.',
      `Больше всего отправленных кружочков. Учитываем участников с ${MIN_VIDEO_NOTES} кружочками и более.`,
      'coral',
    );
  } else {
    skipLove(
      'video_notes',
      'Кружочек для любимого человека',
      `В срезе мало видеокружочков (нужно минимум ${MIN_VIDEO_NOTES} у лидера).`,
    );
  }

  // 18. Летописец наших моментов
  const topPhotos = findTopParticipant(ctx.stats, (p) => p.photosCount);
  if (topPhotos && topPhotos.score >= MIN_PHOTOS) {
    pushLove(
      'photo_master',
      'Летописец наших моментов',
      topPhotos.winner.name,
      `${formatInt(topPhotos.score)} ${pluralize(topPhotos.score, 'фото', 'фото', 'фото')}`,
      'Делится кусочками своего дня в кадрах — от утреннего кофе до красивого заката.',
      `Больше всего сообщений с фотографиями. Для номинации нужно хотя бы ${MIN_PHOTOS}.`,
      'lime',
    );
  } else {
    skipLove(
      'photo_master',
      'Летописец наших моментов',
      `Недостаточно фотографий в срезе (нужно минимум ${MIN_PHOTOS} у лидера).`,
    );
  }

  // 19. Поток мыслей и эмоций
  if (activeParticipantCount >= 2 && ctx.bestBurstLen >= MIN_BURST_LENGTH) {
    const burstWinner = ctx.nameById.get(ctx.bestBurstSenderId) ?? 'Участник';
    pushLove(
      'burst_king',
      'Поток мыслей и эмоций',
      burstWinner,
      `${formatInt(ctx.bestBurstLen)} ${pluralize(ctx.bestBurstLen, 'сообщение', 'сообщения', 'сообщений')} подряд`,
      `Когда хочется рассказать всё и сразу, не дожидаясь паузы (${formatDateRu(ctx.bestBurstDateKey)}).`,
      `Максимальная серия сообщений подряд от одного участника с паузой не более 10 минут (порог: от ${MIN_BURST_LENGTH} сообщений и от 2 участников).`,
      'coral',
    );
  } else {
    skipLove(
      'burst_king',
      'Поток мыслей и эмоций',
      activeParticipantCount < 2
        ? 'Для подсчёта серий между ответами нужно минимум 2 участника.'
        : `Не было серий длиннее ${MIN_BURST_LENGTH - 1} сообщений подряд.`,
    );
  }

  return { nominations, skippedNominations };
}

export function buildAllNominations(ctx: NominationBuildContext): {
  nominations: NominationCard[];
  skippedNominations: SkippedNomination[];
} {
  if (ctx.style === 'love') {
    return buildLoveNominations(ctx);
  }

  const groupStyle: GroupNominationStyle = ctx.style;
  const nominations: NominationCard[] = [];
  const skippedNominations: SkippedNomination[] = [];
  const activeParticipantCount = ctx.participants.length;

  const addNom = (
    id: string,
    titles: Record<GroupNominationStyle, string>,
    winnerName: string,
    metricValue: string,
    comment: string,
    formula: string,
    tone: NominationTone,
    quote?: string,
  ) => {
    nominations.push({
      id,
      title: pickStyleTitle(groupStyle, titles),
      winnerName,
      metricValue,
      comment,
      formula,
      tone,
      quote: quote || undefined,
    });
  };

  const skipNom = (
    id: string,
    titles: Record<GroupNominationStyle, string>,
    reason: string,
  ) => {
    skippedNominations.push({
      id,
      title: pickStyleTitle(groupStyle, titles),
      reason,
    });
  };

  // 1. Правки (edited)
  const editedTitles: Record<GroupNominationStyle, string> = {
    work: 'Редактор после дедлайна',
    family: 'Семь раз проверь',
    friends18: 'Мастер переобуваний',
  };
  const topEdited = findTopParticipant(ctx.stats, (p) => p.editedCount);
  if (topEdited && topEdited.score >= MIN_EDITED) {
    addNom(
      'edited_master',
      editedTitles,
      topEdited.winner.name,
      `${formatInt(topEdited.score)} ${pluralize(topEdited.score, 'правка', 'правки', 'правок')}`,
      'Отправил(а), подумал(а), переписал(а) — и сделал(а) вид, что так и было с самого начала.',
      `Больше всего отредактированных сообщений. Для номинации нужно хотя бы ${MIN_EDITED}.`,
      'cobalt',
    );
  } else {
    skipNom(
      'edited_master',
      editedTitles,
      `Недостаточно отредактированных сообщений в экспорте (нужно минимум ${MIN_EDITED} у лидера).`,
    );
  }

  // 2. Ответы на сообщения старше 24 ч
  const lateReplyTitles: Record<GroupNominationStyle, string> = {
    work: 'Возвращаюсь к треду',
    family: 'Вспомнил(а) через три дня',
    friends18: 'Привет из прошлого',
  };
  const topLateReply = findTopParticipant(ctx.stats, (p) => p.lateReplyCount);
  if (topLateReply && topLateReply.score >= MIN_LATE_REPLIES) {
    addNom(
      'late_reply',
      lateReplyTitles,
      topLateReply.winner.name,
      `${formatInt(topLateReply.score)} ${pluralize(topLateReply.score, 'ответ', 'ответа', 'ответов')} через 24+ ч`,
      'Пока все живут в сегодняшнем дне, он(а) всё ещё дорешивает вопрос с прошлой недели.',
      `Считаем ответы, отправленные спустя сутки или позже. Нужно хотя бы ${MIN_LATE_REPLIES} таких ответа.`,
      'coral',
    );
  } else {
    skipNom(
      'late_reply',
      lateReplyTitles,
      `Нужно хотя бы ${MIN_LATE_REPLIES} ответа, отправленных спустя сутки или позже.`,
    );
  }

  // 3. Макс. доля сообщений в будни 10:00–18:00
  const workdayTitles: Record<GroupNominationStyle, string> = {
    work: 'Вместо созвона',
    family: 'На связи с работы',
    friends18: 'Рабочий день? Не слышал(а)',
  };
  const workdayEligible = ctx.stats.filter((p) => p.messages >= MIN_WORKDAY_TOTAL);
  let workdayWinner: { p: ParticipantNominationStats; share: number } | null = null;
  for (const p of workdayEligible) {
    const share = Math.round((p.workdayMessages / p.messages) * 100);
    if (!workdayWinner || share > workdayWinner.share) {
      workdayWinner = { p, share };
    }
  }
  if (
    workdayEligible.length >= 2 &&
    workdayWinner &&
    workdayWinner.share >= MIN_WORKDAY_SHARE
  ) {
    addNom(
      'workday_share',
      workdayTitles,
      workdayWinner.p.name,
      `${workdayWinner.share}% в будни 10–18`,
      'Начальство думает, что это отчёт, а на деле идёт важнейшая дискуссия в Telegram.',
      `Наибольшая доля сообщений с пн по пт с 10:00 до 17:59 среди участников с ${MIN_WORKDAY_TOTAL}+ сообщениями (порог: от ${MIN_WORKDAY_SHARE}% и от 2 участников).`,
      'lime',
    );
  } else {
    skipNom(
      'workday_share',
      workdayTitles,
      `Нужно минимум 2 участника с ${MIN_WORKDAY_TOTAL}+ сообщениями и долей от ${MIN_WORKDAY_SHARE}% в будни 10:00–18:00.`,
    );
  }

  // 4. Чаще всех после его сообщения тишина >= 3 ч
  const silenceTitles: Record<GroupNominationStyle, string> = {
    work: 'Финализатор дискуссии',
    family: 'Сказал(а) как отрезал(а)',
    friends18: 'Сказал(а) как в лужу пёрнул(а)',
  };
  const topSilence = findTopParticipant(ctx.stats, (p) => p.silenceEnderCount);
  if (
    activeParticipantCount >= 2 &&
    topSilence &&
    topSilence.score >= MIN_SILENCE_ENDERS
  ) {
    addNom(
      'silence_ender',
      silenceTitles,
      topSilence.winner.name,
      `${formatInt(topSilence.score)} ${pluralize(topSilence.score, 'раз', 'раза', 'раз')} наступила тишина`,
      'После этой реплики чат стабильно уходит в тишину подумать о жизни.',
      `Сколько раз после сообщения участника в чате возникала пауза от 3 часов (порог: от ${MIN_SILENCE_ENDERS} раз и от 2 участников).`,
      'ink',
    );
  } else {
    skipNom(
      'silence_ender',
      silenceTitles,
      activeParticipantCount < 2
        ? 'Нужно минимум 2 участника в чате.'
        : `Недостаточно эпизодов с паузой от 3 часов после сообщения (нужно от ${MIN_SILENCE_ENDERS}).`,
    );
  }

  // 5. Больше всего видеокружочков
  const videoNoteTitles: Record<GroupNominationStyle, string> = {
    work: 'Репортаж с места событий',
    family: 'Домашний видеоблог',
    friends18: 'В эфире из маршрутки',
  };
  const topVideoNotes = findTopParticipant(ctx.stats, (p) => p.videoNotesCount);
  if (topVideoNotes && topVideoNotes.score >= MIN_VIDEO_NOTES) {
    addNom(
      'video_notes',
      videoNoteTitles,
      topVideoNotes.winner.name,
      `${formatInt(topVideoNotes.score)} ${pluralize(topVideoNotes.score, 'кружочек', 'кружочка', 'кружочков')}`,
      'Зачем писать две строчки, если можно снять вертикальное кино на ходу.',
      `Больше всего отправленных кружочков. Учитываем участников с ${MIN_VIDEO_NOTES} кружочками и более.`,
      'coral',
    );
  } else {
    skipNom(
      'video_notes',
      videoNoteTitles,
      `В срезе мало видеокружочков (нужно минимум ${MIN_VIDEO_NOTES} у лидера).`,
    );
  }

  // 6. Больше всего голосовых (шт.)
  const voiceCountTitles: Record<GroupNominationStyle, string> = {
    work: 'Вместо текста — голос',
    family: 'Голос семьи',
    friends18: 'Рабочий рот',
  };
  const topVoiceCount = findTopParticipant(ctx.stats, (p) => p.voicesCount);
  if (topVoiceCount && topVoiceCount.score >= MIN_VOICES) {
    addNom(
      'voice_count',
      voiceCountTitles,
      topVoiceCount.winner.name,
      `${formatInt(topVoiceCount.score)} ${pluralize(topVoiceCount.score, 'голосовое', 'голосовых', 'голосовых')}`,
      'Клавиатура в этом телефоне используется исключительно для красоты.',
      `Больше всего голосовых сообщений. Учитываем участников с ${MIN_VOICES} голосовыми и более.`,
      'cobalt',
    );
  } else {
    skipNom(
      'voice_count',
      voiceCountTitles,
      `В срезе мало голосовых сообщений (нужно минимум ${MIN_VOICES} у лидера).`,
    );
  }

  // 7. Самые длинные голосовые (сумма + макс duration_seconds)
  const voiceLongestTitles: Record<GroupNominationStyle, string> = {
    work: 'Аудиосозвон на одного',
    family: 'Семейное радио',
    friends18: 'Слушать только на x2',
  };
  const topVoiceDuration = findTopParticipant(ctx.stats, (p) => p.voiceTotalSec);
  if (topVoiceDuration && topVoiceDuration.score >= MIN_VOICE_DURATION_SEC) {
    const recSec = topVoiceDuration.winner.maxVoiceDurationSec;
    addNom(
      'voice_longest',
      voiceLongestTitles,
      topVoiceDuration.winner.name,
      recSec > 0
        ? `${formatDurationRu(topVoiceDuration.score)} (макс. ${formatDurationRu(recSec)})`
        : formatDurationRu(topVoiceDuration.score),
      'Надиктовал(а) столько, что на x1 это уже полноценный выпуск подкаста.',
      'Складываем длительность всех голосовых каждого участника. Для номинации нужно хотя бы 2 минуты.',
      'ink',
    );
  } else {
    skipNom(
      'voice_longest',
      voiceLongestTitles,
      'Суммарная длительность голосовых у лидера меньше 2 минут или данные отсутствуют.',
    );
  }

  // 8. Больше всего вопросов с ?
  const questionsTitles: Record<GroupNominationStyle, string> = {
    work: 'Аудитор задач',
    family: 'Почемучка года',
    friends18: 'Помощник прокурора',
  };
  const topQuestions = findTopParticipant(ctx.stats, (p) => p.questionsCount);
  if (topQuestions && topQuestions.score >= MIN_QUESTIONS) {
    addNom(
      'questions_master',
      questionsTitles,
      topQuestions.winner.name,
      `${formatInt(topQuestions.score)} ${pluralize(topQuestions.score, 'вопрос', 'вопроса', 'вопросов')}`,
      'Ни одна история в этом чате не пройдёт без допроса с уточняющими деталями.',
      `Количество сообщений со знаком «?» (порог: от ${MIN_QUESTIONS} сообщений с вопросом).`,
      'lime',
    );
  } else {
    skipNom(
      'questions_master',
      questionsTitles,
      `Слишком мало сообщений с вопросительным знаком (нужно от ${MIN_QUESTIONS} у лидера).`,
    );
  }

  // 9. Участвует в макс. числе обсуждений (сессий)
  const sessionTitles: Record<GroupNominationStyle, string> = {
    work: 'В каждом треде',
    family: 'Душа компании',
    friends18: 'Эксперт «Пусть говорят»',
  };
  const topSessions = findTopParticipant(ctx.stats, (p) => p.sessionCount);
  if (
    activeParticipantCount >= 2 &&
    topSessions &&
    topSessions.score >= MIN_SESSIONS
  ) {
    addNom(
      'session_participant',
      sessionTitles,
      topSessions.winner.name,
      `${formatInt(topSessions.score)} ${pluralize(topSessions.score, 'обсуждение', 'обсуждения', 'обсуждений')}`,
      'Какая бы тема ни всплыла — экспертное мнение уже в студии.',
      `Считаем обсуждения с двумя и более участниками и паузами до 30 минут. Нужно хотя бы ${MIN_SESSIONS} обсуждений.`,
      'cobalt',
    );
  } else {
    skipNom(
      'session_participant',
      sessionTitles,
      activeParticipantCount < 2
        ? 'Нужно минимум 2 участника для подсчёта совместных обсуждений.'
        : `Недостаточно общих диалоговых сессий (нужно минимум ${MIN_SESSIONS}).`,
    );
  }

  // 10. Самые длинные паузы между своими сообщениями (при >= 10 сообщ.)
  const silentObserverTitles: Record<GroupNominationStyle, string> = {
    work: 'В режиме «не беспокоить»',
    family: 'Тихий наблюдатель',
    friends18: 'Просили подслушать, а получилось подглядеть',
  };
  const pauseEligible = ctx.stats.filter((p) => p.messages >= MIN_OWN_PAUSE_MESSAGES);
  const topOwnPause = findTopParticipant(pauseEligible, (p) => p.maxOwnPauseSec);
  if (
    pauseEligible.length >= 2 &&
    topOwnPause &&
    topOwnPause.score >= MIN_OWN_PAUSE_SEC
  ) {
    addNom(
      'silent_observer',
      silentObserverTitles,
      topOwnPause.winner.name,
      `молчал(а) ${formatDurationRu(topOwnPause.score)}`,
      'Читает всё молча неделями, а потом внезапно подаёт знак, что всё ещё среди нас.',
      `Максимальный перерыв между собственными сообщениями участника (учитываются участники с ${MIN_OWN_PAUSE_MESSAGES}+ сообщениями; порог: пауза от 3 дней).`,
      'ink',
    );
  } else {
    skipNom(
      'silent_observer',
      silentObserverTitles,
      `Нужно минимум 2 участника с ${MIN_OWN_PAUSE_MESSAGES}+ сообщениями и личной паузой от 3 дней.`,
    );
  }

  // 11. Больше всех текстовых сообщений
  const textKingTitles: Record<GroupNominationStyle, string> = {
    work: 'Главный стенографист',
    family: 'Главный рассказчик',
    friends18: 'Рабочие пальчики',
  };
  const topTextMsgs = findTopParticipant(ctx.stats, (p) => p.textMessages);
  if (topTextMsgs && topTextMsgs.score >= MIN_TEXT_MESSAGES) {
    addNom(
      'text_messages_king',
      textKingTitles,
      topTextMsgs.winner.name,
      `${formatInt(topTextMsgs.score)} ${pluralize(topTextMsgs.score, 'сообщение', 'сообщения', 'сообщений')}`,
      'Экран смартфона в этом году официально попросил отпуск.',
      `Количество сообщений с непустым текстом (порог: от ${MIN_TEXT_MESSAGES} текстовых сообщений).`,
      'cobalt',
    );
  } else {
    skipNom(
      'text_messages_king',
      textKingTitles,
      `Недостаточно текстовых сообщений в срезе (нужно минимум ${MIN_TEXT_MESSAGES}).`,
    );
  }

  // 12. Словарь мата (только Друзья 18+) / Вежливые слова (Коллеги, Семья)
  const toneTitles: Record<GroupNominationStyle, string> = {
    work: 'Мастер делового тона',
    family: 'Хранитель доброты',
    friends18: 'Сенсей русскоматерного',
  };
  if (ctx.style === 'friends18') {
    const topProfanity = findTopParticipant(ctx.stats, (p) => p.profanityCount);
    if (topProfanity && topProfanity.score >= MIN_TONE_LEXICON) {
      addNom(
        'tone_lexicon',
        toneTitles,
        topProfanity.winner.name,
        `${formatInt(topProfanity.score)} ${pluralize(topProfanity.score, 'экспрессивное слово', 'экспрессивных слова', 'экспрессивных слов')}`,
        'Богатство русского языка раскрыто на полную катушку — словарям есть чему поучиться.',
        `Локальный подсчёт экспрессивных слов из закрытого списка без вывода самих слов (порог: от ${MIN_TONE_LEXICON}).`,
        'coral',
      );
    } else {
      skipNom(
        'tone_lexicon',
        toneTitles,
        `Лексика для режима «Друзья 18+» почти не встречалась (порог: от ${MIN_TONE_LEXICON} слов).`,
      );
    }
  } else {
    const topPolite = findTopParticipant(ctx.stats, (p) => p.politeCount);
    if (topPolite && topPolite.score >= MIN_TONE_LEXICON) {
      addNom(
        'tone_lexicon',
        toneTitles,
        topPolite.winner.name,
        `${formatInt(topPolite.score)} ${pluralize(topPolite.score, 'тёплое слово', 'тёплых слова', 'тёплых слов')}`,
        'Главный источник вежливости и тёплых слов в этой переписке.',
        `Подсчёт вежливых и поддерживающих слов («спасибо», «пожалуйста», «доброе» и др.; порог: от ${MIN_TONE_LEXICON}).`,
        'lime',
      );
    } else {
      skipNom(
        'tone_lexicon',
        toneTitles,
        `Вежливых слов-маркеров встретилось меньше ${MIN_TONE_LEXICON} раз у лидера.`,
      );
    }
  }

  // 13. Пересылки + GIF + стикеры
  const memeTitles: Record<GroupNominationStyle, string> = {
    work: 'Поставщик пятничных гифок',
    family: 'Мастер открыток и картинок',
    friends18: 'Мемолог года',
  };
  const topMeme = findTopParticipant(ctx.stats, (p) => p.memeForwardedCount);
  if (topMeme && topMeme.score >= MIN_MEME_FORWARDED) {
    addNom(
      'meme_supplier',
      memeTitles,
      topMeme.winner.name,
      `${formatInt(topMeme.score)} ${pluralize(topMeme.score, 'штука', 'штуки', 'штук')}`,
      'Лента новостей и мемов могла бы закрываться — всё лучшее всё равно принесут сюда.',
      `Считаем пересланные сообщения, гифки и стикеры. Нужно хотя бы ${MIN_MEME_FORWARDED} таких сообщений.`,
      'coral',
    );
  } else {
    skipNom(
      'meme_supplier',
      memeTitles,
      `Слишком мало пересылок, GIF и стикеров (нужно минимум ${MIN_MEME_FORWARDED} у лидера).`,
    );
  }

  // 14. Ночные сообщения (00:00–05:59)
  const nightTitles: Record<GroupNominationStyle, string> = {
    work: 'Ночная смена',
    family: 'Полуночник семьи',
    friends18: 'Ночной дозор',
  };
  const topNight = findTopParticipant(ctx.stats, (p) => p.nightMessages);
  if (topNight && topNight.score >= MIN_NIGHT_MESSAGES) {
    const share =
      topNight.winner.messages > 0
        ? Math.round((topNight.score / topNight.winner.messages) * 100)
        : 0;
    addNom(
      'night_watch',
      nightTitles,
      topNight.winner.name,
      `${formatInt(topNight.score)} ${pluralize(topNight.score, 'сообщение', 'сообщения', 'сообщений')} (${share}%)`,
      'Город засыпает, а в чате начинается ночная смена.',
      `Максимум сообщений с 00:00 до 05:59 по времени экспорта (порог: от ${MIN_NIGHT_MESSAGES} ночных сообщений).`,
      'ink',
    );
  } else {
    skipNom(
      'night_watch',
      nightTitles,
      `Слишком мало ночных сообщений с 00:00 до 05:59 (нужно минимум ${MIN_NIGHT_MESSAGES}).`,
    );
  }

  // 15. Короткие ответы <= 10 символов
  const shortTitles: Record<GroupNominationStyle, string> = {
    work: 'Коротко и по делу',
    family: 'Краткость — сестра таланта',
    friends18: 'Экономит буквы на чёрный день',
  };
  const topShort = findTopParticipant(ctx.stats, (p) => p.shortRepliesCount);
  if (topShort && topShort.score >= MIN_SHORT_REPLIES) {
    addNom(
      'short_replies',
      shortTitles,
      topShort.winner.name,
      `${formatInt(topShort.score)} ${pluralize(topShort.score, 'короткий ответ', 'коротких ответа', 'коротких ответов')}`,
      'На любой пожар в чате отвечает так лаконично, будто платит за каждую букву.',
      `Текстовые сообщения длиной 1–10 символов без ссылок и медиавложений (порог: от ${MIN_SHORT_REPLIES}).`,
      'lime',
    );
  } else {
    skipNom(
      'short_replies',
      shortTitles,
      `Недостаточно коротких реплик длиной до 10 символов (нужно минимум ${MIN_SHORT_REPLIES}).`,
    );
  }

  // 16. Рекорд сообщений за 1 календарный день
  const dailyRecordTitles: Record<GroupNominationStyle, string> = {
    work: 'Герой дедлайна',
    family: 'День больших новостей',
    friends18: 'Спринтер чата',
  };
  const topDailyRecord = findTopParticipant(ctx.stats, (p) => p.maxDailyCount);
  if (topDailyRecord && topDailyRecord.score >= MIN_DAILY_RECORD) {
    addNom(
      'daily_record',
      dailyRecordTitles,
      topDailyRecord.winner.name,
      `${formatInt(topDailyRecord.score)} за ${formatDateRu(topDailyRecord.winner.maxDailyDateKey)}`,
      'А мне сегодня заплатят? За одни сутки выдана полноценная рабочая смена в чате.',
      `Максимум сообщений одного участника за 1 календарный день (порог: от ${MIN_DAILY_RECORD} сообщений).`,
      'coral',
    );
  } else {
    skipNom(
      'daily_record',
      dailyRecordTitles,
      `Никто из участников не набирал ${MIN_DAILY_RECORD}+ сообщений за одни сутки.`,
    );
  }

  // 17. Больше всего уникальных активных дней
  const activeDaysTitles: Record<GroupNominationStyle, string> = {
    work: 'Стабильный аптайм',
    family: 'Каждый день на связи',
    friends18: ctx.anonymizeNames
      ? 'Прописка в этом чате'
      : `Прописка: «${ctx.displayChatName}»`,
  };
  const topActiveDays = findTopParticipant(ctx.stats, (p) => p.activeDaysCount);
  if (topActiveDays && topActiveDays.score >= MIN_ACTIVE_DAYS_KING) {
    addNom(
      'active_days_king',
      activeDaysTitles,
      topActiveDays.winner.name,
      `${formatInt(topActiveDays.score)} ${pluralize(topActiveDays.score, 'день', 'дня', 'дней')} в чате`,
      'Почта, коммуналка и регистрация уже давно приходят прямо в этот чат.',
      `Количество уникальных календарных дней с хотя бы одним сообщением участника (порог: от ${MIN_ACTIVE_DAYS_KING} дней).`,
      'ink',
    );
  } else {
    skipNom(
      'active_days_king',
      activeDaysTitles,
      `Слишком короткий период — меньше ${MIN_ACTIVE_DAYS_KING} активных дней у лидера.`,
    );
  }

  // 18. Файлы и ссылки (file + URL)
  const filesLinksTitles: Record<GroupNominationStyle, string> = {
    work: 'Архивариус базы знаний',
    family: 'Хранитель рецептов и ссылок',
    friends18: 'Достал(а) из шкафа',
  };
  const topFilesLinks = findTopParticipant(
    ctx.stats,
    (p) => p.filesCount + p.linksCount,
  );
  if (topFilesLinks && topFilesLinks.score >= MIN_FILES_AND_LINKS) {
    const totalPool = ctx.totalLinks + ctx.totalFiles;
    const share =
      totalPool > 0 ? Math.round((topFilesLinks.score / totalPool) * 100) : 100;
    addNom(
      'files_and_links',
      filesLinksTitles,
      topFilesLinks.winner.name,
      `${formatInt(topFilesLinks.score)} (${share}% чата)`,
      'На любой запрос всегда припасена ссылка, файл или редкая находка.',
      `Считаем отправленные файлы и ссылки вместе. Нужно хотя бы ${MIN_FILES_AND_LINKS} в сумме.`,
      'cobalt',
    );
  } else {
    skipNom(
      'files_and_links',
      filesLinksTitles,
      `В экспорте слишком мало файлов и ссылок (нужно минимум ${MIN_FILES_AND_LINKS} у лидера).`,
    );
  }

  // 19. Больше всего фото (photo)
  const photoTitles: Record<GroupNominationStyle, string> = {
    work: 'Мастер скриншотов',
    family: 'Семейный фотограф',
    friends18: 'Папарацци года',
  };
  const topPhotos = findTopParticipant(ctx.stats, (p) => p.photosCount);
  if (topPhotos && topPhotos.score >= MIN_PHOTOS) {
    addNom(
      'photo_master',
      photoTitles,
      topPhotos.winner.name,
      `${formatInt(topPhotos.score)} ${pluralize(topPhotos.score, 'фото', 'фото', 'фото')}`,
      'Если события нет на фотке в этом чате — значит, его вообще не было.',
      `Больше всего сообщений с фотографиями. Для номинации нужно хотя бы ${MIN_PHOTOS}.`,
      'lime',
    );
  } else {
    skipNom(
      'photo_master',
      photoTitles,
      `Недостаточно фотографий в срезе (нужно минимум ${MIN_PHOTOS} у лидера).`,
    );
  }

  // 20. Больше всего видео (video_file + кружочки)
  const videoTitles: Record<GroupNominationStyle, string> = {
    work: 'Демо-оператор',
    family: 'Оператор праздников',
    friends18: 'Режиссёр без бюджета',
  };
  const topVideos = findTopParticipant(
    ctx.stats,
    (p) => p.videoFilesCount + p.videoNotesCount,
  );
  if (topVideos && topVideos.score >= MIN_VIDEOS) {
    addNom(
      'video_master',
      videoTitles,
      topVideos.winner.name,
      `${formatInt(topVideos.score)} ${pluralize(topVideos.score, 'видео', 'видео', 'видео')}`,
      'Снял(а) столько материала, что пора подаваться на фестиваль мобильного кино.',
      `Считаем видео и кружочки вместе. Нужно хотя бы ${MIN_VIDEOS} в сумме.`,
      'coral',
    );
  } else {
    skipNom(
      'video_master',
      videoTitles,
      `В срезе мало видео и кружочков (нужно минимум ${MIN_VIDEOS} у лидера).`,
    );
  }

  // --- Дополнительные непересекающиеся номинации из базового набора ---

  // 21. Стена текста
  const wallTitles: Record<GroupNominationStyle, string> = {
    work: 'Стена текста',
    family: 'Стена текста',
    friends18: 'Стена текста',
  };
  if (ctx.longestWallMsg && ctx.longestWallMsg.charLength >= MIN_WALL_CHARS) {
    const wallAuthor =
      ctx.nameById.get(ctx.longestWallMsg.senderId) ??
      ctx.longestWallMsg.senderName;
    const wallWords =
      ctx.longestWallMsg.text.replace(URL_STRIP_RE, ' ').match(WORD_TOKEN_RE)
        ?.length ?? 0;
    const quote = ctx.showQuotes
      ? sanitizeQuote(ctx.longestWallMsg.text, 160)
      : undefined;

    nominations.push({
      id: 'wall_of_text',
      title: pickStyleTitle(groupStyle, wallTitles),
      winnerName: wallAuthor,
      metricValue: `${formatInt(ctx.longestWallMsg.charLength)} ${pluralize(ctx.longestWallMsg.charLength, 'символ', 'символа', 'символов')}`,
      comment: `Монументальное послание от ${formatDateRu(ctx.longestWallMsg.dateKey)} (${formatInt(wallWords)} ${pluralize(wallWords, 'слово', 'слова', 'слов')} в одном сообщении).`,
      formula: `Самое длинное собственное сообщение без пересылок (порог: от ${MIN_WALL_CHARS} символов).`,
      tone: 'cobalt',
      quote: quote || undefined,
    });
  } else {
    skippedNominations.push({
      id: 'wall_of_text',
      title: pickStyleTitle(groupStyle, wallTitles),
      reason: `Нет собственных (непересланных) сообщений длиннее ${MIN_WALL_CHARS} символов.`,
    });
  }

  // 22. Возвращение года
  const comebackTitles: Record<GroupNominationStyle, string> = {
    work: 'Возвращение года',
    family: 'Возвращение года',
    friends18: 'Возвращение года',
  };
  if (ctx.comebackMsg && ctx.longestPauseSec >= MIN_COMEBACK_PAUSE_SEC) {
    const comebackAuthor =
      ctx.nameById.get(ctx.comebackMsg.senderId) ?? ctx.comebackMsg.senderName;
    const quote = ctx.showQuotes
      ? sanitizeQuote(ctx.comebackMsg.text, 140)
      : undefined;

    nominations.push({
      id: 'comeback',
      title: pickStyleTitle(groupStyle, comebackTitles),
      winnerName: comebackAuthor,
      metricValue: `после паузы ${formatDurationRu(ctx.longestPauseSec)}`,
      comment: `Тишина длилась с ${formatDateRu(ctx.longestPauseFrom)} до ${formatDateRu(ctx.longestPauseTo)} — именно этим сообщением чат снова ожил.`,
      formula:
        'Автор первого сообщения после самой длинной паузы в переписке (порог: пауза от 24 часов).',
      tone: 'coral',
      quote: quote || undefined,
    });
  } else {
    skippedNominations.push({
      id: 'comeback',
      title: pickStyleTitle(groupStyle, comebackTitles),
      reason: 'В выбранном периоде не было пауз длиннее 24 часов.',
    });
  }

  // 23. Чатовый пинг-понг
  const pingPongTitles: Record<GroupNominationStyle, string> = {
    work: 'Чатовый пинг-понг',
    family: 'Чатовый пинг-понг',
    friends18: 'Чатовый пинг-понг',
  };
  const eligiblePingPong = ctx.participants
    .filter(
      (p) =>
        p.medianReplySec !== null &&
        p.replySampleSize >= MIN_REPLIES_FOR_PING_PONG,
    )
    .sort((a, b) => (a.medianReplySec ?? Infinity) - (b.medianReplySec ?? Infinity));

  if (eligiblePingPong.length >= 2) {
    const fastest = eligiblePingPong[0]!;
    nominations.push({
      id: 'ping_pong',
      title: pickStyleTitle(groupStyle, pingPongTitles),
      winnerName: fastest.name,
      metricValue: `медиана ${formatDurationRu(fastest.medianReplySec ?? 0)}`,
      comment: `Мяч не успевает коснуться стола — учтено ${formatInt(fastest.replySampleSize)} быстрых ответов в диалогах.`,
      formula: `Наименьшее медианное время ответа другому участнику в пределах 6 часов (минимум ${MIN_REPLIES_FOR_PING_PONG} ответов и минимум 2 участника).`,
      tone: 'lime',
    });
  } else {
    skippedNominations.push({
      id: 'ping_pong',
      title: pickStyleTitle(groupStyle, pingPongTitles),
      reason: `Нужно минимум 2 участника с ${MIN_REPLIES_FOR_PING_PONG}+ диалоговыми ответами в пределах 6 часов.`,
    });
  }

  // 24. Слово-паразит года
  const fillerTitles: Record<GroupNominationStyle, string> = {
    work: 'Слово-паразит года',
    family: 'Слово-паразит года',
    friends18: 'Слово-паразит года',
  };
  let topFiller: { word: string; count: number } | null = null;
  for (const [word, count] of ctx.fillerCounts.entries()) {
    if (!topFiller || count > topFiller.count) {
      topFiller = { word, count };
    }
  }
  if (topFiller && topFiller.count >= MIN_FILLER_COUNT) {
    let topFillerUser = 'Весь чат';
    let topFillerUserCount = 0;
    const perUser = ctx.fillerBySender.get(topFiller.word);
    if (perUser && activeParticipantCount >= 2) {
      for (const [senderId, cnt] of perUser.entries()) {
        if (cnt > topFillerUserCount) {
          topFillerUserCount = cnt;
          topFillerUser = ctx.nameById.get(senderId) ?? 'Участник';
        }
      }
    }

    nominations.push({
      id: 'filler_word',
      title: pickStyleTitle(groupStyle, fillerTitles),
      winnerName: `«${topFiller.word}»`,
      metricValue: `${formatInt(topFiller.count)} ${pluralize(topFiller.count, 'упоминание', 'упоминания', 'упоминаний')}`,
      comment:
        activeParticipantCount >= 2 && topFillerUserCount > 0
          ? `Чаще всех это слово повторял(а) ${topFillerUser} (${formatInt(topFillerUserCount)} раз).`
          : 'Надёжная связка, на которой держался ритм переписки.',
      formula: `Самое частое разговорное слово-маркер из встроенного словаря (порог: от ${MIN_FILLER_COUNT} упоминаний).`,
      tone: 'lime',
    });
  } else {
    skippedNominations.push({
      id: 'filler_word',
      title: pickStyleTitle(groupStyle, fillerTitles),
      reason: `Слова из разговорного словаря встречались реже ${MIN_FILLER_COUNT} раз.`,
    });
  }

  // 25. Три сообщения — и понеслось
  const burstTitles: Record<GroupNominationStyle, string> = {
    work: 'Три сообщения — и понеслось',
    family: 'Три сообщения — и понеслось',
    friends18: 'Три сообщения — и понеслось',
  };
  if (activeParticipantCount >= 2 && ctx.bestBurstLen >= MIN_BURST_LENGTH) {
    const burstWinner = ctx.nameById.get(ctx.bestBurstSenderId) ?? 'Участник';
    nominations.push({
      id: 'burst_king',
      title: pickStyleTitle(groupStyle, burstTitles),
      winnerName: burstWinner,
      metricValue: `${formatInt(ctx.bestBurstLen)} ${pluralize(ctx.bestBurstLen, 'сообщение', 'сообщения', 'сообщений')} подряд`,
      comment: `Мысль приходила порциями без паузы на передышку (${formatDateRu(ctx.bestBurstDateKey)}).`,
      formula: `Максимальная серия сообщений подряд от одного участника с паузой не более 10 минут (порог: от ${MIN_BURST_LENGTH} сообщений и от 2 участников).`,
      tone: 'coral',
    });
  } else {
    skippedNominations.push({
      id: 'burst_king',
      title: pickStyleTitle(groupStyle, burstTitles),
      reason:
        activeParticipantCount < 2
          ? 'Для подсчёта серий между ответами нужно минимум 2 участника.'
          : `Не было серий длиннее ${MIN_BURST_LENGTH - 1} сообщений подряд.`,
    });
  }

  // 26. Главный будильник
  const alarmTitles: Record<GroupNominationStyle, string> = {
    work: 'Главный будильник',
    family: 'Главный будильник',
    friends18: 'Главный будильник',
  };
  if (activeParticipantCount >= 2 && ctx.activeDays >= MIN_ALARM_ACTIVE_DAYS) {
    const startsBySender = new Map<string, number>();
    for (const senderId of ctx.dayFirstSenderMap.values()) {
      startsBySender.set(senderId, (startsBySender.get(senderId) ?? 0) + 1);
    }

    let alarmSenderId = '';
    let alarmDays = 0;
    for (const [senderId, count] of startsBySender.entries()) {
      if (count > alarmDays) {
        alarmDays = count;
        alarmSenderId = senderId;
      }
    }

    if (alarmDays > 0) {
      const share = Math.round((alarmDays / ctx.activeDays) * 100);
      nominations.push({
        id: 'alarm_clock',
        title: pickStyleTitle(groupStyle, alarmTitles),
        winnerName: ctx.nameById.get(alarmSenderId) ?? 'Участник',
        metricValue: `${formatInt(alarmDays)} ${pluralize(alarmDays, 'день', 'дня', 'дней')} из ${formatInt(ctx.activeDays)}`,
        comment: `Открывает переписку дня в ${share}% активных дней — пока остальные только раскачиваются.`,
        formula: `Количество дней, когда первое сообщение дня принадлежит этому участнику (порог: от ${MIN_ALARM_ACTIVE_DAYS} активных дней и от 2 участников).`,
        tone: 'ink',
      });
    }
  } else {
    skippedNominations.push({
      id: 'alarm_clock',
      title: pickStyleTitle(groupStyle, alarmTitles),
      reason:
        activeParticipantCount < 2
          ? 'Нужно минимум 2 участника в чате.'
          : `В выбранном периоде меньше ${MIN_ALARM_ACTIVE_DAYS} активных дней.`,
    });
  }

  return { nominations, skippedNominations };
}
