import {
  formatChatTypeRu,
  formatDateRu,
  formatDecimal,
  formatDurationRu,
  formatHourLabel,
  formatInt,
  pluralize,
} from '../core/formatters';
import type {
  AnalysisReport,
  CardFormatKey,
  NominationCard,
  NominationStyle,
  NominationTone,
} from '../types/telegram';
import { CARD_FORMATS } from './formats';
import type { StorySlide } from './storyDeck';

export type CardTheme = 'dark' | 'light';

const FONT_STACK =
  '"Manrope", "Segoe UI Variable Text", "SF Pro Text", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';
const DISPLAY_FONT_STACK =
  '"Unbounded", ' + FONT_STACK;

const CARD_TEXT_SCALE = 1.15;

function cardFont(weight: number, size: number, family = FONT_STACK): string {
  return `${weight} ${size * CARD_TEXT_SCALE}px ${family}`;
}

interface CardPalette {
  paper: string;
  surface: string;
  surfaceAlt: string;
  dark: string;
  ink: string;
  muted: string;
  border: string;
  accent: string;
  accentInk: string;
  accentSoft: string;
  accentOnDark: string;
  signal: string;
  nightBar: string;
}

const DARK_PALETTE: CardPalette = {
  paper: '#0E1116',
  surface: '#171D27',
  surfaceAlt: '#1F2735',
  dark: '#141922',
  ink: '#F2EFE9',
  muted: '#8F9BAD',
  border: '#2A3444',
  accent: '#45A8F5',
  accentInk: '#07131E',
  accentSoft: '#19283A',
  accentOnDark: '#F0A948',
  signal: '#F06A50',
  nightBar: '#5878A8',
};

const LIGHT_PALETTE: CardPalette = {
  paper: '#F6F5F0',
  surface: '#FFFFFF',
  surfaceAlt: '#ECEAE2',
  dark: '#131922',
  ink: '#131922',
  muted: '#536073',
  border: '#DCD8CE',
  accent: '#1668C4',
  accentInk: '#FFFFFF',
  accentSoft: '#E4EEF9',
  accentOnDark: '#F0A948',
  signal: '#C2410C',
  nightBar: '#335C8D',
};

const ROMANTIC_DARK_PALETTE: CardPalette = {
  paper: '#140D11',
  surface: '#1F141A',
  surfaceAlt: '#2B1B24',
  dark: '#23131C',
  ink: '#FAF2F4',
  muted: '#C3A2AE',
  border: '#3E2632',
  accent: '#F47296',
  accentInk: '#240711',
  accentSoft: '#351926',
  accentOnDark: '#F6C177',
  signal: '#FF8A65',
  nightBar: '#9B6B8F',
};

const ROMANTIC_LIGHT_PALETTE: CardPalette = {
  paper: '#FDF7F8',
  surface: '#FFFFFF',
  surfaceAlt: '#F6E8EC',
  dark: '#2D141E',
  ink: '#261119',
  muted: '#6E4C58',
  border: '#E9D3DA',
  accent: '#BE185D',
  accentInk: '#FFFFFF',
  accentSoft: '#FDE8EE',
  accentOnDark: '#F6C177',
  signal: '#D9466E',
  nightBar: '#8B5A78',
};

function getCardPalette(theme: CardTheme, style?: NominationStyle): CardPalette {
  if (style === 'love') {
    return theme === 'dark' ? ROMANTIC_DARK_PALETTE : ROMANTIC_LIGHT_PALETTE;
  }
  return theme === 'dark' ? DARK_PALETTE : LIGHT_PALETTE;
}

function toneColors(
  tone: NominationTone,
  palette: CardPalette,
  theme: CardTheme,
): {
  headerBg: string;
  headerFg: string;
  badgeBg: string;
  badgeFg: string;
} {
  if (theme === 'dark') {
    switch (tone) {
      case 'rose':
        return {
          headerBg: '#3D1A28',
          headerFg: '#FAF2F4',
          badgeBg: '#F47296',
          badgeFg: '#240711',
        };
      case 'cobalt':
        return {
          headerBg: '#1F3A28',
          headerFg: '#F4F6F8',
          badgeBg: palette.accent,
          badgeFg: palette.accentInk,
        };
      case 'coral':
        return {
          headerBg: '#3A2318',
          headerFg: '#F4F6F8',
          badgeBg: palette.signal,
          badgeFg: '#0C0D10',
        };
      case 'lime':
      case 'ink':
      default:
        return {
          headerBg: '#1E2129',
          headerFg: '#F4F6F8',
          badgeBg: palette.accent,
          badgeFg: palette.accentInk,
        };
    }
  }

  switch (tone) {
    case 'rose':
      return {
        headerBg: '#BE185D',
        headerFg: '#FFFFFF',
        badgeBg: '#FFF1F5',
        badgeFg: '#261119',
      };
    case 'cobalt':
      return {
        headerBg: palette.accent,
        headerFg: '#FFFFFF',
        badgeBg: palette.accentOnDark,
        badgeFg: palette.ink,
      };
    case 'coral':
      return {
        headerBg: palette.signal,
        headerFg: '#FFFFFF',
        badgeBg: palette.surface,
        badgeFg: palette.ink,
      };
    case 'lime':
    case 'ink':
    default:
      return {
        headerBg: palette.dark,
        headerFg: '#FFFFFF',
        badgeBg: palette.accentOnDark,
        badgeFg: palette.ink,
      };
  }
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
      continue;
    }

    if (current) {
      lines.push(current);
    }
    if (ctx.measureText(word).width > maxWidth) {
      let chunk = '';
      for (const ch of Array.from(word)) {
        if (ctx.measureText(chunk + ch).width > maxWidth) {
          lines.push(chunk);
          chunk = ch;
          if (lines.length >= maxLines) {
            break;
          }
        } else {
          chunk += ch;
        }
      }
      current = chunk;
    } else {
      current = word;
    }

    if (lines.length >= maxLines) {
      break;
    }
  }

  if (current && lines.length < maxLines) {
    lines.push(current);
  }

  if (lines.length > maxLines) {
    lines.length = maxLines;
  }

  if (lines.length === maxLines && words.length > 0) {
    const joinedAll = words.join(' ');
    const joinedLines = lines.join(' ');
    if (joinedLines.length < joinedAll.length) {
      const last = lines[maxLines - 1] ?? '';
      let trimmed = last;
      while (
        trimmed.length > 1 &&
        ctx.measureText(`${trimmed}…`).width > maxWidth
      ) {
        trimmed = trimmed.slice(0, -1);
      }
      lines[maxLines - 1] = `${trimmed}…`;
    }
  }

  return lines;
}

function drawTextBlock(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines: number,
  scale = CARD_TEXT_SCALE,
): number {
  lineHeight *= scale;
  const lines = wrapTextLines(ctx, text, maxWidth, maxLines);
  lines.forEach((line, idx) => {
    ctx.fillText(line, x, y + idx * lineHeight);
  });
  return y + lines.length * lineHeight;
}

function drawCleanCard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string,
  borderColor: string,
  borderWidth = 2,
): void {
  ctx.fillStyle = fill;
  drawRoundedRect(ctx, x, y, w, h, r);
  ctx.fill();
  if (borderWidth > 0) {
    ctx.lineWidth = borderWidth;
    ctx.strokeStyle = borderColor;
    ctx.stroke();
  }
}

function drawSlideChrome(
  ctx: CanvasRenderingContext2D,
  baseW: number,
  baseH: number,
  kicker: string,
  chatName: string,
  periodLabel: string,
  palette: CardPalette,
): { x: number; y: number; w: number; bottomY: number } {
  const pad = baseW > 1400 ? 84 : 64;
  ctx.fillStyle = palette.paper;
  ctx.fillRect(0, 0, baseW, baseH);

  ctx.textBaseline = 'middle';
  ctx.font = cardFont(700, 21);
  ctx.fillStyle = palette.accentSoft;
  drawRoundedRect(ctx, pad, pad - 4, ctx.measureText(kicker).width + 40, 42, 21);
  ctx.fill();

  ctx.fillStyle = palette.accent;
  ctx.fillText(kicker, pad + 20, pad + 17);

  ctx.fillStyle = palette.muted;
  ctx.font = cardFont(600, 22);
  ctx.textAlign = 'right';
  ctx.fillText('Чат-Итоги', baseW - pad, pad + 17);
  ctx.textAlign = 'left';

  ctx.textBaseline = 'top';
  const footerY = baseH - pad - 28;
  ctx.fillStyle = palette.muted;
  ctx.font = cardFont(600, 21);
  drawTextBlock(
    ctx,
    `${chatName} · ${periodLabel}`,
    pad,
    footerY,
    baseW - pad * 2,
    26,
    1,
  );

  return {
    x: pad,
    y: pad + 72,
    w: baseW - pad * 2,
    bottomY: footerY - 24,
  };
}

function drawNominationContent(
  ctx: CanvasRenderingContext2D,
  nomination: NominationCard,
  chatName: string,
  periodLabel: string,
  baseW: number,
  baseH: number,
  theme: CardTheme,
  nominationStyle?: NominationStyle,
): void {
  const palette = getCardPalette(theme, nominationStyle);
  const isWide = baseW > 1400;
  const isSquare = baseW === baseH;
  const isStory = baseH >= 1700;

  ctx.fillStyle = palette.paper;
  ctx.fillRect(0, 0, baseW, baseH);

  const margin = isWide ? 72 : 56;
  const cardX = margin;
  const cardY = isStory ? 110 : 54;
  const cardW = baseW - margin * 2;
  const cardH = baseH - cardY - (isStory ? 110 : 54);

  drawCleanCard(
    ctx,
    cardX,
    cardY,
    cardW,
    cardH,
    30,
    palette.surface,
    palette.border,
    2,
  );

  const headerTone = toneColors(nomination.tone, palette, theme);
  const headerH = isStory ? 432 : isWide ? 250 : isSquare ? 232 : 270;

  ctx.save();
  drawRoundedRect(ctx, cardX + 1, cardY + 1, cardW - 2, headerH, 28);
  ctx.clip();
  ctx.fillStyle = headerTone.headerBg;
  ctx.fillRect(cardX, cardY, cardW, headerH);
  ctx.restore();

  const innerX = cardX + 52;
  const innerW = cardW - 104;

  ctx.fillStyle = headerTone.badgeBg;
  drawRoundedRect(ctx, innerX, cardY + 36, isStory ? 420 : 350, 50, 25);
  ctx.fill();

  ctx.fillStyle = headerTone.badgeFg;
  ctx.font = cardFont(700, isStory ? 27 : 21);
  ctx.textBaseline = 'middle';
  ctx.fillText('Чат-Итоги · Номинация', innerX + 20, cardY + 61);

  ctx.textBaseline = 'top';
  ctx.fillStyle = headerTone.headerFg;
  const titleLines = isStory ? 3 : 2;
  let titleSize = isStory ? 74 : isSquare ? 44 : 50;
  ctx.font = cardFont(700, titleSize, DISPLAY_FONT_STACK);
  while (titleSize > 28 && wrapTextLines(ctx, nomination.title, innerW, titleLines + 1).length > titleLines) {
    ctx.font = cardFont(700, --titleSize, DISPLAY_FONT_STACK);
  }
  drawTextBlock(
    ctx,
    nomination.title,
    innerX,
    cardY + 102,
    innerW,
    titleSize * 1.16,
    titleLines,
  );

  let cursorY = cardY + headerH + (isStory ? (nomination.quote ? 54 : 100) : 28);

  const footerBoxH = isStory ? 212 : 124;
  const footerY = cardY + cardH - footerBoxH - 86;

  if (isWide) {
    // 2 колонки для 16:9
    const colW = (innerW - 48) / 2;
    ctx.fillStyle = palette.muted;
    ctx.font = cardFont(600, 22);
    ctx.fillText('Победитель номинации', innerX, cursorY);
    ctx.fillStyle = palette.ink;
    ctx.font = cardFont(700, 58);
    const afterName = drawTextBlock(
      ctx,
      nomination.winnerName,
      innerX,
      cursorY + 38,
      colW,
      66,
      2,
    );
    ctx.fillStyle = palette.accent;
    ctx.font = cardFont(700, 34);
    drawTextBlock(
      ctx,
      nomination.metricValue,
      innerX,
      afterName + 16,
      colW,
      44,
      2,
    );

    const rightX = innerX + colW + 48;
    ctx.fillStyle = palette.ink;
    ctx.font = cardFont(400, 28);
    let ry = drawTextBlock(
      ctx,
      nomination.comment,
      rightX,
      cursorY + 10,
      colW,
      40,
      4,
    );
    if (nomination.quote) {
      ry += 24;
      ctx.fillStyle = palette.paper;
      drawRoundedRect(ctx, rightX, ry, colW, 182, 16);
      ctx.fill();
      ctx.fillStyle = palette.accent;
      ctx.fillRect(rightX, ry, 8, 182);
      ctx.fillStyle = palette.ink;
      ctx.font = cardFont(500, 24);
      drawTextBlock(
        ctx,
        `«${nomination.quote}»`,
        rightX + 24,
        ry + 20,
        colW - 40,
        32,
        4,
      );
    }
  } else {
    ctx.fillStyle = palette.muted;
    ctx.font = cardFont(600, isStory ? 30 : 23);
    ctx.fillText('Победитель номинации', innerX, cursorY);
    cursorY += isStory ? 56 : 40;

    ctx.fillStyle = palette.ink;
    ctx.font = cardFont(700, isStory ? 92 : isSquare ? 52 : 58);
    cursorY = drawTextBlock(
      ctx,
      nomination.winnerName,
      innerX,
      cursorY,
      innerW,
      isStory ? 103 : 62,
      2,
    );

    cursorY += isStory ? 24 : 12;
    ctx.fillStyle = palette.accent;
    ctx.font = cardFont(700, isStory ? 49 : 34);
    cursorY = drawTextBlock(
      ctx,
      nomination.metricValue,
      innerX,
      cursorY,
      innerW,
      isStory ? 57 : 42,
      2,
    );

    cursorY += isStory ? (nomination.quote ? 48 : 86) : 18;
    ctx.fillStyle = palette.ink;
    const commentStep = isStory ? (nomination.quote ? 51 : 57) : 36;
    ctx.font = cardFont(400, isStory ? (nomination.quote ? 39 : 44) : 27);
    cursorY = drawTextBlock(
      ctx,
      nomination.comment,
      innerX,
      cursorY,
      innerW,
      commentStep,
      Math.min(isSquare ? 3 : 5, Math.floor((footerY - cursorY - 14) / (commentStep * CARD_TEXT_SCALE))),
    );

    if (nomination.quote && !isSquare && footerY - cursorY > 120) {
      cursorY += 22;
      const quoteBoxH = Math.min(isStory ? 310 : 192, footerY - cursorY - 20);
      const quoteStep = isStory ? 40 : 32;
      ctx.fillStyle = palette.paper;
      drawRoundedRect(ctx, innerX, cursorY, innerW, quoteBoxH, 16);
      ctx.fill();
      ctx.fillStyle = palette.accent;
      ctx.fillRect(innerX, cursorY, 8, quoteBoxH);

      ctx.fillStyle = palette.ink;
      ctx.font = cardFont(500, isStory ? 32 : 24);
      drawTextBlock(
        ctx,
        `«${nomination.quote}»`,
        innerX + 24,
        cursorY + 20,
        innerW - 44,
        quoteStep,
        Math.floor((quoteBoxH - 32) / (quoteStep * CARD_TEXT_SCALE)),
      );
    }
  }

  drawCleanCard(
    ctx,
    innerX,
    footerY,
    innerW,
    footerBoxH,
    14,
    palette.paper,
    palette.border,
    1.5,
  );

  ctx.fillStyle = palette.muted;
  ctx.font = cardFont(500, isStory ? 28 : 20);
  drawTextBlock(
    ctx,
    `Как посчитано: ${nomination.formula}`,
    innerX + 18,
    footerY + 16,
    innerW - 36,
    isStory ? 37 : 27,
    isStory ? 4 : 3,
  );

  ctx.fillStyle = palette.ink;
  ctx.font = cardFont(600, 22);
  drawTextBlock(
    ctx,
    `${chatName} · ${periodLabel}`,
    innerX,
    cardY + cardH - 60,
    innerW,
    28,
    1,
  );
}

function drawDetailSlide(
  ctx: CanvasRenderingContext2D,
  slide: StorySlide,
  report: AnalysisReport,
  area: ReturnType<typeof drawSlideChrome>,
  palette: CardPalette,
  format: CardFormatKey,
): boolean {
  const { x, w, bottomY } = area;
  const story = format === '9:16';
  const wide = format === '16:9';
  const compact = wide || format === '1:1';
  const top = area.y + (story ? 152 : 112);
  const height = bottomY - top;
  const offset = slide.monthOffset;
  const months = offset === undefined ? [] : report.monthly.slice(offset, offset + 12);

  function label(text: string, left: number, y: number, width: number, size: number,
    color = palette.ink, weight = 600, family = FONT_STACK) {
    ctx.fillStyle = color;
    ctx.font = cardFont(weight, size, family);
    drawTextBlock(ctx, text, left, y, width, size * 1.25, 1);
  }

  function heading(text: string) {
    label(text, x, area.y + 12, w, story ? 45 : 38, palette.ink, 700, DISPLAY_FONT_STACK);
  }

  function panel(left: number, y: number, width: number, h: number) {
    drawCleanCard(ctx, left, y, width, h, 18, palette.surface, palette.border);
  }

  if (slide.ranking) {
    heading(slide.kind === 'quiet' ? 'Кто писал реже всего' : 'Кто писал чаще всего');
    const rows = slide.ranking;
    const columns = [0.26, 0.38, 0.49, 0.61, 0.75, 0.85, 0.995];
    const headers = ['Сообщ.', 'Доля', 'Слов', 'Слов/сооб.', 'Дней', 'Ответ¹'];
    if (!story) {
      label('Участник', x + 14, top, w * 0.24, 18, palette.muted);
      headers.forEach((h, j) => label(h, x + w * columns[j]!, top, 0.14 * w, 18, palette.muted));
    }
    const start = top + (story ? 0 : 48);
    const step = Math.min(story ? 204 : 112, (bottomY - start - 52) / rows.length);
    rows.forEach((p, i) => {
      const y = start + i * step;
      panel(x, y, w, step - 9);
      const stats = [
        formatInt(p.messageCount), formatDecimal(p.sharePercent) + '%', formatInt(p.wordCount),
        formatDecimal(p.avgWordsPerMessage), formatInt(p.activeDays),
        p.medianReplySec === null ? '—' : formatDurationRu(p.medianReplySec),
      ];
      if (!story) {
        const rowY = y + (step - 38) / 2;
        label((i + 1) + '. ' + p.name, x + 14, rowY, w * 0.26 - 24, 21, palette.ink, 700);
        stats.forEach((v, j) => {
          const width = w * (columns[j + 1]! - columns[j]!) - 8;
          ctx.font = cardFont(700, 21);
          ctx.fillStyle = j === 0 ? palette.accent : palette.ink;
          ctx.fillText(v, x + w * columns[j]!, rowY, width);
        });
      } else {
        label((i + 1) + '. ' + p.name, x + 23, y + 17, w * 0.52, 32, palette.ink, 800);
        ctx.fillStyle = palette.accent;
        ctx.font = cardFont(700, 29);
        ctx.textAlign = 'right';
        ctx.fillText(stats[0] + ' сообщ. · ' + stats[1], x + w - 22, y + 19, w * 0.42);
        ctx.textAlign = 'left';
        ctx.fillStyle = palette.ink;
        ctx.font = cardFont(500, 26);
        ctx.fillText('Слов ' + stats[2] + '    ·    Слов/сооб. ' + stats[3] + '    ·    Дней ' + stats[4] +
          '    ·    Ответ¹ ' + stats[5], x + 23, y + (step - 38) * 0.68, w - 46);
      }
    });
    label('¹ Медиана ответа в пределах 6 ч · «—» меньше 5 ответов', x, start + rows.length * step + 8,
      w, story ? 24 : 20, palette.muted);
    return true;
  }

  if (slide.kind === 'words' || slide.kind === 'months' || slide.kind === 'weekdays') {
    const words = slide.kind === 'words';
    heading(words ? 'Частые слова' : 'Сообщения в чате');
    const rows = words ? report.topWords.map((item) => ({ label: item.word, count: item.count }))
      : slide.kind === 'months' ? months : report.weekdays;
    const max = Math.max(1, ...rows.map((row) => row.count));
    const step = Math.min(story ? 185 : 134, height / rows.length);
    const nameW = w * (words ? 0.38 : 0.22);
    const barW = w - nameW - 194;
    rows.forEach((row, i) => {
      const y = top + step * (i + 0.5);
      const size = story ? 32 : compact ? 23 : 28;
      const color = row.count === max ? palette.accent : palette.ink;
      label(row.label, x, y - size * 0.7, nameW - 18, size, color, 700);
      ctx.fillStyle = palette.surfaceAlt;
      drawRoundedRect(ctx, x + nameW, y - 11, barW, 22, 11);
      ctx.fill();
      if (row.count) {
        ctx.fillStyle = row.count === max ? palette.accentOnDark : palette.accent;
        drawRoundedRect(ctx, x + nameW, y - 11, barW * row.count / max, 22, 11);
        ctx.fill();
      }
      ctx.textAlign = 'right';
      ctx.fillStyle = color;
      ctx.font = cardFont(700, size);
      ctx.fillText(formatInt(row.count), x + w, y - size * 0.7, 178);
      ctx.textAlign = 'left';
    });
    return true;
  }

  if (slide.kind === 'heatmap') {
    heading('Активность по дням');
    const counts = new Map(report.daily.map((day) => [day.dateKey, day.count]));
    const max = report.general.busiestDay?.count ?? 1;
    const blocks = story ? 2 : 1;
    const cols = Math.ceil(31 / blocks);
    const dx = (w - 135) / cols;
    const dy = Math.min(dx + 16, ((height - 110) / blocks - 72) / months.length);
    for (let block = 0; block < blocks; block += 1) {
      const start = top + block * (months.length * dy + 72);
      for (let col = 0; col < cols; col += 1) {
        const day = block * cols + col + 1;
        if (day > 31) break;
        const left = x + 135 + dx * col;
        if (story || col % 3 === 0) label(String(day), left, start, dx, story ? 23 : 17, palette.muted);
        months.forEach((m, i) => {
          const y = start + 44 + i * dy;
          if (!col) label(m.label, x, y, 129, story ? 25 : 19);
          const [year, month] = m.monthKey.split('-').map(Number);
          if (day > new Date(Date.UTC(year!, month!, 0)).getUTCDate()) return;
          const count = counts.get(m.monthKey + '-' + String(day).padStart(2, '0')) ?? 0;
          ctx.fillStyle = count ? palette.accent : palette.border;
          ctx.globalAlpha = count ? 0.22 + 0.78 * Math.sqrt(count / max) : 1;
          drawRoundedRect(ctx, left, y, dx - 4, dy - 6, 5);
          ctx.fill();
          ctx.globalAlpha = 1;
        });
      }
    }
    const end = top + blocks * (months.length * dy + 72);
    label('Чем ярче ячейка, тем больше сообщений', x, end, w, 25, palette.muted);
    label('Максимум за день — ' + formatInt(max), x, end + 42, w, 29, palette.accent, 700);
    return true;
  }

  if (slide.kind === 'books' || slide.kind === 'milestones') {
    const books = slide.kind === 'books';
    heading(books ? 'Если издать наш чат' : 'Главные события');
    const entries = books ? report.scaleMetrics.map((m) => [m.label, m.value, m.formula])
      : report.milestones.map((m) => [m.dateLabel, m.title, m.detail]);
    const step = Math.min(story ? 340 : 232, height / entries.length);
    entries.forEach(([caption, title, detail], i) => {
      const y = top + i * step;
      panel(x, y, w, step - 12);
      const large = step > 215;
      label(caption!, x + 26, y + (large ? 24 : 10), w - 52, large ? 26 : 18, palette.muted);
      label(title!, x + 26, y + (large ? 73 : 40), w - 52, large ? 36 : 24, palette.accent, 700, DISPLAY_FONT_STACK);
      ctx.fillStyle = palette.ink;
      ctx.font = cardFont(500, large ? 25 : 19);
      drawTextBlock(ctx, detail!, x + 26, y + (large ? 138 : 80), w - 52, large ? 30 : 23, 2);
    });
    return true;
  }

  const fp = slide.portrait;
  if (!fp) return false;
  heading(fp.participantName);
  label(fp.roleTitle, x, top - 20, w, story ? 36 : 27, palette.accent, 700);
  const stats = [
    ['Пик активности', formatHourLabel(fp.peakHour)],
    ['Слов в сообщении', formatDecimal(fp.avgWordsPerMessage)],
    ['Вопросов', fp.questionSharePercent + '%'],
    ['Реплик со смехом', formatInt(fp.laughCount)],
    ['Медиана ответа', fp.medianReplySec === null ? 'Мало данных' : formatDurationRu(fp.medianReplySec)],
    ['Частые эмодзи', fp.topEmojis.map((e) => e.emoji).join('  ') || '—'],
  ];
  const step = story ? 300 : compact ? 154 : 200;
  const colW = (w - 20) / 2;
  stats.forEach(([caption, value], i) => {
    const left = x + (i % 2) * (colW + 20);
    const y = top + 60 + Math.floor(i / 2) * step;
    panel(left, y, colW, step - 16);
    label(caption!, left + 24, y + step * 0.16, colW - 48, story ? 27 : 23, palette.muted);
    ctx.fillStyle = palette.ink;
    ctx.font = cardFont(700, story ? 50 : 34);
    ctx.fillText(value!, left + 24, y + step * 0.46, colW - 48);
  });
  const y = top + 70 + 3 * step;
  label('Характерные слова', x, y, w, story ? 29 : 23, palette.muted);
  ctx.font = cardFont(700, story ? 38 : 28);
  ctx.fillStyle = palette.accent;
  drawTextBlock(ctx, fp.characteristicWords.map((item) => item.word).join(' · ') ||
    'Пока нет устойчивых отличий', x, y + 50, w, story ? 52 : 36, story ? 4 : 2);
  return true;
}

/**
 * Рендерит любой слайд истории в выбранном формате и точном разрешении.
 */
export function renderStorySlideCanvas(
  slide: StorySlide,
  report: AnalysisReport,
  formatKey: CardFormatKey,
  targetWidth: number,
  targetHeight: number,
  theme: CardTheme = 'dark',
): HTMLCanvasElement {
  const spec = CARD_FORMATS[formatKey];
  const baseW = spec.baseWidth;
  const baseH = spec.baseHeight;
  const isWide = formatKey === '16:9';
  const isSquare = formatKey === '1:1';
  const isStory = formatKey === '9:16';
  const palette = getCardPalette(theme, report.nominationStyle);
  const periodLabel = `${formatDateRu(report.dateFrom)} — ${formatDateRu(report.dateTo)}`;

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D недоступен');
  }

  ctx.scale(targetWidth / baseW, targetHeight / baseH);

  if (slide.kind === 'nomination' && slide.nomination) {
    drawNominationContent(
      ctx,
      slide.nomination,
      report.chatName,
      periodLabel,
      baseW,
      baseH,
      theme,
      report.nominationStyle,
    );
    return canvas;
  }

  const area = drawSlideChrome(
    ctx,
    baseW,
    baseH,
    slide.portrait ? 'Речевой портрет' : slide.title,
    report.chatName,
    periodLabel,
    palette,
  );

  if (slide.kind === 'cover') {
    const heroH = isStory ? 620 : isWide ? 440 : 460;
    const hy = area.y + Math.max(20, (area.bottomY - area.y - heroH - 220) / 2);

    drawCleanCard(
      ctx,
      area.x,
      hy,
      area.w,
      heroH,
      28,
      palette.surface,
      palette.border,
      2,
    );

    const coverBadge =
      report.nominationStyle === 'love'
        ? `Любимые · ${formatChatTypeRu(report.chatType)}`
        : formatChatTypeRu(report.chatType);
    ctx.font = cardFont(700, 22);
    const badgeW = Math.min(area.w - 96, Math.max(300, ctx.measureText(coverBadge).width + 44));
    ctx.fillStyle = palette.accentSoft;
    drawRoundedRect(ctx, area.x + 48, hy + 46, badgeW, 44, 22);
    ctx.fill();
    ctx.fillStyle = palette.accent;
    ctx.textBaseline = 'middle';
    ctx.fillText(coverBadge, area.x + 68, hy + 68, badgeW - 36);

    ctx.textBaseline = 'top';
    ctx.fillStyle = palette.ink;
    ctx.font = cardFont(700, isStory ? 74 : 62, DISPLAY_FONT_STACK);
    const afterTitle = drawTextBlock(
      ctx,
      report.chatName,
      area.x + 48,
      hy + 124,
      area.w - 96,
      isStory ? 84 : 70,
      3,
    );

    ctx.fillStyle = palette.muted;
    ctx.font = cardFont(500, 28);
    ctx.fillText(periodLabel, area.x + 48, Math.max(afterTitle + 28, hy + heroH - 84));

    // Две быстрые цифры под обложкой
    const tileY = hy + heroH + 24;
    const tileW = (area.w - 20) / 2;
    const tileH = 160;
    const coverStats = [
      {
        label: 'Сообщений в периоде',
        val: formatInt(report.general.totalMessages),
      },
      {
        label: 'Участников и активных дней',
        val: `${formatInt(report.participantCount)} · ${formatInt(report.general.activeDays)} дн.`,
      },
    ];
    coverStats.forEach((st, idx) => {
      const tx = area.x + idx * (tileW + 20);
      drawCleanCard(
        ctx,
        tx,
        tileY,
        tileW,
        tileH,
        20,
        palette.surface,
        palette.border,
        2,
      );
      ctx.fillStyle = palette.muted;
      ctx.font = cardFont(600, 22);
      ctx.fillText(st.label, tx + 28, tileY + 28);
      ctx.fillStyle = palette.accent;
      ctx.font = cardFont(700, 44);
      ctx.fillText(st.val, tx + 28, tileY + 76);
    });
    return canvas;
  }

  if (slide.kind === 'scale') {
    ctx.fillStyle = palette.ink;
    ctx.font = cardFont(700, isStory ? 56 : 46, DISPLAY_FONT_STACK);
    const afterH = drawTextBlock(
      ctx,
      'Масштаб переписки в цифрах',
      area.x,
      area.y + 10,
      area.w,
      62,
      2,
    );

    const gridY = afterH + 36;
    const gap = 20;
    const boxW = (area.w - gap) / 2;
    const boxH = isStory ? 420 : isSquare ? 240 : 250;

    const pagesMetric = report.scaleMetrics.find((m) => m.id === 'pages');
    const readMetric = report.scaleMetrics.find((m) => m.id === 'read_time');
    const tiles = [
      {
        label: 'Всего сообщений',
        val: formatInt(report.general.totalMessages),
        sub: `~${formatInt(report.general.avgMessagesPerActiveDay)} в активный день`,
      },
      {
        label: 'Написано слов',
        val:
          report.general.totalWords > 0
            ? formatInt(report.general.totalWords)
            : '—',
        sub: pagesMetric
          ? `примерно ${pagesMetric.value}${readMetric ? ` · чтение ${readMetric.value}` : ''}`
          : 'без учёта URL и служебных событий',
      },
      {
        label: 'Активные дни',
        val: formatInt(report.general.activeDays),
        sub: `${report.general.activeDaysPercent}% выбранного диапазона`,
      },
      {
        label: 'Рекордная серия дней',
        val: `${formatInt(report.general.longestDayStreak)} ${pluralize(report.general.longestDayStreak, 'день', 'дня', 'дней')}`,
        sub: 'подряд без единого пропуска',
      },
    ];

    tiles.forEach((tile, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const tx = area.x + col * (boxW + gap);
      const ty = gridY + row * (boxH + gap);
      drawCleanCard(
        ctx,
        tx,
        ty,
        boxW,
        boxH,
        22,
        palette.surface,
        palette.border,
        2,
      );
      ctx.fillStyle = palette.muted;
      ctx.font = cardFont(600, 23);
      ctx.fillText(tile.label, tx + 28, ty + 30);

      ctx.fillStyle = idx === 0 ? palette.accent : palette.ink;
      ctx.font = cardFont(700, isStory ? 62 : 50);
      drawTextBlock(ctx, tile.val, tx + 28, ty + (isStory ? 148 : 84), boxW - 56, 62, 1);

      ctx.fillStyle = palette.muted;
      ctx.font = cardFont(500, 21);
      drawTextBlock(ctx, tile.sub, tx + 28, ty + boxH - 78, boxW - 56, 26, 2);
    });
    return canvas;
  }

  if (slide.kind === 'changes' && report.periodComparison) {
    const cmp = report.periodComparison;
    ctx.fillStyle = palette.ink;
    ctx.font = cardFont(700, isStory ? 54 : 44, DISPLAY_FONT_STACK);
    const afterH = drawTextBlock(
      ctx,
      cmp.mode === 'years'
        ? `Перемены: ${cmp.first.label} → ${cmp.second.label}`
        : 'Как менялся ритм чата',
      area.x,
      area.y + 10,
      area.w,
      62,
      2,
    );

    const cardY = afterH + 34;
    const gap = 20;
    const colW = (area.w - gap) / 2;
    const colH = isStory ? 418 : 250;

    [cmp.first, cmp.second].forEach((snap, idx) => {
      const cx = area.x + idx * (colW + gap);
      drawCleanCard(
        ctx,
        cx,
        cardY,
        colW,
        colH,
        22,
        palette.surface,
        idx === 1 ? palette.accent : palette.border,
        2,
      );
      ctx.fillStyle = idx === 1 ? palette.accent : palette.muted;
      ctx.font = cardFont(700, 24);
      ctx.fillText(snap.label, cx + 28, cardY + 34);

      ctx.fillStyle = palette.ink;
      ctx.font = cardFont(700, isStory ? 56 : 46);
      drawTextBlock(
        ctx,
        formatInt(snap.messages),
        cx + 28,
        cardY + (isStory ? 140 : 90),
        colW - 56,
        58,
        1,
      );

      ctx.fillStyle = palette.muted;
      ctx.font = cardFont(500, 21);
      drawTextBlock(
        ctx,
        `~${snap.avgPerActiveDay} в день · ночь ${snap.nightSharePercent}%`,
        cx + 28,
        cardY + colH - 72,
        colW - 56,
        28,
        2,
      );
    });

    if (cmp.appearedWords.length > 0) {
      const wordsY = cardY + colH + 34;
      ctx.fillStyle = palette.muted;
      ctx.font = cardFont(600, 24);
      ctx.fillText('Новые слова второго отрезка:', area.x, wordsY);

      ctx.fillStyle = palette.ink;
      ctx.font = cardFont(600, 32, DISPLAY_FONT_STACK);
      drawTextBlock(
        ctx,
        cmp.appearedWords.map((w) => w.word).join(' · '),
        area.x,
        wordsY + 46,
        area.w,
        44,
        2,
      );
    }
    return canvas;
  }

  if (slide.kind === 'rhythm') {
    ctx.fillStyle = palette.ink;
    ctx.font = cardFont(700, isStory ? 54 : 44, DISPLAY_FONT_STACK);
    const afterH = drawTextBlock(
      ctx,
      `Пиковый час — ${formatHourLabel(report.general.peakHour)}`,
      area.x,
      area.y + 10,
      area.w,
      62,
      2,
    );

    ctx.fillStyle = palette.muted;
    ctx.font = cardFont(500, 25);
    ctx.fillText(
      `За этот час суток отправлено ${formatInt(report.general.peakHourMessages)} ${pluralize(report.general.peakHourMessages, 'сообщение', 'сообщения', 'сообщений')}`,
      area.x,
      afterH + 10,
    );

    const chartY = afterH + 74;
    const chartH = isStory ? 810 : isWide ? 340 : 355;
    drawCleanCard(
      ctx,
      area.x,
      chartY,
      area.w,
      chartH,
      22,
      palette.surface,
      palette.border,
      2,
    );

    const maxHour = Math.max(1, ...report.hourly.map((h) => h.count));
    const slotW = (area.w - 64) / 24;
    const maxBarH = chartH - 110;

    report.hourly.forEach((b, idx) => {
      const barH = Math.max(8, Math.round((b.count / maxHour) * maxBarH));
      const bx = area.x + 32 + idx * slotW + 4;
      const by = chartY + chartH - 62 - barH;
      const bw = Math.max(10, slotW - 8);
      ctx.fillStyle =
        b.hour === report.general.peakHour
          ? palette.accent
          : b.hour <= 5
            ? palette.nightBar
            : palette.border;
      drawRoundedRect(ctx, bx, by, bw, barH, 4);
      ctx.fill();

      if (idx % 3 === 0) {
        ctx.fillStyle = palette.muted;
        ctx.font = cardFont(600, 18);
        ctx.fillText(String(b.hour).padStart(2, '0'), bx, chartY + chartH - 42);
      }
    });

    if (report.general.busiestDay) {
      const dayY = chartY + chartH + 24;
      drawCleanCard(
        ctx,
        area.x,
        dayY,
        area.w,
        136,
        20,
        palette.surface,
        palette.border,
        2,
      );
      ctx.fillStyle = palette.muted;
      ctx.font = cardFont(600, 22);
      ctx.fillText('Самый активный день за период', area.x + 28, dayY + 24);
      ctx.fillStyle = palette.accent;
      ctx.font = cardFont(700, 38);
      ctx.fillText(
        `${formatDateRu(report.general.busiestDay.dateKey)} · ${formatInt(report.general.busiestDay.count)} сообщений`,
        area.x + 28,
        dayY + 64,
      );
    }
    return canvas;
  }

  if (drawDetailSlide(ctx, slide, report, area, palette, formatKey)) return canvas;

  if (slide.kind === 'vocabulary') {
    let cy = area.y + (isStory ? 200 : 16);
    if (report.wordOfYear) {
      const boxH = isStory ? 395 : 230;
      drawCleanCard(
        ctx,
        area.x,
        cy,
        area.w,
        boxH,
        24,
        palette.surface,
        palette.border,
        2,
      );
      ctx.fillStyle = palette.muted;
      ctx.font = cardFont(600, 24);
      ctx.fillText('Слово года в чате', area.x + 34, cy + 32);

      ctx.fillStyle = palette.accent;
      ctx.font = cardFont(700, isStory ? 80 : 64);
      drawTextBlock(
        ctx,
        `«${report.wordOfYear.word}»`,
        area.x + 34,
        cy + (isStory ? 130 : 78),
        area.w - 68,
        84,
        1,
      );

      ctx.fillStyle = palette.ink;
      ctx.font = cardFont(600, 25);
      ctx.fillText(
        `Встречалось ${formatInt(report.wordOfYear.count)} раз`,
        area.x + 34,
        cy + boxH - 54,
      );
      cy += boxH + 26;
    }

    if (report.topEmojis.length > 0) {
      const emH = Math.min(isStory ? 390 : 260, area.bottomY - cy);
      if (emH >= 130) {
        drawCleanCard(
          ctx,
          area.x,
          cy,
          area.w,
          emH,
          20,
          palette.surface,
          palette.border,
          2,
        );
        ctx.fillStyle = palette.muted;
        ctx.font = cardFont(600, 22);
        ctx.fillText('Главные эмодзи', area.x + 30, cy + 24);
        ctx.fillStyle = palette.ink;
        ctx.font = cardFont(700, isStory ? 58 : 40);
        const emojisStr = report.topEmojis
          .slice(0, isStory ? 8 : 6)
          .map((e) => `${e.emoji} ${formatInt(e.count)}`)
          .join('   ');
        drawTextBlock(ctx, emojisStr, area.x + 30, cy + (isStory ? 116 : 68), area.w - 60, isStory ? 80 : 56, 2);
      }
    }
    return canvas;
  }

  if (slide.kind === 'media') {
    ctx.fillStyle = palette.ink;
    ctx.font = cardFont(700, isStory ? 56 : 46, DISPLAY_FONT_STACK);
    const afterH = drawTextBlock(
      ctx,
      'Ссылки, голосовые и тишина',
      area.x,
      area.y + 10,
      area.w,
      62,
      2,
    );

    const items: Array<{ label: string; value: string }> = [];
    if (report.media.links > 0) {
      items.push({ label: 'Ссылки', value: formatInt(report.media.links) });
    }
    if (report.media.voices > 0) {
      items.push({
        label: 'Голосовые',
        value:
          report.media.voiceTotalSec > 0
            ? `${formatInt(report.media.voices)} (${formatDurationRu(report.media.voiceTotalSec)})`
            : formatInt(report.media.voices),
      });
    }
    if (report.media.photos > 0) {
      items.push({ label: 'Фотографии', value: formatInt(report.media.photos) });
    }
    if (report.media.stickers > 0) {
      items.push({ label: 'Стикеры', value: formatInt(report.media.stickers) });
    }
    if (report.media.videoNotes > 0) {
      items.push({
        label: 'Видеокружочки',
        value: formatInt(report.media.videoNotes),
      });
    }
    if (report.general.longestPause) {
      items.push({
        label: 'Самая длинная пауза',
        value: formatDurationRu(report.general.longestPause.durationSec),
      });
    }

    const shown = items.slice(0, 6);
    const cols = isWide ? 3 : 2;
    const gap = 20;
    const cardW = (area.w - gap * (cols - 1)) / cols;
    const cardH = isStory ? 310 : 180;
    const gy = afterH + 36;

    shown.forEach((it, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const cx = area.x + col * (cardW + gap);
      const cy = gy + row * (cardH + gap);
      drawCleanCard(
        ctx,
        cx,
        cy,
        cardW,
        cardH,
        20,
        palette.surface,
        palette.border,
        2,
      );
      ctx.fillStyle = palette.muted;
      ctx.font = cardFont(600, 22);
      ctx.fillText(it.label, cx + 26, cy + 28);

      ctx.fillStyle = palette.accent;
      ctx.font = cardFont(700, 38);
      drawTextBlock(ctx, it.value, cx + 26, cy + 78, cardW - 52, 46, 2);
    });
    return canvas;
  }

  if (report.coupleStats && (
    slide.kind === 'love_confessions' ||
    slide.kind === 'love_tenderness' ||
    slide.kind === 'love_rituals' ||
    slide.kind === 'love_sync'
  )) {
    const cs = report.coupleStats;
    const availH = area.bottomY - area.y;

    const drawHeader = (title: string) => {
      ctx.fillStyle = palette.ink;
      const titleSize = isStory ? 54 : isWide ? 44 : 42;
      ctx.font = cardFont(700, titleSize, DISPLAY_FONT_STACK);
      return drawTextBlock(ctx, title, area.x, area.y + 6, area.w, titleSize * 1.18, 2);
    };

    const drawSplitMeter = (
      x: number,
      y: number,
      w: number,
      h: number,
      items: Array<{ participantName: string; count: number }>,
      caption: string,
    ) => {
      drawCleanCard(ctx, x, y, w, h, 20, palette.surface, palette.border, 2);
      const total = items.reduce((s, it) => s + it.count, 0) || 1;
      const barY = y + (isStory ? 96 : 62);
      const barW = w - 56;
      const barH = isStory ? 34 : 26;
      ctx.fillStyle = palette.surfaceAlt;
      drawRoundedRect(ctx, x + 28, barY, barW, barH, barH / 2);
      ctx.fill();

      const firstItem = items[0];
      const secondItem = items[1];
      if (firstItem && firstItem.count > 0) {
        const fw = Math.max(barH, Math.round((firstItem.count / total) * barW));
        ctx.fillStyle = palette.accent;
        drawRoundedRect(ctx, x + 28, barY, Math.min(barW, fw), barH, barH / 2);
        ctx.fill();
      }
      ctx.fillStyle = palette.muted;
      ctx.font = cardFont(600, isStory ? 22 : 18);
      ctx.fillText(caption, x + 28, y + (isStory ? 30 : 20), w - 56);

      const legY = barY + barH + (isStory ? 28 : 16);
      if (firstItem) {
        ctx.fillStyle = palette.accent;
        ctx.font = cardFont(700, isStory ? 24 : 19);
        ctx.fillText(
          `${firstItem.participantName}: ${formatInt(firstItem.count)} (${Math.round((firstItem.count / total) * 100)}%)`,
          x + 28,
          legY,
          barW / 2 - 10,
        );
      }
      if (secondItem) {
        ctx.fillStyle = palette.accentOnDark;
        ctx.font = cardFont(700, isStory ? 24 : 19);
        ctx.textAlign = 'right';
        ctx.fillText(
          `${secondItem.participantName}: ${formatInt(secondItem.count)} (${Math.round((secondItem.count / total) * 100)}%)`,
          x + w - 28,
          legY,
          barW / 2 - 10,
        );
        ctx.textAlign = 'left';
      }
    };

    if (slide.kind === 'love_confessions') {
      const lc = cs.loveConfessions;
      let cy = drawHeader('Признания в любви') + (isStory ? 28 : 16);
      const heroH = isStory ? 390 : isWide ? 220 : 240;
      drawCleanCard(ctx, area.x, cy, area.w, heroH, 26, palette.dark, palette.border, 2);
      ctx.fillStyle = palette.accent;
      ctx.font = cardFont(700, isStory ? 112 : 76, DISPLAY_FONT_STACK);
      ctx.fillText(formatInt(lc.totalMessages), area.x + 40, cy + (isStory ? 44 : 26), area.w - 80);
      ctx.fillStyle = palette.ink;
      ctx.font = cardFont(600, isStory ? 30 : 24);
      ctx.fillText(
        pluralize(lc.totalMessages, 'сообщение с признанием', 'сообщения с признаниями', 'сообщений с признаниями'),
        area.x + 40,
        cy + (isStory ? 210 : 132),
        area.w - 80,
      );
      const firstNote = lc.firstConfession
        ? `Первое в срезе: ${formatDateRu(lc.firstConfession.dateKey)} (${lc.firstConfession.participantName}) · Дней с «люблю»: ${formatInt(lc.loveDaysCount)}`
        : `Дней с признаниями: ${formatInt(lc.loveDaysCount)}`;
      ctx.fillStyle = palette.muted;
      ctx.font = cardFont(500, isStory ? 22 : 18);
      drawTextBlock(ctx, firstNote, area.x + 40, cy + (isStory ? 276 : 174), area.w - 80, 28, 2);
      cy += heroH + (isStory ? 28 : 18);

      if (lc.byParticipant.length >= 2) {
        const splitH = isStory ? 220 : 148;
        drawSplitMeter(area.x, cy, area.w, splitH, lc.byParticipant, 'Кто чаще признаётся');
        cy += splitH + (isStory ? 28 : 18);
      }

      const br = lc.breakdown;
      const brItems = [
        { label: 'Признания', value: br.love, accent: true },
        { label: 'Неоднозначно', value: br.ambiguous, accent: false },
        { label: 'Отрицания', value: br.negated, accent: false },
        { label: '«Люблю пиццу»', value: br.other, accent: false },
      ];
      const remH = area.bottomY - cy;
      if (remH >= 110) {
        ctx.fillStyle = palette.muted;
        ctx.font = cardFont(600, isStory ? 22 : 18);
        ctx.fillText('Честный подсчёт без ИИ: не каждое «люблю» — признание', area.x, cy, area.w);
        cy += isStory ? 40 : 32;
        const cols = isWide ? 4 : 2;
        const gap = 16;
        const tw = (area.w - gap * (cols - 1)) / cols;
        const th = Math.min(isStory ? 190 : 128, Math.floor((area.bottomY - cy - (cols === 2 ? gap : 0)) / (4 / cols)));
        brItems.forEach((it, idx) => {
          const col = idx % cols;
          const row = Math.floor(idx / cols);
          const tx = area.x + col * (tw + gap);
          const ty = cy + row * (th + gap);
          drawCleanCard(ctx, tx, ty, tw, th, 18, palette.surface, it.accent ? palette.accent : palette.border, 2);
          ctx.fillStyle = palette.muted;
          ctx.font = cardFont(600, isStory ? 20 : 16);
          ctx.fillText(it.label, tx + 22, ty + 18, tw - 44);
          ctx.fillStyle = it.accent ? palette.accent : palette.ink;
          ctx.font = cardFont(700, isStory ? 46 : 34);
          ctx.fillText(formatInt(it.value), tx + 22, ty + Math.max(46, th * 0.44), tw - 44);
        });
      }
      return canvas;
    }

    if (slide.kind === 'love_tenderness') {
      const cyStart = drawHeader('Нежность и сердечки') + (isStory ? 30 : 18);
      const gap = 22;
      const bodyH = area.bottomY - cyStart;
      const cardW = isStory ? area.w : (area.w - gap) / 2;
      const cardH = isStory
        ? Math.min(540, Math.floor((bodyH - gap - 180) / 2))
        : Math.min(460, bodyH - (bodyH > 540 ? 150 : 0));

      // Карточка 1: Ласковые обращения
      drawCleanCard(ctx, area.x, cyStart, cardW, cardH, 24, palette.surface, palette.border, 2);
      ctx.fillStyle = palette.muted;
      ctx.font = cardFont(600, isStory ? 24 : 20);
      ctx.fillText('Ласковые обращения', area.x + 30, cyStart + 28, cardW - 60);
      ctx.fillStyle = palette.accent;
      ctx.font = cardFont(700, isStory ? 76 : 56, DISPLAY_FONT_STACK);
      ctx.fillText(formatInt(cs.cuteWords.total), area.x + 30, cyStart + (isStory ? 78 : 66), cardW - 60);
      const cuteList = cs.cuteWords.topWords.slice(0, 5);
      let wy = cyStart + (isStory ? 200 : 162);
      cuteList.forEach((w) => {
        if (wy + 38 > cyStart + cardH - 18) return;
        ctx.fillStyle = palette.ink;
        ctx.font = cardFont(600, isStory ? 27 : 21);
        ctx.fillText(w.word, area.x + 30, wy, cardW - 140);
        ctx.fillStyle = palette.accentOnDark;
        ctx.textAlign = 'right';
        ctx.fillText(formatInt(w.count), area.x + cardW - 30, wy, 90);
        ctx.textAlign = 'left';
        wy += isStory ? 52 : 42;
      });

      // Карточка 2: Сердечки и поцелуи
      const c2x = isStory ? area.x : area.x + cardW + gap;
      const c2y = isStory ? cyStart + cardH + gap : cyStart;
      drawCleanCard(ctx, c2x, c2y, cardW, cardH, 24, palette.surface, palette.border, 2);
      ctx.fillStyle = palette.muted;
      ctx.font = cardFont(600, isStory ? 24 : 20);
      ctx.fillText('Сердечки и поцелуи', c2x + 30, c2y + 28, cardW - 60);
      ctx.fillStyle = palette.accent;
      ctx.font = cardFont(700, isStory ? 76 : 56, DISPLAY_FONT_STACK);
      ctx.fillText(formatInt(cs.hearts.total), c2x + 30, c2y + (isStory ? 78 : 66), cardW - 60);
      const emList = cs.hearts.topEmojis
        .slice(0, 6)
        .map((e) => `${e.emoji} ${formatInt(e.count)}`)
        .join('   ');
      ctx.fillStyle = palette.ink;
      ctx.font = cardFont(600, isStory ? 40 : 30);
      drawTextBlock(
        ctx,
        emList || '—',
        c2x + 30,
        c2y + (isStory ? 220 : 176),
        cardW - 60,
        isStory ? 62 : 48,
        3,
      );

      const tendY = isStory ? c2y + cardH + gap : cyStart + cardH + gap;
      if (cs.tenderness.length >= 2 && area.bottomY - tendY >= 120) {
        const tendH = Math.min(isStory ? 220 : 140, area.bottomY - tendY);
        drawCleanCard(ctx, area.x, tendY, area.w, tendH, 22, palette.dark, palette.border, 2);
        ctx.fillStyle = palette.accentOnDark;
        ctx.font = cardFont(600, isStory ? 22 : 18);
        ctx.fillText('Индекс нежности (баллов на 100 сообщений)', area.x + 30, tendY + 24, area.w - 60);
        const colW = (area.w - 60) / 2;
        cs.tenderness.slice(0, 2).forEach((t, idx) => {
          const tx = area.x + 30 + idx * colW;
          ctx.fillStyle = palette.ink;
          ctx.font = cardFont(700, isStory ? 34 : 26);
          ctx.fillText(
            `${t.participantName}: ${formatDecimal(t.scorePer100)}`,
            tx,
            tendY + (isStory ? 96 : 68),
            colW - 18,
          );
        });
      }
      return canvas;
    }

    if (slide.kind === 'love_rituals') {
      let cy = drawHeader('Наши ритуалы') + (isStory ? 28 : 16);
      const nonZero = cs.rituals.filter((r) => r.total > 0).slice(0, 6);
      const cols = isWide ? 3 : 2;
      const rows = Math.max(1, Math.ceil(nonZero.length / cols));
      const gap = 18;
      const bottomReserve = isStory ? 260 : 168;
      const gridH = Math.max(160, area.bottomY - cy - bottomReserve - gap);
      const cellW = (area.w - gap * (cols - 1)) / cols;
      const cellH = Math.min(isStory ? 290 : 190, Math.floor((gridH - gap * (rows - 1)) / rows));

      nonZero.forEach((r, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const rx = area.x + col * (cellW + gap);
        const ry = cy + row * (cellH + gap);
        drawCleanCard(ctx, rx, ry, cellW, cellH, 20, palette.surface, palette.border, 2);
        ctx.fillStyle = palette.muted;
        ctx.font = cardFont(600, isStory ? 23 : 19);
        ctx.fillText(r.label, rx + 24, ry + 22, cellW - 48);
        ctx.fillStyle = palette.accent;
        ctx.font = cardFont(700, isStory ? 56 : 42, DISPLAY_FONT_STACK);
        ctx.fillText(formatInt(r.total), rx + 24, ry + (isStory ? 76 : 58), cellW - 48);
        const leader = r.byParticipant[0];
        if (leader && leader.count > 0 && cellH >= 145) {
          ctx.fillStyle = palette.ink;
          ctx.font = cardFont(500, isStory ? 21 : 17);
          ctx.fillText(
            `Чаще: ${leader.participantName} (${formatInt(leader.count)})`,
            rx + 24,
            ry + cellH - 46,
            cellW - 48,
          );
        }
      });

      cy += rows * cellH + Math.max(0, rows - 1) * gap + gap;
      const footH = Math.min(isStory ? 230 : 150, area.bottomY - cy);
      if (footH >= 110) {
        drawCleanCard(ctx, area.x, cy, area.w, footH, 22, palette.dark, palette.border, 2);
        const halfW = (area.w - 60) / 2;
        ctx.fillStyle = palette.accentOnDark;
        ctx.font = cardFont(600, isStory ? 22 : 18);
        ctx.fillText('Баланс «Мы» vs «Я»', area.x + 30, cy + 24, halfW - 16);
        ctx.fillStyle = palette.ink;
        ctx.font = cardFont(700, isStory ? 44 : 32);
        ctx.fillText(`${cs.pronouns.weSharePercent}% «мы»`, area.x + 30, cy + (isStory ? 78 : 58), halfW - 16);
        ctx.fillStyle = palette.muted;
        ctx.font = cardFont(500, isStory ? 20 : 16);
        ctx.fillText(
          `«мы»: ${formatInt(cs.pronouns.weCount)} · «я»: ${formatInt(cs.pronouns.iCount)}`,
          area.x + 30,
          cy + footH - 42,
          halfW - 16,
        );

        const dayLeader = cs.initiative.dayFirst[0];
        ctx.fillStyle = palette.accent;
        ctx.font = cardFont(600, isStory ? 22 : 18);
        ctx.fillText('Кто пишет первым за день', area.x + 30 + halfW + 16, cy + 24, halfW - 16);
        ctx.fillStyle = palette.ink;
        ctx.font = cardFont(700, isStory ? 38 : 28);
        ctx.fillText(
          dayLeader ? dayLeader.participantName : '—',
          area.x + 30 + halfW + 16,
          cy + (isStory ? 82 : 60),
          halfW - 16,
        );
        if (dayLeader) {
          ctx.fillStyle = palette.muted;
          ctx.font = cardFont(500, isStory ? 20 : 16);
          ctx.fillText(
            `${formatInt(dayLeader.count)} дн. открыл(а) чат`,
            area.x + 30 + halfW + 16,
            cy + footH - 42,
            halfW - 16,
          );
        }
      }
      return canvas;
    }

    // love_sync
    let cy = drawHeader('Синхронность и общий язык') + (isStory ? 28 : 16);
    const sync = cs.synchrony;
    if (sync && !sync.lowData) {
      const heroH = isStory ? 300 : 200;
      const syncW = isWide ? area.w * 0.44 : area.w;
      drawCleanCard(ctx, area.x, cy, syncW, heroH, 24, palette.dark, palette.border, 2);
      ctx.fillStyle = palette.accent;
      ctx.font = cardFont(700, isStory ? 104 : 74, DISPLAY_FONT_STACK);
      ctx.fillText(`${sync.index}%`, area.x + 36, cy + (isStory ? 46 : 26), syncW - 72);
      ctx.fillStyle = palette.ink;
      ctx.font = cardFont(600, isStory ? 26 : 21);
      drawTextBlock(
        ctx,
        'Похожесть словаря, манеры письма и ритма',
        area.x + 36,
        cy + (isStory ? 190 : 126),
        syncW - 72,
        30,
        2,
      );

      const barsX = isWide ? area.x + syncW + 24 : area.x;
      const barsY = isWide ? cy : cy + heroH + 22;
      const barsW = isWide ? area.w - syncW - 24 : area.w;
      const barsH = isWide ? heroH : isStory ? 360 : 230;
      drawCleanCard(ctx, barsX, barsY, barsW, barsH, 22, palette.surface, palette.border, 2);

      const syncRows: Array<[string, number]> = [
        ['Общие слова (Жаккар)', sync.jaccardPercent],
        ['Частоты слов (косинус)', sync.cosinePercent],
        ['Стиль сообщений', sync.stylePercent],
        ['Время активности', sync.hourSimPercent],
      ];
      const step = barsH / 4;
      syncRows.forEach(([label, pct], i) => {
        const ry = barsY + i * step + (isStory ? 18 : 12);
        ctx.fillStyle = palette.ink;
        ctx.font = cardFont(600, isStory ? 22 : 17);
        ctx.fillText(label, barsX + 24, ry, barsW - 120);
        ctx.fillStyle = palette.accent;
        ctx.textAlign = 'right';
        ctx.fillText(`${pct}%`, barsX + barsW - 24, ry, 80);
        ctx.textAlign = 'left';

        const trackY = ry + (isStory ? 38 : 26);
        const trackW = barsW - 48;
        const trackH = isStory ? 16 : 10;
        ctx.fillStyle = palette.surfaceAlt;
        drawRoundedRect(ctx, barsX + 24, trackY, trackW, trackH, trackH / 2);
        ctx.fill();
        if (pct > 0) {
          ctx.fillStyle = i === 0 ? palette.accent : palette.accentOnDark;
          drawRoundedRect(
            ctx,
            barsX + 24,
            trackY,
            Math.max(trackH, Math.round((pct / 100) * trackW)),
            trackH,
            trackH / 2,
          );
          ctx.fill();
        }
      });

      cy = isWide ? cy + heroH + 24 : barsY + barsH + 24;
    }

    if (cs.sharedLanguage.length > 0 && area.bottomY - cy >= 140) {
      const langH = Math.min(availH, area.bottomY - cy);
      drawCleanCard(ctx, area.x, cy, area.w, langH, 24, palette.surface, palette.border, 2);
      ctx.fillStyle = palette.muted;
      ctx.font = cardFont(600, isStory ? 24 : 19);
      ctx.fillText('Наш общий язык — слова, которые часто пишете вы оба', area.x + 30, cy + 28, area.w - 60);
      ctx.fillStyle = palette.accent;
      ctx.font = cardFont(700, isStory ? 38 : 28, DISPLAY_FONT_STACK);
      const wordsStr = cs.sharedLanguage.slice(0, 10).map((w) => w.word).join('  ·  ');
      drawTextBlock(ctx, wordsStr, area.x + 30, cy + (isStory ? 96 : 74), area.w - 60, isStory ? 54 : 42, 4);
    }
    return canvas;
  }

  // outro
  const isLove = report.nominationStyle === 'love';
  const outroH = isStory ? 620 : 540;
  const oy = area.y + Math.max(20, (area.bottomY - area.y - outroH) / 2);
  drawCleanCard(
    ctx,
    area.x,
    oy,
    area.w,
    outroH,
    28,
    palette.surface,
    palette.border,
    2,
  );
  ctx.fillStyle = palette.accent;
  ctx.font = cardFont(700, 24);
  ctx.fillText(isLove ? 'Финал нашей истории' : 'Финал истории', area.x + 48, oy + 52);

  ctx.fillStyle = palette.ink;
  ctx.font = cardFont(700, isStory ? 56 : 44, DISPLAY_FONT_STACK);
  const afterOutro = drawTextBlock(
    ctx,
    isLove
      ? 'История продолжается в каждом «доброе утро»'
      : 'Продолжение следует в новых сообщениях',
    area.x + 48,
    oy + 112,
    area.w - 96,
    isStory ? 68 : 56,
    3,
  );

  const outroBody =
    isLove && report.coupleStats
      ? `Признаний: ${formatInt(report.coupleStats.loveConfessions.totalMessages)} · Ласковых слов: ${formatInt(report.coupleStats.cuteWords.total)} · Сердечек: ${formatInt(report.coupleStats.hearts.total)}. Все расчёты выполнены локально в браузере.`
      : 'Все расчёты и экспорт выполнены локально в браузере без отправки переписки на сервер.';
  ctx.fillStyle = palette.muted;
  ctx.font = cardFont(500, 25);
  drawTextBlock(
    ctx,
    outroBody,
    area.x + 48,
    afterOutro + 28,
    area.w - 96,
    36,
    3,
  );

  return canvas;
}

export function renderNominationCardCanvas(
  nomination: NominationCard,
  chatName: string,
  periodLabel: string,
  aspect: CardFormatKey,
  theme: CardTheme = 'dark',
  nominationStyle?: NominationStyle,
): HTMLCanvasElement {
  const spec = CARD_FORMATS[aspect];
  const canvas = document.createElement('canvas');
  canvas.width = spec.baseWidth;
  canvas.height = spec.baseHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D недоступен');
  }
  drawNominationContent(
    ctx,
    nomination,
    chatName,
    periodLabel,
    spec.baseWidth,
    spec.baseHeight,
    theme,
    nominationStyle,
  );
  return canvas;
}

export function renderSummaryPosterCanvas(
  report: AnalysisReport,
  aspect: CardFormatKey,
  theme: CardTheme = 'dark',
): HTMLCanvasElement {
  const spec = CARD_FORMATS[aspect];
  const width = spec.baseWidth;
  const height = spec.baseHeight;
  const isStory = aspect === '9:16';
  const isWide = aspect === '16:9';
  const isSquare = aspect === '1:1';
  const palette = getCardPalette(theme, report.nominationStyle);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D недоступен');
  }

  ctx.fillStyle = palette.paper;
  ctx.fillRect(0, 0, width, height);

  const margin = isWide ? 64 : 52;
  const contentW = width - margin * 2;
  let y = isStory ? 84 : 46;

  const heroH = isStory ? 320 : isWide ? 220 : isSquare ? 210 : 270;
  drawCleanCard(
    ctx,
    margin,
    y,
    contentW,
    heroH,
    26,
    palette.dark,
    palette.border,
    theme === 'dark' ? 2 : 0,
  );

  const badgeText =
    report.nominationStyle === 'love'
      ? `Любимые · ${formatChatTypeRu(report.chatType)}`
      : `${formatChatTypeRu(report.chatType)} · Итоги`;
  ctx.font = cardFont(700, 21);
  const badgeW = Math.min(contentW - 72, Math.max(360, ctx.measureText(badgeText).width + 44));
  ctx.fillStyle = report.nominationStyle === 'love' ? '#3D1A28' : theme === 'dark' ? '#222630' : '#1E2429';
  drawRoundedRect(ctx, margin + 36, y + 30, badgeW, 40, 20);
  ctx.fill();
  ctx.fillStyle = palette.accentOnDark;
  ctx.textBaseline = 'middle';
  ctx.fillText(badgeText, margin + 54, y + 50, badgeW - 32);

  ctx.textBaseline = 'top';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = cardFont(700, isStory ? 56 : 46, DISPLAY_FONT_STACK);
  drawTextBlock(
    ctx,
    report.chatName,
    margin + 36,
    y + 88,
    contentW - 72,
    62,
    isStory ? 2 : 1,
  );

  ctx.fillStyle = '#CBD5E1';
  ctx.font = cardFont(500, 23);
  ctx.fillText(
    `${formatDateRu(report.dateFrom)} — ${formatDateRu(report.dateTo)}`,
    margin + 36,
    y + heroH - 52,
  );

  y += heroH + 26;

  const gap = 18;
  const cols = isWide ? 4 : 2;
  const boxW = (contentW - gap * (cols - 1)) / cols;
  const boxH = isStory ? 204 : isSquare ? 156 : 168;

  const tiles = [
    {
      label: 'Сообщений',
      value: formatInt(report.general.totalMessages),
      sub: `~${formatInt(report.general.avgMessagesPerActiveDay)} в день`,
    },
    {
      label: 'Слов написано',
      value:
        report.general.totalWords > 0
          ? formatInt(report.general.totalWords)
          : '—',
      sub: `${report.participantCount} ${pluralize(report.participantCount, 'участник', 'участника', 'участников')}`,
    },
    {
      label: 'Активных дней',
      value: formatInt(report.general.activeDays),
      sub: `${report.general.activeDaysPercent}% периода`,
    },
    {
      label: 'Пиковый час',
      value: formatHourLabel(report.general.peakHour),
      sub: `${formatInt(report.general.peakHourMessages)} сообщ.`,
    },
  ];

  tiles.forEach((tile, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const tx = margin + col * (boxW + gap);
    const ty = y + row * (boxH + gap);
    drawCleanCard(ctx, tx, ty, boxW, boxH, 18, palette.surface, palette.border, 2);

    ctx.fillStyle = palette.muted;
    ctx.font = cardFont(600, 21);
    ctx.fillText(tile.label, tx + 24, ty + 22);

    ctx.fillStyle = palette.ink;
    ctx.font = cardFont(700, isStory ? 54 : 44);
    ctx.fillText(tile.value, tx + 24, ty + 56, boxW - 48);

    ctx.fillStyle = palette.muted;
    ctx.font = cardFont(500, 20);
    ctx.fillText(tile.sub, tx + 24, ty + boxH - 42);
  });

  const rowsCount = Math.ceil(tiles.length / cols);
  y += boxH * rowsCount + gap * (rowsCount - 1) + 24;

  if (report.wordOfYear && !isSquare) {
    const wordH = isStory ? 140 : 114;
    drawCleanCard(
      ctx,
      margin,
      y,
      contentW,
      wordH,
      18,
      palette.dark,
      palette.border,
      theme === 'dark' ? 2 : 0,
    );
    ctx.fillStyle = palette.accentOnDark;
    ctx.font = cardFont(600, 21);
    ctx.fillText('Слово года в чате', margin + 28, y + 20);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = cardFont(700, isStory ? 46 : 40);
    ctx.fillText(
      `«${report.wordOfYear.word}» — ${formatInt(report.wordOfYear.count)} раз`,
      margin + 28,
      y + 54,
      contentW - 56,
    );
    y += wordH + 24;
  }

  const nomLimit = isStory ? 4 : isWide ? 2 : isSquare ? 2 : 3;
  const shownNominations = report.nominations.slice(0, nomLimit);
  if (shownNominations.length > 0 && y + 150 < height - 70) {
    ctx.fillStyle = palette.ink;
    ctx.font = cardFont(700, 28);
    ctx.fillText('Главные номинации', margin, y);
    y += 40;

    const rowH = isStory ? 124 : 96;
    for (const nom of shownNominations) {
      if (y + rowH > height - 66) {
        break;
      }
      drawCleanCard(ctx, margin, y, contentW, rowH, 16, palette.surface, palette.border, 2);
      ctx.fillStyle = palette.muted;
      ctx.font = cardFont(600, 22);
      drawTextBlock(ctx, nom.title, margin + 24, y + 18, contentW - 48, 27, 1);

      ctx.fillStyle = palette.accent;
      ctx.font = cardFont(700, 25);
      drawTextBlock(
        ctx,
        `${nom.winnerName} · ${nom.metricValue}`,
        margin + 24,
        y + 50,
        contentW - 48,
        32,
        1,
      );
      y += rowH + 14;
    }
  }

  ctx.fillStyle = palette.muted;
  ctx.font = cardFont(600, 21);
  ctx.fillText(
    'Сформировано локально в браузере · Чат-Итоги',
    margin,
    height - 48,
  );

  return canvas;
}

function drawPdfText(
  ctx: CanvasRenderingContext2D, text: string, x: number, y: number,
  width: number, lineHeight: number, lines: number,
) {
  return drawTextBlock(ctx, text, x, y, width, lineHeight, lines, 1);
}

function createA4Canvas(): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
} {
  const width = 1240;
  const height = 1754;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D недоступен');
  }
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);
  return { canvas, ctx, width, height };
}

export function renderReportPdfPages(
  report: AnalysisReport,
): HTMLCanvasElement[] {
  const palette = getCardPalette('light', report.nominationStyle);
  const pages: HTMLCanvasElement[] = [];
  const margin = 72;

  const p1 = createA4Canvas();
  let y = 72;
  const contentW = p1.width - margin * 2;

  drawCleanCard(p1.ctx, margin, y, contentW, 216, 22, palette.dark, palette.dark, 0);
  p1.ctx.fillStyle = palette.accentOnDark;
  p1.ctx.font = `700 22px ${FONT_STACK}`;
  p1.ctx.textBaseline = 'top';
  p1.ctx.fillText(
    report.nominationStyle === 'love'
      ? `Любимые · ${formatChatTypeRu(report.chatType)}`
      : `${formatChatTypeRu(report.chatType)} · Годовые итоги`,
    margin + 36,
    y + 34,
  );
  p1.ctx.fillStyle = '#FFFFFF';
  p1.ctx.font = `700 46px ${FONT_STACK}`;
  drawPdfText(p1.ctx, report.chatName, margin + 36, y + 76, contentW - 72, 54, 2);
  p1.ctx.fillStyle = '#CBD5E1';
  p1.ctx.font = `500 24px ${FONT_STACK}`;
  p1.ctx.fillText(
    `Период: ${formatDateRu(report.dateFrom)} — ${formatDateRu(report.dateTo)}`,
    margin + 36,
    y + 164,
  );
  y += 256;

  const colGap = 20;
  const statW = (contentW - colGap * 2) / 3;
  const statH = 158;
  const statCards = [
    {
      label: 'Всего сообщений',
      value: formatInt(report.general.totalMessages),
      sub: `~${formatInt(report.general.avgMessagesPerActiveDay)} в день`,
    },
    {
      label: 'Написано слов',
      value:
        report.general.totalWords > 0
          ? formatInt(report.general.totalWords)
          : '—',
      sub: `${report.participantCount} ${pluralize(report.participantCount, 'участник', 'участника', 'участников')}`,
    },
    {
      label: 'Активные дни',
      value: formatInt(report.general.activeDays),
      sub: `${report.general.activeDaysPercent}% дней · серия ${report.general.longestDayStreak}`,
    },
    {
      label: 'Пиковый час',
      value: formatHourLabel(report.general.peakHour),
      sub: `${formatInt(report.general.peakHourMessages)} сообщений`,
    },
    {
      label: 'Самый активный день',
      value: report.general.busiestDay
        ? formatDateRu(report.general.busiestDay.dateKey)
        : '—',
      sub: report.general.busiestDay
        ? `${formatInt(report.general.busiestDay.count)} сообщений`
        : 'Нет данных',
    },
    {
      label: 'Самая длинная пауза',
      value: report.general.longestPause
        ? formatDurationRu(report.general.longestPause.durationSec)
        : 'До 1 часа',
      sub: report.general.longestPause
        ? `${formatDateRu(report.general.longestPause.fromDateKey)} → ${formatDateRu(report.general.longestPause.toDateKey)}`
        : 'Чат не замолкал',
    },
  ];

  statCards.forEach((item, idx) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const sx = margin + col * (statW + colGap);
    const sy = y + row * (statH + 18);
    drawCleanCard(p1.ctx, sx, sy, statW, statH, 16, palette.paper, palette.border, 1.5);
    p1.ctx.fillStyle = palette.muted;
    p1.ctx.font = `600 20px ${FONT_STACK}`;
    p1.ctx.fillText(item.label, sx + 20, sy + 22);
    p1.ctx.fillStyle = palette.ink;
    p1.ctx.font = `700 32px ${FONT_STACK}`;
    drawPdfText(p1.ctx, item.value, sx + 20, sy + 56, statW - 40, 38, 1);
    p1.ctx.fillStyle = palette.muted;
    p1.ctx.font = `500 18px ${FONT_STACK}`;
    drawPdfText(p1.ctx, item.sub, sx + 20, sy + 108, statW - 40, 24, 1);
  });
  y += statH * 2 + 52;

  const mediaParts: string[] = [];
  if (report.media.links > 0) {
    mediaParts.push(`Ссылки: ${formatInt(report.media.links)}`);
  }
  if (report.media.voices > 0) {
    const voiceDur =
      report.media.voiceTotalSec > 0
        ? ` (${formatDurationRu(report.media.voiceTotalSec)})`
        : '';
    mediaParts.push(`Голосовые: ${formatInt(report.media.voices)}${voiceDur}`);
  }
  if (report.media.photos > 0) {
    mediaParts.push(`Фото: ${formatInt(report.media.photos)}`);
  }
  if (report.media.stickers > 0) {
    mediaParts.push(`Стикеры: ${formatInt(report.media.stickers)}`);
  }
  if (report.media.videoNotes > 0) {
    mediaParts.push(`Кружочки: ${formatInt(report.media.videoNotes)}`);
  }

  if (mediaParts.length > 0) {
    drawCleanCard(p1.ctx, margin, y, contentW, 84, 14, palette.accentSoft, palette.border, 1.5);
    p1.ctx.fillStyle = palette.ink;
    p1.ctx.font = `600 22px ${FONT_STACK}`;
    drawPdfText(
      p1.ctx,
      mediaParts.join('   ·   '),
      margin + 24,
      y + 28,
      contentW - 48,
      30,
      1,
    );
    y += 112;
  }

  if (report.wordOfYear || report.topWords.length > 0 || report.topEmojis.length > 0) {
    p1.ctx.fillStyle = palette.ink;
    p1.ctx.font = `700 30px ${FONT_STACK}`;
    p1.ctx.fillText('Слова и эмодзи', margin, y);
    y += 46;

    if (report.wordOfYear) {
      drawCleanCard(p1.ctx, margin, y, contentW, 96, 16, palette.dark, palette.dark, 0);
      p1.ctx.fillStyle = palette.accentOnDark;
      p1.ctx.font = `700 32px ${FONT_STACK}`;
      p1.ctx.fillText(
        `Слово года: «${report.wordOfYear.word}» — ${formatInt(report.wordOfYear.count)} раз`,
        margin + 26,
        y + 30,
      );
      y += 124;
    }

    if (report.topWords.length > 0) {
      p1.ctx.fillStyle = palette.ink;
      p1.ctx.font = `600 22px ${FONT_STACK}`;
      const wordsStr = report.topWords
        .slice(0, 8)
        .map((w, i) => `${i + 1}. ${w.word} (${formatInt(w.count)})`)
        .join('   ·   ');
      y = drawPdfText(p1.ctx, wordsStr, margin, y, contentW, 34, 3);
      y += 22;
    }

    if (report.topEmojis.length > 0) {
      p1.ctx.fillStyle = palette.ink;
      p1.ctx.font = `600 26px ${FONT_STACK}`;
      const emojisStr = report.topEmojis
        .slice(0, 8)
        .map((e) => `${e.emoji} ${formatInt(e.count)}`)
        .join('    ');
      drawPdfText(p1.ctx, emojisStr, margin, y, contentW, 38, 2);
    }
  }

  p1.ctx.fillStyle = palette.muted;
  p1.ctx.font = `500 18px ${FONT_STACK}`;
  p1.ctx.fillText('Чат-Итоги · Локальный отчёт · Стр. 1', margin, p1.height - 52);
  pages.push(p1.canvas);

  const p2 = createA4Canvas();
  let y2 = 72;
  p2.ctx.textBaseline = 'top';
  p2.ctx.fillStyle = palette.ink;
  p2.ctx.font = `700 34px ${FONT_STACK}`;
  p2.ctx.fillText('Активность по часам суток', margin, y2);
  y2 += 56;

  const chartH = 260;
  drawCleanCard(p2.ctx, margin, y2, contentW, chartH + 64, 18, palette.paper, palette.border, 1.5);
  const maxHourCount = Math.max(1, ...report.hourly.map((h) => h.count));
  const barSlotW = (contentW - 60) / 24;
  report.hourly.forEach((bucket, idx) => {
    const barH = Math.max(4, Math.round((bucket.count / maxHourCount) * (chartH - 36)));
    const bx = margin + 30 + idx * barSlotW + 4;
    const by = y2 + chartH - barH + 14;
    const bw = Math.max(8, barSlotW - 8);
    p2.ctx.fillStyle =
      bucket.hour === report.general.peakHour
        ? palette.accent
        : bucket.hour <= 5
          ? palette.nightBar
          : '#94A3B8';
    p2.ctx.fillRect(bx, by, bw, barH);

    if (idx % 3 === 0) {
      p2.ctx.fillStyle = palette.muted;
      p2.ctx.font = `500 16px ${FONT_STACK}`;
      p2.ctx.fillText(String(bucket.hour).padStart(2, '0'), bx, y2 + chartH + 24);
    }
  });
  y2 += chartH + 110;

  p2.ctx.fillStyle = palette.ink;
  p2.ctx.font = `700 34px ${FONT_STACK}`;
  p2.ctx.fillText('Участники и темп ответов', margin, y2);
  y2 += 52;

  const tableRows = report.participants.filter((p) => !p.isBot).slice(0, 14);
  p2.ctx.fillStyle = palette.muted;
  p2.ctx.font = `700 20px ${FONT_STACK}`;
  p2.ctx.fillText('Участник', margin, y2);
  p2.ctx.fillText('Сообщений', margin + 450, y2);
  p2.ctx.fillText('Доля', margin + 650, y2);
  p2.ctx.fillText('Медиана ответа', margin + 810, y2);
  y2 += 34;

  p2.ctx.strokeStyle = palette.ink;
  p2.ctx.lineWidth = 1.5;
  p2.ctx.beginPath();
  p2.ctx.moveTo(margin, y2);
  p2.ctx.lineTo(margin + contentW, y2);
  p2.ctx.stroke();
  y2 += 18;

  for (const row of tableRows) {
    p2.ctx.fillStyle = palette.ink;
    p2.ctx.font = `600 22px ${FONT_STACK}`;
    drawPdfText(p2.ctx, row.name, margin, y2, 420, 28, 1);

    p2.ctx.font = `600 22px ${FONT_STACK}`;
    p2.ctx.fillText(formatInt(row.messageCount), margin + 450, y2);
    p2.ctx.fillText(`${row.sharePercent.toFixed(1)}%`, margin + 650, y2);
    p2.ctx.fillText(
      row.medianReplySec !== null
        ? formatDurationRu(row.medianReplySec)
        : 'мало данных',
      margin + 810,
      y2,
    );

    y2 += 56;
    p2.ctx.strokeStyle = palette.border;
    p2.ctx.lineWidth = 1;
    p2.ctx.beginPath();
    p2.ctx.moveTo(margin, y2 - 14);
    p2.ctx.lineTo(margin + contentW, y2 - 14);
    p2.ctx.stroke();
  }

  p2.ctx.fillStyle = palette.muted;
  p2.ctx.font = `500 18px ${FONT_STACK}`;
  p2.ctx.fillText('Чат-Итоги · Локальный отчёт · Стр. 2', margin, p2.height - 52);
  pages.push(p2.canvas);

  for (let i = 0; i < report.nominations.length; i += 4) {
    const chunk = report.nominations.slice(i, i + 4);
    const pn = createA4Canvas();
    pn.ctx.textBaseline = 'top';
    pn.ctx.fillStyle = palette.ink;
    pn.ctx.font = `700 34px ${FONT_STACK}`;
    pn.ctx.fillText(
      i === 0 ? 'Забавные номинации' : 'Забавные номинации (продолжение)',
      margin,
      72,
    );

    const cardW = (contentW - 24) / 2;
    const cardH = 680;
    chunk.forEach((nom, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const cx = margin + col * (cardW + 24);
      const cy = 148 + row * (cardH + 28);
      const headerTone = toneColors(nom.tone, palette, 'light');

      drawCleanCard(pn.ctx, cx, cy, cardW, cardH, 20, palette.surface, palette.border, 2);
      pn.ctx.fillStyle = headerTone.headerBg;
      drawRoundedRect(pn.ctx, cx + 1, cy + 1, cardW - 2, 118, 18);
      pn.ctx.fill();

      pn.ctx.fillStyle = headerTone.headerFg;
      pn.ctx.font = `700 28px ${FONT_STACK}`;
      drawPdfText(pn.ctx, nom.title, cx + 24, cy + 26, cardW - 48, 36, 2);

      let ny = cy + 146;
      pn.ctx.fillStyle = palette.ink;
      pn.ctx.font = `700 34px ${FONT_STACK}`;
      ny = drawPdfText(pn.ctx, nom.winnerName, cx + 24, ny, cardW - 48, 40, 2);
      ny += 10;

      pn.ctx.fillStyle = palette.accent;
      pn.ctx.font = `700 24px ${FONT_STACK}`;
      ny = drawPdfText(pn.ctx, nom.metricValue, cx + 24, ny, cardW - 48, 30, 2);
      ny += 16;

      pn.ctx.fillStyle = palette.ink;
      pn.ctx.font = `400 21px ${FONT_STACK}`;
      ny = drawPdfText(pn.ctx, nom.comment, cx + 24, ny, cardW - 48, 28, 5);

      if (nom.quote) {
        ny += 14;
        pn.ctx.fillStyle = palette.paper;
        drawRoundedRect(pn.ctx, cx + 24, ny, cardW - 48, 108, 12);
        pn.ctx.fill();
        pn.ctx.fillStyle = palette.ink;
        pn.ctx.font = `500 18px ${FONT_STACK}`;
        drawPdfText(pn.ctx, `«${nom.quote}»`, cx + 38, ny + 14, cardW - 76, 24, 3);
      }

      pn.ctx.fillStyle = palette.muted;
      pn.ctx.font = `500 17px ${FONT_STACK}`;
      drawPdfText(
        pn.ctx,
        `Формула: ${nom.formula}`,
        cx + 24,
        cy + cardH - 96,
        cardW - 48,
        22,
        3,
      );
    });

    pn.ctx.fillStyle = palette.muted;
    pn.ctx.font = `500 18px ${FONT_STACK}`;
    pn.ctx.fillText(
      `Чат-Итоги · Локальный отчёт · Стр. ${pages.length + 1}`,
      margin,
      pn.height - 52,
    );
    pages.push(pn.canvas);
  }

  return pages;
}

export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('Не удалось сформировать PNG'));
        return;
      }
      resolve(blob);
    }, 'image/png');
  });
}

export function canvasToDataUrl(
  canvas: HTMLCanvasElement,
  mime: 'image/png' | 'image/jpeg' = 'image/jpeg',
  quality = 0.88,
): string {
  return canvas.toDataURL(mime, quality);
}

export async function canvasToJpegBytes(
  canvas: HTMLCanvasElement,
  quality = 0.9,
): Promise<Uint8Array> {
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (!b) {
          reject(new Error('Не удалось сформировать изображение для PDF'));
          return;
        }
        resolve(b);
      },
      'image/jpeg',
      quality,
    );
  });
  const buf = await blob.arrayBuffer();
  return new Uint8Array(buf);
}
