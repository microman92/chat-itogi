import type { AnalysisReport, NominationCard, ParticipantFingerprint, ParticipantMetrics } from '../types/telegram';

export type StorySlideKind =
  | 'cover'
  | 'scale'
  | 'changes'
  | 'rhythm'
  | 'participants'
  | 'quiet'
  | 'books'
  | 'love_confessions'
  | 'love_tenderness'
  | 'love_rituals'
  | 'love_sync'
  | 'months'
  | 'weekdays'
  | 'heatmap'
  | 'milestones'
  | 'words'
  | 'portrait'
  | 'vocabulary'
  | 'media'
  | 'nomination'
  | 'outro';

export interface StorySlide {
  id: string;
  key: string;
  title: string;
  kind: StorySlideKind;
  nomination?: NominationCard;
  ranking?: ParticipantMetrics[];
  monthOffset?: number;
  portrait?: ParticipantFingerprint;
}

/**
 * Формирует последовательность кадров истории для Stories-плеера и пакетного экспорта.
 * Пропускает слайды, для которых нет надёжных данных в выбранном срезе.
 */
export function buildStorySlides(report: AnalysisReport): StorySlide[] {
  if (report.general.totalMessages === 0) {
    return [];
  }

  const slides: StorySlide[] = [];
  const add = (kind: StorySlideKind, title: string, suffix = '') => {
    const id = kind + suffix;
    const slide: StorySlide = { id, key: id, kind, title };
    slides.push(slide);
    return slide;
  };

  add('cover', 'Обложка');
  add('scale', 'Масштаб общения');
  if (report.scaleMetrics.length) add('books', 'Книжный масштаб');
  if (report.nominationStyle === 'love' && report.coupleStats) {
    const cs = report.coupleStats;
    if (cs.loveConfessions.totalMessages >= 1) {
      add('love_confessions', 'Признания в любви');
    }
    if (cs.cuteWords.total >= 3 || cs.hearts.total >= 5) {
      add('love_tenderness', 'Нежность и сердечки');
    }
    const coreRitualTotal = cs.rituals
      .filter((r) =>
        r.key === 'goodMorning' ||
        r.key === 'goodNight' ||
        r.key === 'missYou' ||
        r.key === 'kiss' ||
        r.key === 'hug',
      )
      .reduce((sum, r) => sum + r.total, 0);
    if (coreRitualTotal >= 3) {
      add('love_rituals', 'Наши ритуалы');
    }
    if ((cs.synchrony && !cs.synchrony.lowData) || cs.sharedLanguage.length >= 3) {
      add('love_sync', 'Синхронность и общий язык');
    }
  }
  if (report.periodComparison) add('changes', 'Как менялся чат');
  add('rhythm', 'Ритм по часам');
  add('weekdays', 'Дни недели');
  for (let offset = 0; offset < report.monthly.length; offset += 12) {
    const suffix = '-' + offset;
    const page = report.monthly.length > 12 ? ' · ' + (offset / 12 + 1) : '';
    if (report.monthly.length >= 2) {
      add('months', 'Активность по месяцам' + page, suffix).monthOffset = offset;
    }
    if (report.daily.length >= 10) {
      add('heatmap', 'Тепловая карта' + page, suffix).monthOffset = offset;
    }
  }
  if (report.milestones.length) add('milestones', 'Вехи переписки');

  const people = report.participants.filter((p) => !p.isBot);
  if (people.length >= 2) {
    if (report.nominationStyle === 'love' && people.length === 2) {
      add('participants', 'Вы вдвоём').ranking = people;
    } else {
      add('participants', 'Топ-10 по сообщениям').ranking = people.slice(0, 10);
      add('quiet', 'Топ-10 с конца').ranking = [...people].reverse().slice(0, 10);
    }
  }
  if (report.wordOfYear || report.topEmojis.length) add('vocabulary', 'Слово года и эмодзи');
  if (report.topWords.length) add('words', 'Топ слов');
  report.fingerprints.forEach((fp, i) => {
    add('portrait', 'Речевой портрет · ' + fp.participantName, '-' + i).portrait = fp;
  });

  const hasMedia =
    report.media.links > 0 ||
    report.media.voices > 0 ||
    report.media.photos > 0 ||
    report.media.stickers > 0 ||
    report.media.videoNotes > 0 ||
    report.media.videos > 0 ||
    report.media.animations > 0 ||
    report.media.files > 0 ||
    report.general.longestPause !== null;

  if (hasMedia) add('media', 'Медиа и паузы');
  for (const nom of report.nominations) {
    const id = 'nom-' + nom.id;
    slides.push({ id, key: id, title: nom.title, kind: 'nomination', nomination: nom });
  }
  add('outro', 'Финал');
  return slides;
}
