/**
 * Локальная викторина по агрегированной статистике чата.
 * Не делает сетевых запросов; цитаты используются только при наличии report.quizQuotes
 * (когда пользователь явно включил показ цитат в настройках среза).
 */

import { formatDateRu, formatInt, pluralize } from './formatters';
import type { AnalysisReport } from '../types/telegram';

export type QuizMode = 'mixed' | 'numbers' | 'words' | 'who';
export type QuizDifficulty = 'easy' | 'normal' | 'hard';

export interface QuizQuestion {
  id: string;
  category: 'numbers' | 'words' | 'who';
  prompt: string;
  quote?: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface QuizConfig {
  mode: QuizMode;
  level: QuizDifficulty;
  count?: number;
  seed?: number;
}

export const QUIZ_MODE_LABELS: Record<QuizMode, string> = {
  mixed: 'Всё подряд',
  numbers: 'Цифры и ритм',
  words: 'Слова и мемы',
  who: 'Кто это?',
};

export const QUIZ_DIFFICULTY_LABELS: Record<QuizDifficulty, string> = {
  easy: 'Лёгкий',
  normal: 'Средний',
  hard: 'Сложный',
};

function createRng(seed: number): () => number {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(items: T[], rand: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = arr[i]!;
    arr[i] = arr[j]!;
    arr[j] = tmp;
  }
  return arr;
}

function spreadRatio(level: QuizDifficulty): number {
  if (level === 'easy') return 0.52;
  if (level === 'hard') return 0.14;
  return 0.28;
}

function numericOptions(
  target: number,
  level: QuizDifficulty,
  rand: () => number,
  formatValue: (n: number) => string,
  minValue = 1,
): { options: string[]; correctIndex: number } {
  const ratio = spreadRatio(level);
  const factors = shuffle(
    [1 - ratio * 1.4, 1 - ratio, 1 + ratio, 1 + ratio * 1.45, 1 + ratio * 2],
    rand,
  );

  const usedNumbers = new Set<number>([target]);
  const distractors: number[] = [];

  for (const factor of factors) {
    if (distractors.length >= 3) break;
    let candidate = Math.round(target * factor);
    if (candidate < minValue) {
      candidate = target + Math.max(1, Math.round(target * ratio) + distractors.length + 1);
    }
    while (usedNumbers.has(candidate)) {
      candidate += Math.max(1, Math.round(Math.max(2, target * 0.08)));
    }
    usedNumbers.add(candidate);
    distractors.push(candidate);
  }

  let step = 1;
  while (distractors.length < 3) {
    const candidate = Math.max(minValue, target + step * (level === 'easy' ? 12 : 3));
    if (!usedNumbers.has(candidate)) {
      usedNumbers.add(candidate);
      distractors.push(candidate);
    }
    step += 1;
  }

  const correctText = formatValue(target);
  const rawOptions = shuffle([correctText, ...distractors.map(formatValue)], rand);
  return {
    options: rawOptions,
    correctIndex: rawOptions.indexOf(correctText),
  };
}

function textOptions(
  correct: string,
  pool: string[],
  rand: () => number,
): { options: string[]; correctIndex: number } | null {
  const uniqueWrong = Array.from(new Set(pool.filter((item) => item && item !== correct)));
  if (uniqueWrong.length < 1) return null;
  const wrong = shuffle(uniqueWrong, rand).slice(0, 3);
  if (wrong.length < 1) return null;
  const options = shuffle([correct, ...wrong], rand);
  return {
    options,
    correctIndex: options.indexOf(correct),
  };
}

export function generateQuiz(report: AnalysisReport, config: QuizConfig): QuizQuestion[] {
  const people = report.participants.filter((p) => !p.isBot);
  const activity = report.quizActivity ?? report.general;
  const rand = createRng(config.seed ?? 42);
  const count = config.count ?? 6;
  const candidates: QuizQuestion[] = [];

  // 1. Цифры и ритм
  if (activity.totalMessages >= 5) {
    const { options, correctIndex } = numericOptions(
      activity.totalMessages,
      config.level,
      rand,
      (n) => `${formatInt(n)}`,
      5,
    );
    candidates.push({
      id: 'q-total-messages',
      category: 'numbers',
      prompt: 'Сколько всего сообщений накопилось в выбранном срезе чата?',
      options,
      correctIndex,
      explanation: `Точное число сообщений за период: ${formatInt(activity.totalMessages)}.`,
    });
  }

  const activeHours = (report.quizActivity?.hourly ?? report.hourly).filter((h) => h.count > 0);
  if (activeHours.length >= 4) {
    const peakLabel = `${String(activity.peakHour).padStart(2, '0')}:00`;
    const otherHours = activeHours
      .map((h) => h.hour)
      .filter((h) => h !== activity.peakHour)
      .map((h) => `${String(h).padStart(2, '0')}:00`);
    const built = textOptions(peakLabel, otherHours, rand);
    if (built) {
      candidates.push({
        id: 'q-peak-hour',
        category: 'numbers',
        prompt: 'В какой час в этом чате наступает главный пик переписки?',
        options: built.options,
        correctIndex: built.correctIndex,
        explanation: `Час пик — ${peakLabel} (${formatInt(activity.peakHourMessages)} сообщений).`,
      });
    }
  }

  if (activity.busiestDay && activity.busiestDay.count >= 5) {
    const { options, correctIndex } = numericOptions(
      activity.busiestDay.count,
      config.level,
      rand,
      (n) => `${formatInt(n)}`,
      3,
    );
    candidates.push({
      id: 'q-busiest-day',
      category: 'numbers',
      prompt: `Сколько сообщений прилетело в самый бурный день (${formatDateRu(activity.busiestDay.dateKey)})?`,
      options,
      correctIndex,
      explanation: `Рекорд одного дня составил ${formatInt(activity.busiestDay.count)} ${pluralize(activity.busiestDay.count, 'сообщение', 'сообщения', 'сообщений')}.`,
    });
  }

  if (activity.longestDayStreak >= 3) {
    const { options, correctIndex } = numericOptions(
      activity.longestDayStreak,
      config.level,
      rand,
      (n) => `${formatInt(n)} дн.`,
      2,
    );
    candidates.push({
      id: 'q-streak',
      category: 'numbers',
      prompt: 'Какова самая длинная серия дней переписки без единого пропуска?',
      options,
      correctIndex,
      explanation: `Непрерывная серия составила ${formatInt(activity.longestDayStreak)} ${pluralize(activity.longestDayStreak, 'день', 'дня', 'дней')}.`,
    });
  }

  if (activity.totalWords >= 50) {
    const pagesNum = Math.max(1, Math.round(activity.totalWords / 250));
    const { options, correctIndex } = numericOptions(
      pagesNum,
      config.level,
      rand,
      (n) => `${formatInt(n)} стр.`,
      1,
    );
    candidates.push({
      id: 'q-book-pages',
      category: 'numbers',
      prompt: 'Сколько книжных страниц (~250 слов на страницу) заняла бы вся переписка?',
      options,
      correctIndex,
      explanation: `При объёме ${formatInt(activity.totalWords)} слов получилось бы около ${formatInt(pagesNum)} стр..`,
    });
  }

  // 2. Слова и мемы
  if (report.wordOfYear && report.topWords.length >= 4) {
    const distractorWords = report.topWords.slice(1).map((w) => w.word);
    const built = textOptions(report.wordOfYear.word, distractorWords, rand);
    if (built) {
      candidates.push({
        id: 'q-word-of-year',
        category: 'words',
        prompt: 'Какое слово стало главным словом года в этом срезе?',
        options: built.options,
        correctIndex: built.correctIndex,
        explanation: `Лидер словаря — «${report.wordOfYear.word}» (${formatInt(report.wordOfYear.count)} упоминаний с учётом словоформ).`,
      });
    }
  }

  if (report.topEmojis.length >= 4) {
    const topEmoji = report.topEmojis[0]!;
    const built = textOptions(
      topEmoji.emoji,
      report.topEmojis.slice(1).map((e) => e.emoji),
      rand,
    );
    if (built) {
      candidates.push({
        id: 'q-top-emoji',
        category: 'words',
        prompt: 'Какой эмодзи встречался в сообщениях чаще остальных?',
        options: built.options,
        correctIndex: built.correctIndex,
        explanation: `С большим отрывом лидирует ${topEmoji.emoji} — ${formatInt(topEmoji.count)} раз.`,
      });
    }
  }

  if (report.fingerprints.length >= 2 && people.length >= 2) {
    const allNames = people.map((p) => p.name);
    for (const fp of report.fingerprints) {
      const marker = fp.characteristicWords[0];
      if (!marker) continue;
      const built = textOptions(fp.participantName, allNames, rand);
      if (built) {
        candidates.push({
          id: `q-signature-word-${fp.participantId}`,
          category: 'words',
          prompt: `Чьё это фирменное слово «${marker.word}» (чаще всего звучит именно у этого участника)?`,
          options: built.options,
          correctIndex: built.correctIndex,
          explanation: `${fp.participantName} использовал(а) слово «${marker.word}» ${formatInt(marker.count)} раз (z = ${marker.zScore}).`,
        });
      }
    }
  }

  // 3. Кто это?
  if (people.length >= 2) {
    const allNames = people.map((p) => p.name);
    const leader = people[0]!;
    const leaderBuilt = textOptions(leader.name, allNames, rand);
    if (leaderBuilt) {
      candidates.push({
        id: 'q-who-leader',
        category: 'who',
        prompt: 'У кого больше всего сообщений за выбранный период?',
        options: leaderBuilt.options,
        correctIndex: leaderBuilt.correctIndex,
        explanation: `${leader.name} — ${formatInt(leader.messageCount)} сообщений (${Math.round(leader.messageCount / activity.totalMessages * 100)}% сообщений людей).`,
      });
    }

    for (const nom of report.nominations) {
      if (!allNames.includes(nom.winnerName)) continue;
      const built = textOptions(nom.winnerName, allNames, rand);
      if (!built) continue;
      candidates.push({
        id: `q-nom-${nom.id}`,
        category: 'who',
        prompt: `Кому досталась номинация «${nom.title}» (${nom.metricValue})?`,
        options: built.options,
        correctIndex: built.correctIndex,
        explanation: `${nom.winnerName}: ${nom.formula}`,
      });
    }

    // Цитаты — строго только если явно включены пользователем (report.quizQuotes не пуст)
    const pickedQuotes = shuffle(report.quizQuotes, rand).slice(0, 2);
    for (let i = 0; i < pickedQuotes.length; i += 1) {
      const quoteItem = pickedQuotes[i]!;
      const built = textOptions(quoteItem.senderName, allNames, rand);
      if (!built) continue;
      candidates.push({
        id: `q-quote-${i}`,
        category: 'who',
        prompt: 'Кому принадлежит эта реплика из чата?',
        quote: quoteItem.text,
        options: built.options,
        correctIndex: built.correctIndex,
        explanation: `Это написал(а) ${quoteItem.senderName} (${formatDateRu(quoteItem.dateKey)}).`,
      });
    }
  }

  // 4. Вопросы для режима «Любимые»
  if (report.coupleStats) {
    const cs = report.coupleStats;
    const allNames = people.map((p) => p.name);

    if (cs.loveConfessions.totalMessages >= 3) {
      const { options, correctIndex } = numericOptions(
        cs.loveConfessions.totalMessages,
        config.level,
        rand,
        (n) => `${formatInt(n)}`,
        1,
      );
      candidates.push({
        id: 'q-love-confessions',
        category: 'numbers',
        prompt: 'Сколько сообщений с прямыми признаниями в любви нашлось в этом срезе?',
        options,
        correctIndex,
        explanation: `Найдено ${formatInt(cs.loveConfessions.totalMessages)} ${pluralize(cs.loveConfessions.totalMessages, 'сообщение', 'сообщения', 'сообщений')} с признаниями («люблю тебя», «обожаю тебя», «ily» и похожие).`,
      });
    }

    if (people.length >= 2 && cs.loveConfessions.byParticipant.length >= 2) {
      const firstLove = cs.loveConfessions.byParticipant[0]!;
      const secondLove = cs.loveConfessions.byParticipant[1]!;
      if (firstLove.count >= 2 && firstLove.count - secondLove.count >= 2) {
        const built = textOptions(firstLove.participantName, allNames, rand);
        if (built) {
          candidates.push({
            id: 'q-love-who',
            category: 'who',
            prompt: 'Кто чаще признавался в любви в этой переписке?',
            options: built.options,
            correctIndex: built.correctIndex,
            explanation: `${firstLove.participantName}: ${formatInt(firstLove.count)} vs ${formatInt(secondLove.count)} у ${secondLove.participantName}.`,
          });
        }
      }
    }

    if (cs.cuteWords.topWords.length >= 4) {
      const topCute = cs.cuteWords.topWords[0]!;
      const built = textOptions(
        topCute.word,
        cs.cuteWords.topWords.slice(1).map((w) => w.word),
        rand,
      );
      if (built) {
        candidates.push({
          id: 'q-cute-word',
          category: 'words',
          prompt: 'Какое ласковое обращение встречалось в переписке чаще всего?',
          options: built.options,
          correctIndex: built.correctIndex,
          explanation: `Лидер нежности — «${topCute.word}» (${formatInt(topCute.count)} раз).`,
        });
      }
    }

    if (cs.hearts.total >= 5) {
      const { options, correctIndex } = numericOptions(
        cs.hearts.total,
        config.level,
        rand,
        (n) => `${formatInt(n)}`,
        1,
      );
      candidates.push({
        id: 'q-hearts-count',
        category: 'numbers',
        prompt: 'Сколько сердечек, поцелуев и объятий-эмодзи накопилось в чате?',
        options,
        correctIndex,
        explanation: `Всего отправлено ${formatInt(cs.hearts.total)} ${pluralize(cs.hearts.total, 'сердечко', 'сердечка', 'сердечек')} и нежных эмодзи.`,
      });
    }

    const morningRitual = cs.rituals.find((r) => r.key === 'goodMorning');
    if (
      people.length >= 2 &&
      morningRitual &&
      morningRitual.total >= 5 &&
      morningRitual.byParticipant.length >= 2
    ) {
      const leaderMorning = morningRitual.byParticipant[0]!;
      const runnerMorning = morningRitual.byParticipant[1]!;
      if (leaderMorning.count - runnerMorning.count >= 2) {
        const built = textOptions(leaderMorning.participantName, allNames, rand);
        if (built) {
          candidates.push({
            id: 'q-ritual-morning',
            category: 'who',
            prompt: 'Кто чаще желал «доброе утро»?',
            options: built.options,
            correctIndex: built.correctIndex,
            explanation: `${leaderMorning.participantName} написал(а) «доброе утро» ${formatInt(leaderMorning.count)} раз (против ${formatInt(runnerMorning.count)}).`,
          });
        }
      }
    }

    if (cs.synchrony && !cs.synchrony.lowData) {
      const { options, correctIndex } = numericOptions(
        cs.synchrony.index,
        config.level,
        rand,
        (n) => `${Math.min(100, Math.max(0, n))}%`,
        1,
      );
      candidates.push({
        id: 'q-sync-index',
        category: 'numbers',
        prompt: 'Какой индекс синхронности речи и ритма получился у вас двоих?',
        options,
        correctIndex,
        explanation: `Индекс синхронности составил ${cs.synchrony.index}% (сходство словаря, стиля и времени активности).`,
      });
    }
  }

  const byMode =
    config.mode === 'mixed'
      ? candidates
      : candidates.filter((q) => q.category === config.mode);

  const pool = byMode.length > 0 ? byMode : candidates;
  const result = shuffle(pool, rand).slice(0, count);
  if (report.quizActivity) {
    for (const q of result) {
      if (q.category === 'numbers') q.prompt += ' (Без ботов)';
    }
  }
  return result;
}
