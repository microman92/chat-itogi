import type { ParticipantExtraAccumulator } from './insights';
import { stemRu } from './stemmer';
import { FILLER_WORDS } from './stopwords';
import type {
  CoupleCuteParticipant,
  CoupleParticipantCount,
  CoupleRitualKey,
  CoupleRitualStat,
  CoupleSharedWord,
  CoupleStats,
  CoupleSynchrony,
  CoupleTendernessItem,
  EmojiStat,
  NormalizedMessage,
  ParticipantMetrics,
  WordStat,
} from '../types/telegram';

const URL_STRIP_RE = /(?:https?:\/\/|www\.)\S+/gi;
const SENTENCE_SPLIT_RE = /(?<=[.!?;\n…])/u;
const WORD_ALL_RE = /\p{L}+/gu;
const EMOJI_RE =
  /\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*/gu;

const LOVE_VERBS = new Set(['люблю', 'обожаю']);
const LOVE_OBJECTS = new Set(['тебя', 'тя']);
const LOVE_FREE_WORDS = new Set([
  'я',
  'тоже',
  'и',
  'тебя',
  'тя',
  'очень',
  'сильно',
  'так',
  'безумно',
  'больше',
  'всех',
  'на',
  'свете',
  'всего',
  'сердца',
  'жизни',
  'оч',
  'да',
  'ну',
  'а',
  'еще',
  'сильнее',
  'бесконечно',
  'до',
  'луны',
  'обратно',
  'навсегда',
  'всегда',
  'тож',
  'тожи',
  'ты',
  'знаешь',
  'же',
  'вот',
  'как',
  'мой',
  'моя',
  'солнце',
  'зай',
  'котик',
  'малыш',
  'люблю',
  'обожаю',
]);
const NEGATIONS = new Set(['не', 'нет', 'никогда', 'ни']);
const LOVE_OTHER_OBJECT = new Set([
  'его',
  'ее',
  'их',
  'маму',
  'папу',
  'родителей',
  'брата',
  'сестру',
  'кота',
  'собаку',
  'это',
  'эту',
  'этот',
  'эти',
  'такое',
  'такие',
  'так',
  'как',
  'что',
  'чтоб',
  'чтобы',
  'тот',
  'ту',
  'то',
  'те',
  'твою',
  'твоего',
  'твой',
  'твои',
  'себя',
  'всех',
  'вас',
]);
const LOVE_PHRASE_RE =
  /(?<![а-яa-z])(влюблен[а-я]* в тебя|влюбилась в тебя|влюбился в тебя|без ума от тебя)(?![а-яa-z])/u;
const LOVE_PHRASE_NEG_RE = /(?<![а-яa-z])не (влюбл|без ума)/u;
const LOVE_EN_RE =
  /(?<![a-z'])(?:i\s+)?(?:(don'?t|do not|never)\s+)?(?:love|luv)\s+(?:you|u|ya)(?![a-z])|(?<![a-z])(ily|ilu|ilysm)(?![a-z])/giu;

const L = '[а-яa-z]';
const CUTE_WORD_PATTERNS: ReadonlyArray<[string, RegExp]> = [
  [
    'котик',
    new RegExp(
      `^(?:кот(ик|ичек|ичка|еночек|енок|ька|ейка)${L}*|котя|коть|кошеч${L}*|кис(онька|уля|ка|ик|онок)${L}*|киса|кису|кисе|кисуль${L}*)$`,
      'u',
    ),
  ],
  [
    'зайка',
    new RegExp(
      `^(?:зай(ка|чик|чонок|ушка|ец|ченок|ки|ку|ке|кой|чику|чика)${L}*|зая|заюш${L}*|заинь${L}*|зайч${L}*)$`,
      'u',
    ),
  ],
  ['солнышко', new RegExp(`^солныш${L}*$`, 'u')],
  ['малыш', new RegExp(`^малыш${L}*$`, 'u')],
  [
    'любимый',
    new RegExp(
      `^(?:любим(ый|ая|ое|ка|ки|ую|ого|ой|ому|ым|чик|ушка|еньк)${L}*|любимк${L}*)$`,
      'u',
    ),
  ],
  [
    'родной',
    new RegExp(
      `^родн(ой|ая|ую|ого|ульк|енький|енькая|уля|уль)${L}*$`,
      'u',
    ),
  ],
  [
    'милый',
    new RegExp(
      `^(?:мил(ый|ая|ашка|аш|ую|ого|енький|енькая)${L}*|милашк${L}*)$`,
      'u',
    ),
  ],
  [
    'пупсик',
    new RegExp(`^(?:пупс${L}*|пусик${L}*|пусь${L}*|пуся|пусечк${L}*)$`, 'u'),
  ],
  ['рыбка', new RegExp(`^(?:рыбк${L}*|рыбонь${L}*)$`, 'u')],
  [
    'сладкий',
    new RegExp(`^(?:сладк(ий|ая|ое|ую|ого)|сладень${L}*|сладус${L}*)$`, 'u'),
  ],
  [
    'лапочка',
    new RegExp(`^лап(очк|ул|уль|усик|онька|ушк)${L}*$`, 'u'),
  ],
  [
    'красотка',
    new RegExp(
      `^(?:красотк${L}*|красавиц${L}*|красавчик${L}*|красоточк${L}*)$`,
      'u',
    ),
  ],
  ['принцесса', new RegExp(`^(?:принцесс${L}*|королевишн${L}*)$`, 'u')],
  [
    'медвежонок',
    new RegExp(`^(?:медвежон${L}*|медведик${L}*|мишутк${L}*)$`, 'u'),
  ],
  [
    'булочка',
    new RegExp(
      `^(?:булочк${L}*|пирожоч${L}*|пончик${L}*|плюшк${L}*|бусинк${L}*|бусин(а|ка|очка))$`,
      'u',
    ),
  ],
  ['сокровище', new RegExp(`^сокровищ${L}*$`, 'u')],
  ['детка', new RegExp(`^(?:детк${L}*|baby|babe|бейб${L}*|бэйби)$`, 'u')],
  ['мур', new RegExp(`^(?:мур+|мурр${L}*|мурчал${L}*)$`, 'u')],
  ['honey', /^(?:honey|sweetie|cutie|darling|sweetheart)$/u],
];

const HEART_BASE_CHARS = new Set(
  Array.from('❤💕💖💗💓💞💘💝💙💜🧡💛💚🤍🖤🤎♥💌💟😍🥰😘😻💋🫶🫂🌹'),
);

const RITUAL_DEFS: ReadonlyArray<{
  key: CoupleRitualKey;
  label: string;
  re: RegExp;
}> = [
  {
    key: 'goodMorning',
    label: 'Доброе утро',
    re: new RegExp(
      `(?<![а-яa-z])(?:доброе утро|добрым утром|доброго утра|доброутро|утречк${L}*|с добрым|good morning)(?![а-яa-z])`,
      'giu',
    ),
  },
  {
    key: 'goodNight',
    label: 'Спокойной ночи',
    re: new RegExp(
      `(?<![а-яa-z])(?:спокойной ночи|споки|споке|сладких снов|спокинок${L}*|добрых снов|good night|спи сладко)(?![а-яa-z])`,
      'giu',
    ),
  },
  {
    key: 'missYou',
    label: 'Скучаю',
    re: new RegExp(
      `(?<![а-яa-z])(?:скучаю|скучал|скучала|соскучил${L}*|скучаешь|miss you)(?![а-яa-z])`,
      'giu',
    ),
  },
  {
    key: 'kiss',
    label: 'Целую',
    re: new RegExp(
      `(?<![а-яa-z])(?:целую|цьом${L}*|чмок${L}*|поцелу${L}*|целовать|kiss${L}*|чмоки)(?![а-яa-z])`,
      'giu',
    ),
  },
  {
    key: 'hug',
    label: 'Обнимаю',
    re: new RegExp(
      `(?<![а-яa-z])(?:обнимаю|обнимашк${L}*|обнимаемся|обнять|обниму|hug${L}*)(?![а-яa-z])`,
      'giu',
    ),
  },
  {
    key: 'thanks',
    label: 'Спасибо',
    re: new RegExp(
      `(?<![а-яa-z])(?:спасибо|спасиб${L}*|спс|благодар${L}*|пасиб${L}*|thanks?|thx|thank you)(?![а-яa-z])`,
      'giu',
    ),
  },
  {
    key: 'sorry',
    label: 'Прости',
    re: new RegExp(
      `(?<![а-яa-z])(?:прости|простите|извини${L}*|извени${L}*|сорри|сори|sorry|виноват${L}*)(?![а-яa-z])`,
      'giu',
    ),
  },
];

const WE_PRONOUNS = new Set([
  'мы',
  'нас',
  'нам',
  'нами',
  'наш',
  'наша',
  'наше',
  'наши',
  'нашего',
  'нашей',
  'нашему',
  'нашим',
  'наших',
  'we',
  'us',
  'our',
]);

const I_PRONOUNS = new Set([
  'я',
  'меня',
  'мне',
  'мной',
  'мною',
  'мой',
  'моя',
  'мое',
  'мои',
  'моего',
  'моей',
  'моему',
  'моим',
  'моих',
  'i',
  'me',
  'my',
  'mine',
]);

const CONVERSATION_GAP_SEC = 60 * 60;
const MIN_SYNC_WORDS = 100;
const MIN_SHARED_WORD_COUNT = 3;
const MIN_TENDERNESS_MESSAGES = 5;

export interface LoveClassification {
  kind: 'love' | 'ambiguous' | 'negated' | 'other' | null;
  hasLove: boolean;
  occurrences: number;
  ambiguous: number;
  negated: number;
  other: number;
}

function normalizeCoupleText(raw: string): string {
  return raw.toLowerCase().replace(/ё/g, 'е');
}

function squeezeTriple(word: string): string {
  return word.replace(/(.)\1{2,}/g, '$1');
}

/**
 * Честный классификатор признаний в любви по словарям и правилам (без ИИ).
 * Отделяет «люблю тебя» от «не люблю», «люблю пиццу» и вопросительных/неоднозначных фраз.
 */
export function classifyLoveMessage(text: string): LoveClassification {
  const low = normalizeCoupleText(text);
  let love = 0;
  let amb = 0;
  let neg = 0;
  let other = 0;

  for (const sentRaw of low.split(SENTENCE_SPLIT_RE)) {
    const sent = sentRaw.replace(URL_STRIP_RE, ' ');
    if (!sent.trim()) continue;
    const hasQuestion = sent.includes('?');
    const tk = (sent.match(WORD_ALL_RE) ?? []).map(squeezeTriple);

    LOVE_EN_RE.lastIndex = 0;
    for (const match of sent.matchAll(LOVE_EN_RE)) {
      if (match[1]) {
        neg += 1;
      } else {
        love += 1;
      }
    }

    if (LOVE_PHRASE_RE.test(sent)) {
      if (LOVE_PHRASE_NEG_RE.test(sent)) {
        neg += 1;
      } else {
        love += 1;
      }
    }

    for (let i = 0; i < tk.length; i += 1) {
      const token = tk[i]!;
      if (!LOVE_VERBS.has(token)) continue;

      const before = tk.slice(Math.max(0, i - 2), i);
      const doubt =
        hasQuestion ||
        tk.includes('ли') ||
        tk.includes('наверное') ||
        tk.includes('кажется');
      const negated =
        before.some((w) => NEGATIONS.has(w)) ||
        (i >= 3 &&
          NEGATIONS.has(tk[i - 3]!) &&
          LOVE_OBJECTS.has(tk[i - 2]!));
      const hasObj = tk
        .slice(Math.max(0, i - 3), i + 4)
        .some((w) => LOVE_OBJECTS.has(w));
      const next = tk[i + 1];

      if (tk.includes('ли')) {
        amb += 1;
        continue;
      }
      if (negated) {
        neg += 1;
        continue;
      }
      if (hasObj) {
        if (doubt) {
          amb += 1;
        } else {
          love += 1;
        }
        continue;
      }
      if (next && (LOVE_OTHER_OBJECT.has(next) || !LOVE_FREE_WORDS.has(next))) {
        other += 1;
        continue;
      }
      if (tk.every((w) => LOVE_FREE_WORDS.has(w))) {
        if (doubt) {
          amb += 1;
        } else {
          love += 1;
        }
      } else {
        amb += 1;
      }
    }
  }

  const kind: LoveClassification['kind'] = love
    ? 'love'
    : amb
      ? 'ambiguous'
      : neg
        ? 'negated'
        : other
          ? 'other'
          : null;

  return {
    kind,
    hasLove: love > 0,
    occurrences: love,
    ambiguous: amb,
    negated: neg,
    other,
  };
}

function buildSortedCounts(
  map: Map<string, number>,
  people: ParticipantMetrics[],
  nameById: Map<string, string>,
): CoupleParticipantCount[] {
  return people
    .map((p) => ({
      participantId: p.id,
      participantName: nameById.get(p.id) ?? p.name,
      count: map.get(p.id) ?? 0,
    }))
    .sort((a, b) => b.count - a.count || a.participantName.localeCompare(b.participantName, 'ru'));
}

function buildTopWords(map: Map<string, number>, limit: number): WordStat[] {
  return Array.from(map.entries())
    .map(([word, count]) => ({ word, count }))
    .sort((a, b) => b.count - a.count || a.word.localeCompare(b.word, 'ru'))
    .slice(0, limit);
}

function buildTopEmojis(map: Map<string, number>, limit: number): EmojiStat[] {
  return Array.from(map.entries())
    .map(([emoji, count]) => ({ emoji, count }))
    .sort((a, b) => b.count - a.count || a.emoji.localeCompare(b.emoji))
    .slice(0, limit);
}

function stemWordMap(rawMap: Map<string, number> | undefined): {
  stems: Map<string, number>;
  total: number;
  bestForm: Map<string, { word: string; count: number }>;
} {
  const stems = new Map<string, number>();
  const bestForm = new Map<string, { word: string; count: number }>();
  let total = 0;

  if (!rawMap) return { stems, total, bestForm };
  for (const [word, count] of rawMap.entries()) {
    if (count <= 0) continue;
    const stem = stemRu(word);
    total += count;
    stems.set(stem, (stems.get(stem) ?? 0) + count);
    const prev = bestForm.get(stem);
    if (
      !prev ||
      count > prev.count ||
      (count === prev.count && word.length < prev.word.length)
    ) {
      bestForm.set(stem, { word, count });
    }
  }
  return { stems, total, bestForm };
}

function topKeySet(map: Map<string, number>, limit: number): Set<string> {
  return new Set(
    Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([k]) => k),
  );
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  let intersection = 0;
  for (const key of a) {
    if (b.has(key)) intersection += 1;
  }
  const union = a.size + b.size - intersection;
  return union > 0 ? intersection / union : 0;
}

function cosineSimilarity(a: Map<string, number>, b: Map<string, number>): number {
  let totalA = 0;
  let totalB = 0;
  for (const v of a.values()) totalA += v;
  for (const v of b.values()) totalB += v;
  if (totalA === 0 || totalB === 0) return 0;

  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (const [key, va] of a.entries()) {
    const xa = va / totalA;
    normA += xa * xa;
    const vb = b.get(key) ?? 0;
    if (vb > 0) {
      dot += xa * (vb / totalB);
    }
  }
  for (const vb of b.values()) {
    const xb = vb / totalB;
    normB += xb * xb;
  }
  return normA > 0 && normB > 0 ? dot / Math.sqrt(normA * normB) : 0;
}

function arrayCosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i += 1) {
    const va = a[i] ?? 0;
    const vb = b[i] ?? 0;
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  return normA > 0 && normB > 0 ? dot / Math.sqrt(normA * normB) : 0;
}

function minMaxRatio(x: number, y: number): number {
  const maxVal = Math.max(x, y);
  return maxVal > 0 ? Math.min(x, y) / maxVal : 1;
}

function totalMapValues(map: Map<string, number> | undefined): number {
  if (!map) return 0;
  let sum = 0;
  for (const v of map.values()) sum += v;
  return sum;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export interface BuildCoupleStatsInput {
  humanMessages: NormalizedMessage[];
  people: ParticipantMetrics[];
  nameById: Map<string, string>;
  dayFirstSenderMap: Map<string, string>;
  wordsBySender: Map<string, Map<string, number>>;
  participantExtraMap: Map<string, ParticipantExtraAccumulator>;
}

/**
 * Рассчитывает метрики для режима «Любимые»: признания, ласковые слова,
 * сердечки, ритуалы, местоимения «мы/я», инициативу, синхронность и общий язык.
 */
export function buildCoupleStats(input: BuildCoupleStatsInput): CoupleStats {
  const {
    humanMessages,
    people,
    nameById,
    dayFirstSenderMap,
    wordsBySender,
    participantExtraMap,
  } = input;

  const loveBySender = new Map<string, number>();
  const loveOccBySender = new Map<string, number>();
  const loveDaySet = new Set<string>();
  let loveTotalMessages = 0;
  let loveTotalOccurrences = 0;
  let loveBreakdownLove = 0;
  let loveBreakdownAmbiguous = 0;
  let loveBreakdownNegated = 0;
  let loveBreakdownOther = 0;
  let firstConfession: CoupleStats['loveConfessions']['firstConfession'] = null;

  const cuteTotalMap = new Map<string, number>();
  const cuteBySenderTotal = new Map<string, number>();
  const cuteBySenderWords = new Map<string, Map<string, number>>();
  let cuteTotal = 0;

  const heartTotalMap = new Map<string, number>();
  const heartBySender = new Map<string, number>();
  let heartTotal = 0;

  const ritualTotals = new Map<CoupleRitualKey, number>();
  const ritualBySender = new Map<CoupleRitualKey, Map<string, number>>();
  for (const def of RITUAL_DEFS) {
    ritualTotals.set(def.key, 0);
    ritualBySender.set(def.key, new Map<string, number>());
  }

  let weCount = 0;
  let iCount = 0;

  const convStarterMap = new Map<string, number>();
  let totalConversations = 0;
  let prevMsg: NormalizedMessage | null = null;

  for (const msg of humanMessages) {
    const sid = msg.senderId;
    if (!prevMsg || msg.timestampSec - prevMsg.timestampSec > CONVERSATION_GAP_SEC) {
      totalConversations += 1;
      convStarterMap.set(sid, (convStarterMap.get(sid) ?? 0) + 1);
    }
    prevMsg = msg;

    if (!msg.text) continue;

    // 1. Признания в любви
    const loveRes = classifyLoveMessage(msg.text);
    if (loveRes.kind === 'love') loveBreakdownLove += 1;
    else if (loveRes.kind === 'ambiguous') loveBreakdownAmbiguous += 1;
    else if (loveRes.kind === 'negated') loveBreakdownNegated += 1;
    else if (loveRes.kind === 'other') loveBreakdownOther += 1;

    if (loveRes.hasLove) {
      loveTotalMessages += 1;
      loveTotalOccurrences += loveRes.occurrences;
      loveBySender.set(sid, (loveBySender.get(sid) ?? 0) + 1);
      loveOccBySender.set(
        sid,
        (loveOccBySender.get(sid) ?? 0) + loveRes.occurrences,
      );
      loveDaySet.add(msg.dateKey);
      if (!firstConfession) {
        firstConfession = {
          dateKey: msg.dateKey,
          hour: msg.hour,
          participantId: sid,
          participantName: nameById.get(sid) ?? msg.senderName,
        };
      }
    }

    // 2. Сердечки и поцелуи (по базовому codepoint)
    const emojis = msg.text.match(EMOJI_RE);
    if (emojis) {
      for (const em of emojis) {
        const stripped = em.replace(/\uFE0F/g, '');
        const base = Array.from(stripped)[0] ?? '';
        if (HEART_BASE_CHARS.has(base)) {
          const display = base === '❤' ? '❤️' : base;
          heartTotal += 1;
          heartTotalMap.set(display, (heartTotalMap.get(display) ?? 0) + 1);
          heartBySender.set(sid, (heartBySender.get(sid) ?? 0) + 1);
        }
      }
    }

    const lowClean = normalizeCoupleText(msg.text).replace(URL_STRIP_RE, ' ');

    // 3. Ритуалы общения
    for (const def of RITUAL_DEFS) {
      def.re.lastIndex = 0;
      const matches = lowClean.match(def.re);
      if (matches && matches.length > 0) {
        const cnt = matches.length;
        ritualTotals.set(def.key, (ritualTotals.get(def.key) ?? 0) + cnt);
        const perSender = ritualBySender.get(def.key)!;
        perSender.set(sid, (perSender.get(sid) ?? 0) + cnt);
      }
    }

    // 4. Ласковые слова и местоимения «мы» vs «я»
    const tokens = lowClean.match(WORD_ALL_RE);
    if (tokens) {
      let senderCuteMap = cuteBySenderWords.get(sid);
      for (const rawTok of tokens) {
        const tok = squeezeTriple(rawTok);
        if (WE_PRONOUNS.has(tok)) weCount += 1;
        if (I_PRONOUNS.has(tok)) iCount += 1;

        if (tok.length >= 3) {
          for (const [label, rx] of CUTE_WORD_PATTERNS) {
            if (rx.test(tok)) {
              cuteTotal += 1;
              cuteTotalMap.set(label, (cuteTotalMap.get(label) ?? 0) + 1);
              cuteBySenderTotal.set(sid, (cuteBySenderTotal.get(sid) ?? 0) + 1);
              if (!senderCuteMap) {
                senderCuteMap = new Map<string, number>();
                cuteBySenderWords.set(sid, senderCuteMap);
              }
              senderCuteMap.set(label, (senderCuteMap.get(label) ?? 0) + 1);
              break;
            }
          }
        }
      }
    }
  }

  // Инициатива: кто пишет первым за день и кто начинает разговоры
  const dayFirstMap = new Map<string, number>();
  for (const sid of dayFirstSenderMap.values()) {
    dayFirstMap.set(sid, (dayFirstMap.get(sid) ?? 0) + 1);
  }

  const cuteParticipants: CoupleCuteParticipant[] = people
    .map((p) => ({
      participantId: p.id,
      participantName: nameById.get(p.id) ?? p.name,
      count: cuteBySenderTotal.get(p.id) ?? 0,
      topWords: buildTopWords(cuteBySenderWords.get(p.id) ?? new Map(), 5),
    }))
    .sort((a, b) => b.count - a.count || a.participantName.localeCompare(b.participantName, 'ru'));

  const rituals: CoupleRitualStat[] = RITUAL_DEFS.map((def) => ({
    key: def.key,
    label: def.label,
    total: ritualTotals.get(def.key) ?? 0,
    byParticipant: buildSortedCounts(ritualBySender.get(def.key)!, people, nameById),
  }));

  const kissMap = ritualBySender.get('kiss')!;
  const hugMap = ritualBySender.get('hug')!;
  const missMap = ritualBySender.get('missYou')!;

  const tenderness: CoupleTendernessItem[] = people
    .filter((p) => p.messageCount >= MIN_TENDERNESS_MESSAGES)
    .map((p) => {
      const score =
        ((cuteBySenderTotal.get(p.id) ?? 0) * 2 +
          (loveOccBySender.get(p.id) ?? 0) * 3 +
          (heartBySender.get(p.id) ?? 0) * 2 +
          (kissMap.get(p.id) ?? 0) * 2 +
          (hugMap.get(p.id) ?? 0) * 2 +
          (missMap.get(p.id) ?? 0) * 2) /
        p.messageCount;
      return {
        participantId: p.id,
        participantName: nameById.get(p.id) ?? p.name,
        scorePer100: Math.round(score * 1000) / 10,
      };
    })
    .sort((a, b) => b.scorePer100 - a.scorePer100 || a.participantName.localeCompare(b.participantName, 'ru'));

  // Синхронность и общий язык (по двум самым активным людям)
  let synchrony: CoupleSynchrony | null = null;
  let sharedLanguage: CoupleSharedWord[] = [];

  if (people.length >= 2) {
    const pA = people[0]!;
    const pB = people[1]!;
    const stemmedA = stemWordMap(wordsBySender.get(pA.id));
    const stemmedB = stemWordMap(wordsBySender.get(pB.id));

    if (stemmedA.total < MIN_SYNC_WORDS || stemmedB.total < MIN_SYNC_WORDS) {
      synchrony = {
        lowData: true,
        index: 0,
        jaccardPercent: 0,
        cosinePercent: 0,
        stylePercent: 0,
        hourSimPercent: 0,
        lengthRatioPercent: 0,
        emojiRatioPercent: 0,
        laughRatioPercent: 0,
        questionRatioPercent: 0,
      };
    } else {
      const jac = jaccardSimilarity(
        topKeySet(stemmedA.stems, 200),
        topKeySet(stemmedB.stems, 200),
      );
      const cos = cosineSimilarity(stemmedA.stems, stemmedB.stems);

      const extraA = participantExtraMap.get(pA.id);
      const extraB = participantExtraMap.get(pB.id);
      const msgsA = Math.max(1, pA.messageCount);
      const msgsB = Math.max(1, pB.messageCount);

      const lengthRatio = minMaxRatio(pA.avgWordsPerMessage, pB.avgWordsPerMessage);
      const emojiRatio = minMaxRatio(
        totalMapValues(extraA?.emojis) / msgsA,
        totalMapValues(extraB?.emojis) / msgsB,
      );
      const laughRatio = minMaxRatio(
        (extraA?.laughs ?? 0) / msgsA,
        (extraB?.laughs ?? 0) / msgsB,
      );
      const questionRatio = minMaxRatio(
        (extraA?.questions ?? 0) / msgsA,
        (extraB?.questions ?? 0) / msgsB,
      );
      const styleMean = (lengthRatio + emojiRatio + laughRatio + questionRatio) / 4;
      const hourSim =
        extraA && extraB
          ? arrayCosineSimilarity(extraA.hourly, extraB.hourly)
          : 0;

      const rawIndex =
        100 *
        (0.35 * Math.min(1, jac / 0.6) +
          0.25 * cos +
          0.2 * styleMean +
          0.2 * hourSim);

      synchrony = {
        lowData: false,
        index: clamp(Math.round(rawIndex), 0, 100),
        jaccardPercent: Math.round(jac * 100),
        cosinePercent: Math.round(cos * 100),
        stylePercent: Math.round(styleMean * 100),
        hourSimPercent: Math.round(hourSim * 100),
        lengthRatioPercent: Math.round(lengthRatio * 100),
        emojiRatioPercent: Math.round(emojiRatio * 100),
        laughRatioPercent: Math.round(laughRatio * 100),
        questionRatioPercent: Math.round(questionRatio * 100),
      };
    }

    const sharedCandidates: Array<CoupleSharedWord & { score: number }> = [];
    for (const [stem, countA] of stemmedA.stems.entries()) {
      const countB = stemmedB.stems.get(stem) ?? 0;
      if (countA < MIN_SHARED_WORD_COUNT || countB < MIN_SHARED_WORD_COUNT) {
        continue;
      }
      const bestA = stemmedA.bestForm.get(stem);
      const bestB = stemmedB.bestForm.get(stem);
      const displayWord =
        bestA && bestB
          ? bestA.count >= bestB.count
            ? bestA.word
            : bestB.word
          : bestA?.word ?? bestB?.word ?? stem;

      if (displayWord.length < 4 || FILLER_WORDS.has(displayWord)) {
        continue;
      }
      const score = Math.min(countA, countB) * (displayWord.length >= 5 ? 1.2 : 1);
      sharedCandidates.push({
        word: displayWord,
        total: countA + countB,
        counts: [
          {
            participantId: pA.id,
            participantName: nameById.get(pA.id) ?? pA.name,
            count: countA,
          },
          {
            participantId: pB.id,
            participantName: nameById.get(pB.id) ?? pB.name,
            count: countB,
          },
        ],
        score,
      });
    }

    sharedLanguage = sharedCandidates
      .sort((a, b) => b.score - a.score || b.total - a.total)
      .slice(0, 12)
      .map(({ score: _score, ...item }) => item);
  }

  const pronounTotal = weCount + iCount;

  return {
    loveConfessions: {
      totalMessages: loveTotalMessages,
      totalOccurrences: loveTotalOccurrences,
      loveDaysCount: loveDaySet.size,
      loveDayKeys: Array.from(loveDaySet).sort(),
      byParticipant: buildSortedCounts(loveBySender, people, nameById),
      firstConfession,
      breakdown: {
        love: loveBreakdownLove,
        ambiguous: loveBreakdownAmbiguous,
        negated: loveBreakdownNegated,
        other: loveBreakdownOther,
      },
    },
    cuteWords: {
      total: cuteTotal,
      topWords: buildTopWords(cuteTotalMap, 10),
      byParticipant: cuteParticipants,
    },
    hearts: {
      total: heartTotal,
      topEmojis: buildTopEmojis(heartTotalMap, 8),
      byParticipant: buildSortedCounts(heartBySender, people, nameById),
    },
    rituals,
    pronouns: {
      weCount,
      iCount,
      weSharePercent: pronounTotal > 0 ? Math.round((weCount / pronounTotal) * 100) : 0,
    },
    initiative: {
      dayFirst: buildSortedCounts(dayFirstMap, people, nameById),
      conversationStarter: buildSortedCounts(convStarterMap, people, nameById),
      totalConversations,
    },
    tenderness,
    synchrony,
    sharedLanguage,
  };
}
