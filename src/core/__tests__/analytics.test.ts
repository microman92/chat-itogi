import { describe, expect, it } from 'vitest';
import { buildDashboardHtml, type OfflineSnapshot } from '../../export/dashboard';
import {
  buildDailyCsv,
  buildMonthlyCsv,
  buildPresentationHtml,
} from '../../export/exporters';
import { resolveExportSize } from '../../export/formats';
import { buildPdfFromJpegPages } from '../../export/pdfBuilder';
import { buildStorySlides } from '../../export/storyDeck';
import { createZipBlob } from '../../export/zipWriter';
import { analyzeChat } from '../analytics';
import { classifyLoveMessage } from '../coupleAnalytics';
import { buildDemoExport } from '../demoChat';
import { NOMINATION_STYLE_LABELS } from '../nominations';
import { AppError, MAX_FILE_SIZE_BYTES, sanitizeQuote } from '../privacy';
import { generateQuiz } from '../quiz';
import {
  computeLogOdds,
  groupWordForms,
  squeezeRepeatedLetters,
  stemRu,
} from '../stemmer';
import { parseTelegramExport } from '../telegramParser';
import { parseExportStream } from '../streamExport';
import { openZipJson } from '../zipReader';

function buildMinimalZip(
  fileName: string,
  contentBytes: Uint8Array,
  compressionMethod: 0 | 8,
  compressedBytes: Uint8Array,
): Uint8Array {
  const nameBytes = new TextEncoder().encode(fileName);
  const localHeader = new Uint8Array(30 + nameBytes.length);
  const lhView = new DataView(localHeader.buffer);
  lhView.setUint32(0, 0x04034b50, true);
  lhView.setUint16(4, 20, true);
  lhView.setUint16(6, 0x0800, true);
  lhView.setUint16(8, compressionMethod, true);
  lhView.setUint32(18, compressedBytes.length, true);
  lhView.setUint32(22, contentBytes.length, true);
  lhView.setUint16(26, nameBytes.length, true);
  localHeader.set(nameBytes, 30);

  const cdOffset = localHeader.length + compressedBytes.length;
  const cdHeader = new Uint8Array(46 + nameBytes.length);
  const cdView = new DataView(cdHeader.buffer);
  cdView.setUint32(0, 0x02014b50, true);
  cdView.setUint16(4, 20, true);
  cdView.setUint16(6, 20, true);
  cdView.setUint16(8, 0x0800, true);
  cdView.setUint16(10, compressionMethod, true);
  cdView.setUint32(20, compressedBytes.length, true);
  cdView.setUint32(24, contentBytes.length, true);
  cdView.setUint16(28, nameBytes.length, true);
  cdView.setUint32(42, 0, true);
  cdHeader.set(nameBytes, 46);

  const eocd = new Uint8Array(22);
  const eocdView = new DataView(eocd.buffer);
  eocdView.setUint32(0, 0x06054b50, true);
  eocdView.setUint16(8, 1, true);
  eocdView.setUint16(10, 1, true);
  eocdView.setUint32(12, cdHeader.length, true);
  eocdView.setUint32(16, cdOffset, true);

  const out = new Uint8Array(cdOffset + cdHeader.length + eocd.length);
  out.set(localHeader, 0);
  out.set(compressedBytes, localHeader.length);
  out.set(cdHeader, cdOffset);
  out.set(eocd, cdOffset + cdHeader.length);
  return out;
}

describe('parseTelegramExport', () => {
  it('разбирает одиночный чат, фильтрует service и считает ссылки без дублирования', () => {
    const raw = {
      name: 'Семья',
      type: 'private_group',
      id: 42,
      messages: [
        {
          id: 1,
          type: 'service',
          date: '2026-01-01T10:00:00',
          text: '',
        },
        {
          id: 2,
          type: 'message',
          date: '2026-01-01T11:20:00',
          date_unixtime: '1767266400',
          from: 'Мама',
          from_id: 'user1',
          text: ['Глянь ', { type: 'link', text: 'https://example.com' }],
          text_entities: [
            { type: 'plain', text: 'Глянь ' },
            { type: 'link', text: 'https://example.com' },
          ],
        },
        {
          id: 3,
          type: 'message',
          date: '2026-01-01T11:25:00',
          date_unixtime: '1767266700',
          from: 'Папа',
          from_id: 'user2',
          text: 'Открыл https://example.org/test',
        },
      ],
    };

    const chats = parseTelegramExport(raw);
    expect(chats).toHaveLength(1);
    const chat = chats[0]!;
    expect(chat.name).toBe('Семья');
    expect(chat.messages).toHaveLength(2);
    expect(chat.messages[0]!.linkCount).toBe(1);
    expect(chat.messages[0]!.isEdited).toBe(false);
    expect(chat.messages[0]!.replyToMessageId).toBeNull();
    expect(chat.messages[0]!.hasFile).toBe(false);
    expect(chat.messages[1]!.linkCount).toBe(1);

    const richChats = parseTelegramExport({
      name: 'Медиа-чат',
      type: 'private_group',
      messages: [
        {
          id: 10,
          type: 'message',
          date: '2026-01-01T10:00:00',
          date_unixtime: '1767261600',
          from: 'Аня',
          from_id: 'u1',
          text: 'Исправлено',
          edited: '2026-01-01T10:02:00',
          file: 'files/report.pdf',
          file_name: 'report.pdf',
        },
        {
          id: 11,
          type: 'message',
          date: '2026-01-03T12:00:00',
          date_unixtime: '1767441600',
          from: 'Боря',
          from_id: 'u2',
          text: 'Отвечаю',
          reply_to_message_id: 10,
          media_type: 'animation',
          file: 'animations/funny.mp4',
        },
        {
          id: 12,
          type: 'message',
          date: '2026-01-03T12:05:00',
          date_unixtime: '1767441900',
          from: 'Боря',
          from_id: 'u2',
          text: '',
          media_type: 'video_file',
          file: 'video/clip.mp4',
          duration_seconds: 15,
        },
      ],
    });
    const richMsgs = richChats[0]!.messages;
    expect(richMsgs[0]!.isEdited).toBe(true);
    expect(richMsgs[0]!.hasFile).toBe(true);
    expect(richMsgs[1]!.replyToMessageId).toBe(10);
    expect(richMsgs[1]!.isAnimation).toBe(true);
    expect(richMsgs[1]!.hasFile).toBe(false);
    expect(richMsgs[2]!.isVideoFile).toBe(true);
    expect(richMsgs[2]!.hasFile).toBe(false);
  });

  it('выбрасывает AppError при неверном формате или отсутствии сообщений', () => {
    expect(() => parseTelegramExport({ hello: 'world' })).toThrowError(
      AppError,
    );
    expect(() =>
      parseTelegramExport({
        name: 'Пусто',
        type: 'personal_chat',
        messages: [{ id: 1, type: 'service', date: '2026-01-01T10:00:00' }],
      }),
    ).toThrowError(AppError);
  });
});

describe('sanitizeQuote', () => {
  it('маскирует телефоны, email, карты, ссылки, @логины и токены', () => {
    const dirty =
      'Пишите на test@example.com или +7 999 123-45-67, карта 4276 1234 5678 9012, ссылка https://site.ru/secret?a=1, ник @ivan_dev, ключ abcdefghijklmnopqrstuvwxyz1234';
    const clean = sanitizeQuote(dirty, 300);

    expect(clean).not.toContain('test@example.com');
    expect(clean).not.toContain('123-45-67');
    expect(clean).not.toContain('4276');
    expect(clean).not.toContain('https://site.ru');
    expect(clean).not.toContain('@ivan_dev');
    expect(clean).not.toContain('abcdefghijklmnopqrstuvwxyz1234');
    expect(clean).toContain('[email скрыт]');
    expect(clean).toContain('[телефон скрыт]');
    expect(clean).toContain('[номер скрыт]');
    expect(clean).toContain('[ссылка]');
    expect(clean).toContain('@участник');
    expect(clean).toContain('[токен скрыт]');
  });

  it('обрезает длинную цитату с многоточием', () => {
    const longText = 'Слово '.repeat(50);
    const clean = sanitizeQuote(longText, 60);
    expect(clean.length).toBeLessThanOrEqual(60);
    expect(clean.endsWith('…')).toBe(true);
  });
});

async function extractJsonTextFromZip(bytes: Uint8Array) {
  const { stream } = await openZipJson(new Blob([new Uint8Array(bytes)]));
  return new Response(stream).text();
}

describe('extractJsonTextFromZip', () => {
  it('извлекает result.json без сжатия (Store)', async () => {
    const payload = '{"name":"Тест","messages":[]}';
    const bytes = new TextEncoder().encode(payload);
    const zip = buildMinimalZip('ChatExport_2026/result.json', bytes, 0, bytes);

    const extracted = await extractJsonTextFromZip(zip);
    expect(extracted).toBe(payload);
  });

  it('извлекает result.json со сжатием Deflate', async () => {
    const payload = '{"name":"Сжатый тест","messages":[]}';
    const bytes = new TextEncoder().encode(payload);

    const stream = new Blob([new Uint8Array(bytes)])
      .stream()
      .pipeThrough(new CompressionStream('deflate-raw'));
    const compressedBuf = await new Response(stream).arrayBuffer();
    const compressed = new Uint8Array(compressedBuf);

    const zip = buildMinimalZip('result.json', bytes, 8, compressed);
    const extracted = await extractJsonTextFromZip(zip);
    expect(extracted).toBe(payload);
  });

  it('проверяет размер JSON в заголовке и при распаковке', async () => {
    const bytes = new TextEncoder().encode('{"messages":[]}');
    const zip = buildMinimalZip('result.json', bytes, 0, bytes);
    const view = new DataView(zip.buffer);
    const directory = view.getUint32(zip.length - 6, true);
    view.setUint32(directory + 24, MAX_FILE_SIZE_BYTES + 1, true);
    await expect(extractJsonTextFromZip(zip)).rejects.toMatchObject({ code: 'FILE_TOO_LARGE' });
    view.setUint32(directory + 24, 1, true);
    await expect(extractJsonTextFromZip(zip)).rejects.toMatchObject({ code: 'INVALID_ZIP' });
    view.setUint32(directory + 24, bytes.length + 1, true);
    await expect(extractJsonTextFromZip(zip)).rejects.toMatchObject({ code: 'INVALID_ZIP' });
  });

  it('передаёт сжатый экспорт напрямую потоковому парсеру', async () => {
    const raw = buildDemoExport();
    const bytes = new TextEncoder().encode(JSON.stringify(raw));
    const deflated = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    const zip = buildMinimalZip('result.json', bytes, 8,
      new Uint8Array(await new Response(deflated).arrayBuffer()));
    const { stream } = await openZipJson(new Blob([new Uint8Array(zip)]));
    expect(await parseExportStream(stream)).toEqual(parseTelegramExport(raw));
  });

  it('выбрасывает INVALID_ZIP для повреждённого архива', async () => {
    await expect(
      extractJsonTextFromZip(new Uint8Array([1, 2, 3, 4, 5])),
    ).rejects.toThrowError(AppError);
  });
});

describe('analyzeChat и номинации', () => {
  it('рассчитывает номинации на демо-чате, уважает showQuotes и anonymizeNames', () => {
    const demoChats = parseTelegramExport(buildDemoExport());
    expect(demoChats).toHaveLength(3);
    const mainChat = demoChats[0]!;
    expect(mainChat.name).toBe('Пятничный совет (демо)');

    const baseFilters = {
      chatKey: mainChat.key,
      dateFrom: mainChat.minDateKey,
      dateTo: mainChat.maxDateKey,
      selectedParticipantIds: mainChat.participants.map((p) => p.id),
      showQuotes: false,
      anonymizeNames: false,
    };

    const hiddenQuotesReport = analyzeChat(mainChat, baseFilters);
    expect(hiddenQuotesReport.nominationStyle).toBe('family');
    expect(hiddenQuotesReport.nominations.length).toBeGreaterThanOrEqual(15);
    expect(
      hiddenQuotesReport.nominations.every((n) => n.quote === undefined),
    ).toBe(true);

    const workReport = analyzeChat(mainChat, {
      ...baseFilters,
      nominationStyle: 'work',
    });
    const friends18Report = analyzeChat(mainChat, {
      ...baseFilters,
      nominationStyle: 'friends18',
    });
    expect(
      workReport.nominations.find((n) => n.id === 'edited_master')?.title,
    ).toBe('Редактор после дедлайна');
    expect(
      hiddenQuotesReport.nominations.find((n) => n.id === 'edited_master')
        ?.title,
    ).toBe('Семь раз проверь');
    expect(
      friends18Report.nominations.find((n) => n.id === 'edited_master')?.title,
    ).toBe('Мастер переобуваний');
    expect(
      friends18Report.nominations.find((n) => n.id === 'active_days_king')
        ?.title,
    ).toBe('Прописка: «Пятничный совет (демо)»');

    const shownQuotesReport = analyzeChat(mainChat, {
      ...baseFilters,
      nominationStyle: 'friends18',
      showQuotes: true,
      anonymizeNames: true,
    });
    expect(
      shownQuotesReport.nominations.find((n) => n.id === 'active_days_king')
        ?.title,
    ).toBe('Прописка в этом чате');
    expect(shownQuotesReport.chatName).toBe('Группа');
    expect(
      shownQuotesReport.participants.every((p) =>
        p.name.startsWith('Участник '),
      ),
    ).toBe(true);

    const wall = shownQuotesReport.nominations.find(
      (n) => n.id === 'wall_of_text',
    );
    const comeback = shownQuotesReport.nominations.find(
      (n) => n.id === 'comeback',
    );
    expect(wall?.quote).toBeTruthy();
    expect(wall?.quote).not.toContain('trip@example.org');
    expect(wall?.quote).not.toContain('@artem_demo');
    expect(comeback?.quote).not.toContain('123-45-67');
  });

  it('объясняет номинации без названий полей Telegram', () => {
    const chat = parseTelegramExport(buildDemoExport())[0]!;
    const report = analyzeChat(chat, {
      chatKey: chat.key,
      dateFrom: chat.minDateKey,
      dateTo: chat.maxDateKey,
      selectedParticipantIds: [],
      showQuotes: false,
      anonymizeNames: false,
    });
    expect(report.nominations.map((n) => n.id)).toEqual(expect.arrayContaining([
      'late_reply', 'video_notes', 'voice_count', 'voice_longest',
    ]));
    for (const { formula } of report.nominations) {
      expect(formula).not.toMatch(/[a-z]+_[a-z]+|\b(reply|edited|file|photo|animation|sticker)\b|<=/i);
    }
  });

  it('отделяет ботов по имени до анонимизации, в том числе в сериях, паузах и викторине', () => {
    const demo = buildDemoExport();
    const raw = (demo.chats!.list as { messages: Record<string, unknown>[] }[])[0]!;
    const botMessages = raw.messages.filter((m) => m.from_id === 'bot1');
    for (const msg of botMessages) {
      msg.from = '  Игровой БОТ  ';
      msg.text = 'уникальнейший роботизированный монолог для проверки 🤖 '.repeat(50);
      msg.edited = msg.date;
    }
    const chat = parseTelegramExport(demo)[0]!;
    expect(chat.participants.find((p) => p.id === 'bot1')?.isBot).toBe(true);
    const filters = {
      chatKey: chat.key, dateFrom: chat.minDateKey, dateTo: chat.maxDateKey,
      selectedParticipantIds: [] as string[], showQuotes: true, anonymizeNames: true,
    };
    const report = analyzeChat(chat, filters);
    const human = analyzeChat(chat, { ...filters,
      selectedParticipantIds: chat.participants.filter((p) => !p.isBot).map((p) => p.id),
    });
    const bot = report.participants.find((p) => p.isBot)!;
    expect(bot.name).toMatch(/^Участник /);
    expect(report.general.totalMessages).toBe(human.general.totalMessages + botMessages.length);
    expect(report.quizActivity?.totalMessages).toBe(human.general.totalMessages);
    expect(report.nominations).toEqual(human.nominations);
    expect(report.topWords).toEqual(human.topWords);
    expect(report.topEmojis).toEqual(human.topEmojis);
    expect(report.quizQuotes).toEqual(human.quizQuotes);
    expect(report.fingerprints.map((fp) => fp.participantId)).not.toContain(bot.id);
    const config = { mode: 'mixed', level: 'normal', count: 100 } as const;
    for (const q of generateQuiz(report, config)) expect(q.options).not.toContain(bot.name);
    const onlyBot = analyzeChat(chat, { ...filters, selectedParticipantIds: [bot.id] });
    expect(onlyBot.nominations).toEqual([]);
    expect(generateQuiz(onlyBot, config)).toEqual([]);
    expect(buildStorySlides(onlyBot).some((slide) => slide.ranking || slide.portrait)).toBe(false);
  });

  it('скрывает ненадёжные категории на маленьком чате из 2 сообщений', () => {
    const tinyChats = parseTelegramExport({
      name: 'Мини-чат',
      type: 'personal_chat',
      messages: [
        {
          id: 1,
          type: 'message',
          date: '2026-06-01T12:00:00',
          date_unixtime: '1780315200',
          from: 'Иван',
          from_id: 'u1',
          text: 'Привет!',
        },
        {
          id: 2,
          type: 'message',
          date: '2026-06-01T12:05:00',
          date_unixtime: '1780315500',
          from: 'Иван',
          from_id: 'u1',
          text: 'Как дела?',
        },
      ],
    });

    const tiny = tinyChats[0]!;
    const report = analyzeChat(tiny, {
      chatKey: tiny.key,
      dateFrom: tiny.minDateKey,
      dateTo: tiny.maxDateKey,
      selectedParticipantIds: ['u1'],
      showQuotes: false,
      anonymizeNames: false,
    });

    expect(report.nominations).toHaveLength(0);
    expect(report.skippedNominations).toHaveLength(26);
    expect(report.wordOfYear).toBeNull();
    expect(report.topEmojis).toHaveLength(0);
  });
});

describe('buildPdfFromJpegPages', () => {
  it('формирует валидный заголовок PDF, нужное число страниц и %%EOF', () => {
    const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    const pdfBytes = buildPdfFromJpegPages([
      { bytes: fakeJpeg, widthPx: 1240, heightPx: 1754 },
      { bytes: fakeJpeg, widthPx: 1240, heightPx: 1754 },
    ]);

    const text = new TextDecoder('latin1').decode(pdfBytes);
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text).toContain('/Count 2');
    expect(text.match(/\/Type \/Page\b/g)).toHaveLength(2);
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
  });
});

describe('StoryDeck, ZIP, CSV и автономные HTML', () => {
  it('сохраняет безопасный интерактивный срез без исходных идентификаторов', async () => {
    const chat = parseTelegramExport(buildDemoExport())[0]!;
    const filters = {
      chatKey: chat.key,
      dateFrom: chat.minDateKey,
      dateTo: chat.maxDateKey,
      selectedParticipantIds: ['user101', 'user102', 'user103'],
      showQuotes: false,
      anonymizeNames: true,
    };
    const report = analyzeChat(chat, filters);
    const html = await buildDashboardHtml(report, 'light', '4:5');
    const extract = (text: string): OfflineSnapshot =>
      JSON.parse(text.match(/<script id="report-data" type="application\/json">(.+?)<\/script>/s)![1]!);
    const snapshot = extract(html);
    expect(snapshot.theme).toBe('light');
    expect(snapshot.format).toBe('4:5');
    expect(snapshot.report.quizQuotes).toEqual([]);
    expect(snapshot.report.participants).toHaveLength(3);
    expect(html).not.toMatch(/user10[1-4]|Пятничный совет|GameNightBot|Артём|Лера/);
    expect(html).toContain("connect-src 'none'");
    expect(html).toContain("script-src 'sha256-");
    expect(html).toContain("style-src 'sha256-");
    expect(html).not.toMatch(/<script\s+src=|<link\s+rel="stylesheet"/i);
    expect(html.match(/url\(data:[^;]+;base64,/g)).toHaveLength(6);
    expect(buildDailyCsv(snapshot.report)).toBe(buildDailyCsv(report));
    expect(buildMonthlyCsv(snapshot.report)).toBe(buildMonthlyCsv(report));
    expect(buildStorySlides(snapshot.report).map((s) => s.title))
      .toEqual(buildStorySlides(report).map((s) => s.title));
    const config = { mode: 'mixed', level: 'normal', seed: 17 } as const;
    expect(generateQuiz(snapshot.report, config).map((q) => q.prompt))
      .toEqual(generateQuiz(report, config).map((q) => q.prompt));

    const named = analyzeChat(chat, { ...filters, showQuotes: true, anonymizeNames: false });
    const trickyName = '</title></script><script>throw 123</script>';
    const quotedHtml = await buildDashboardHtml({ ...named, chatName: trickyName }, 'dark');
    expect(quotedHtml).not.toContain(trickyName);
    const restored = extract(quotedHtml).report;
    expect(restored.chatName).toBe(trickyName);
    expect(restored.quizQuotes.length).toBeGreaterThan(0);
    expect(restored.quizQuotes.map((q) => q.text)).toEqual(named.quizQuotes.map((q) => q.text));
    expect(quotedHtml).not.toMatch(/user10[1-4]|trip@example\.org/);
  });

  it('формирует слайды истории, дневные/месячные CSV и безопасный HTML', async () => {
    const demoChats = parseTelegramExport(buildDemoExport());
    const mainChat = demoChats[0]!;
    const report = analyzeChat(mainChat, {
      chatKey: mainChat.key,
      dateFrom: mainChat.minDateKey,
      dateTo: mainChat.maxDateKey,
      selectedParticipantIds: mainChat.participants.map((p) => p.id),
      showQuotes: false,
      anonymizeNames: false,
    });

    expect(report.daily.length).toBeGreaterThan(20);
    expect(report.monthly.length).toBeGreaterThanOrEqual(8);
    expect(report.monthly[0]!.activeDays).toBeGreaterThan(0);

    const slides = buildStorySlides(report);
    const nomSlides = slides.filter((s) => s.kind === 'nomination');
    expect(slides[0]!.kind).toBe('cover');
    expect(slides[slides.length - 1]!.kind).toBe('outro');
    expect(nomSlides).toHaveLength(report.nominations.length);
    expect(report.nominations.length).toBeGreaterThan(8);
    expect(slides.map((slide) => slide.kind)).toEqual(expect.arrayContaining([
      'books', 'months', 'weekdays', 'heatmap', 'milestones', 'words',
    ]));
    expect(new Set(slides.map((slide) => slide.id)).size).toBe(slides.length);
    const people = report.participants.filter((p) => !p.isBot);
    expect(people.length).toBeGreaterThan(10);
    expect(report.participants.find((p) => p.name === 'GameNightBot')?.isBot).toBe(true);
    expect(report.nominations.find((n) => n.id === 'edited_master')?.comment).toContain('Отправил(а)');
    expect(report.nominations.some((n) => n.title === 'Сказал(а) как отрезал(а)')).toBe(true);
    expect(slides.find((slide) => slide.kind === 'participants')?.ranking).toEqual(people.slice(0, 10));
    const quiet = slides.find((slide) => slide.kind === 'quiet')?.ranking;
    expect(quiet).toEqual([...people].reverse().slice(0, 10));
    expect(quiet?.[0]).toMatchObject({ messageCount: 1, activeDays: 1, medianReplySec: null });
    expect(slides.flatMap((slide) => slide.portrait?.participantId ?? [])).toEqual(people.map((p) => p.id));
    if (report.periodComparison) {
      expect(slides.some((s) => s.kind === 'changes')).toBe(true);
    }

    const dailyCsv = buildDailyCsv(report);
    expect(dailyCsv.startsWith('\uFEFFДата;Сообщений всего;Слов всего;')).toBe(
      true,
    );
    expect(dailyCsv).toContain('2026-01-10');

    const monthlyCsv = buildMonthlyCsv(report);
    expect(monthlyCsv.startsWith('\uFEFFМесяц;Название;Активных дней;')).toBe(
      true,
    );

    const dashboardHtml = await buildDashboardHtml(report, 'dark');
    expect(dashboardHtml).toContain("default-src 'none'");
    expect(dashboardHtml).toContain(report.chatName);

    const presHtml = buildPresentationHtml(
      [{ title: 'Обложка', dataUrl: 'data:image/jpeg;base64,AA==' }],
      'Тест <script>',
    );
    expect(presHtml).toContain('Тест &lt;script&gt;');
    expect(presHtml).toContain("img-src data:;");

    const safeSize = resolveExportSize('9:16', 1, true);
    expect(safeSize.height).toBe(960);
    expect(safeSize.width).toBe(540);

    const zipBlob = createZipBlob([
      {
        name: 'result.json',
        data: new TextEncoder().encode('{"ok":true}'),
      },
    ]);
    const zipBytes = new Uint8Array(await zipBlob.arrayBuffer());
    const extracted = await extractJsonTextFromZip(zipBytes);
    expect(extracted).toBe('{"ok":true}');
  });
});

describe('Стеммер, инсайты и локальная викторина', () => {
  it('объединяет русские словоформы и выделяет характерные слова Log-Odds', () => {
    expect(squeezeRepeatedLetters('огооооо')).toBe('огоо');
    expect(stemRu('настолки')).toBe(stemRu('настолку'));
    expect(stemRu('пицца')).toBe(stemRu('пиццу'));

    const grouped = groupWordForms(
      new Map<string, number>([
        ['пиццу', 4],
        ['пицца', 7],
        ['пиццы', 2],
        ['кофе', 5],
      ]),
    );
    expect(grouped[0]).toEqual({ word: 'пицца', count: 13 });
    expect(grouped[1]).toEqual({ word: 'кофе', count: 5 });

    const bySender = new Map<string, Map<string, number>>([
      [
        'u1',
        new Map([
          ['настолки', 12],
          ['кубики', 8],
          ['привет', 5],
          ['сегодня', 5],
        ]),
      ],
      [
        'u2',
        new Map([
          ['созвон', 14],
          ['релиз', 10],
          ['привет', 6],
          ['сегодня', 6],
        ]),
      ],
    ]);
    const u1Words = computeLogOdds(bySender, 'u1', 3);
    expect(u1Words.some((w) => w.word === 'настолки')).toBe(true);
    expect(u1Words.every((w) => w.zScore >= 1.96)).toBe(true);
  });

  it('строит scaleMetrics, periodComparison, milestones, fingerprints и уважает приватность викторины', () => {
    const demoChats = parseTelegramExport(buildDemoExport());
    const mainChat = demoChats[0]!;

    const noQuotesReport = analyzeChat(mainChat, {
      chatKey: mainChat.key,
      dateFrom: mainChat.minDateKey,
      dateTo: mainChat.maxDateKey,
      selectedParticipantIds: mainChat.participants.map((p) => p.id),
      showQuotes: false,
      anonymizeNames: false,
    });

    expect(noQuotesReport.scaleMetrics.length).toBeGreaterThanOrEqual(4);
    expect(noQuotesReport.periodComparison).not.toBeNull();
    expect(noQuotesReport.milestones.length).toBeGreaterThanOrEqual(3);
    expect(noQuotesReport.fingerprints.length).toBeGreaterThanOrEqual(2);
    expect(noQuotesReport.quizQuotes).toHaveLength(0);

    const quizA = generateQuiz(noQuotesReport, {
      mode: 'mixed',
      level: 'normal',
      count: 6,
      seed: 101,
    });
    const quizB = generateQuiz(noQuotesReport, {
      mode: 'mixed',
      level: 'normal',
      count: 6,
      seed: 101,
    });
    expect(quizA).toEqual(quizB);
    expect(quizA.length).toBeGreaterThan(0);
    expect(quizA.every((q) => !q.quote)).toBe(true);

    const withQuotesReport = analyzeChat(mainChat, {
      chatKey: mainChat.key,
      dateFrom: mainChat.minDateKey,
      dateTo: mainChat.maxDateKey,
      selectedParticipantIds: mainChat.participants.map((p) => p.id),
      showQuotes: true,
      anonymizeNames: false,
    });
    expect(withQuotesReport.quizQuotes.length).toBeGreaterThan(0);
  });

  it('считает номинацию 12 по вежливости в Коллеги/Семья и по мату только в Друзья 18+', () => {
    const rawChat = {
      name: 'Тон-чат',
      type: 'private_group',
      messages: [
        {
          id: 1,
          type: 'message',
          date: '2026-02-01T12:00:00',
          date_unixtime: '1769947200',
          from: 'Игорь',
          from_id: 'u1',
          text: 'Спасибо большое, пожалуйста помоги, отличного дня!',
        },
        {
          id: 2,
          type: 'message',
          date: '2026-02-01T12:05:00',
          date_unixtime: '1769947500',
          from: 'Вася',
          from_id: 'u2',
          text: 'Бля, опять пиздец на сервере, охуеть можно',
        },
        {
          id: 3,
          type: 'message',
          date: '2026-02-01T12:06:00',
          date_unixtime: '1769947560',
          from: 'Игорь',
          from_id: 'u1',
          text: 'Команда помогла, ребёнок спит, спасибо!',
        },
      ],
    };
    const parsed = parseTelegramExport(rawChat)[0]!;
    const common = {
      chatKey: parsed.key,
      dateFrom: parsed.minDateKey,
      dateTo: parsed.maxDateKey,
      selectedParticipantIds: ['u1', 'u2'],
      showQuotes: false,
      anonymizeNames: false,
    };

    const familyRep = analyzeChat(parsed, { ...common, nominationStyle: 'family' });
    const familyTone = familyRep.nominations.find((n) => n.id === 'tone_lexicon');
    expect(familyTone?.title).toBe('Хранитель доброты');
    expect(familyTone?.winnerName).toBe('Игорь');

    const workRep = analyzeChat(parsed, { ...common, nominationStyle: 'work' });
    expect(workRep.nominations.find((n) => n.id === 'tone_lexicon')?.title).toBe(
      'Мастер делового тона',
    );

    const friendsRep = analyzeChat(parsed, {
      ...common,
      nominationStyle: 'friends18',
    });
    const friendsTone = friendsRep.nominations.find((n) => n.id === 'tone_lexicon');
    expect(friendsTone?.title).toBe('Сенсей русскоматерного');
    expect(friendsTone?.winnerName).toBe('Вася');
  });
});

describe('Режим «Любимые» (любовь и нежность)', () => {
  it('корректно классифицирует признания, отрицания, еду и неоднозначные вопросы', () => {
    expect(classifyLoveMessage('Я тебя очень люблю ❤️')).toMatchObject({
      kind: 'love',
      hasLove: true,
      occurrences: 1,
    });
    expect(classifyLoveMessage('Люблююю тебя, солнышко!')).toMatchObject({
      kind: 'love',
      hasLove: true,
    });
    expect(classifyLoveMessage('I love you so much, ily!')).toMatchObject({
      kind: 'love',
      hasLove: true,
    });
    expect(classifyLoveMessage('Влюблён в тебя до сих пор')).toMatchObject({
      kind: 'love',
      hasLove: true,
    });
    expect(classifyLoveMessage('Не люблю тебя сегодня')).toMatchObject({
      kind: 'negated',
      hasLove: false,
    });
    expect(classifyLoveMessage('Я не люблю рано вставать')).toMatchObject({
      kind: 'negated',
      hasLove: false,
    });
    expect(classifyLoveMessage('Очень люблю пиццу с грибами')).toMatchObject({
      kind: 'other',
      hasLove: false,
    });
    expect(classifyLoveMessage('Люблю тебя?')).toMatchObject({
      kind: 'ambiguous',
      hasLove: false,
    });
    expect(classifyLoveMessage('Люблю ли я тебя')).toMatchObject({
      kind: 'ambiguous',
      hasLove: false,
    });
    expect(classifyLoveMessage('Встречаемся в шесть у метро')).toMatchObject({
      kind: null,
      hasLove: false,
    });
  });

  it('рассчитывает coupleStats, номинации, слайды, викторину и анонимизирует HTML в режиме love', async () => {
    expect(NOMINATION_STYLE_LABELS.love).toBe('Любимые');

    const demoChats = parseTelegramExport(buildDemoExport());
    const coupleChat = demoChats.find((c) => c.name === 'Аня и Саша — любимые (демо)')!;
    expect(coupleChat).toBeTruthy();

    const baseFilters = {
      chatKey: coupleChat.key,
      dateFrom: coupleChat.minDateKey,
      dateTo: coupleChat.maxDateKey,
      selectedParticipantIds: coupleChat.participants.map((p) => p.id),
      showQuotes: false,
      anonymizeNames: false,
    };

    const loveOnlyIds = [
      'love_confessions',
      'cute_words',
      'hearts_master',
      'ritual_morning_night',
      'ritual_miss_you',
      'ritual_hugs_kisses',
      'ritual_thanks',
      'conversation_starter',
    ];
    const groupOnlyIds = [
      'session_participant',
      'silent_observer',
      'silence_ender',
      'workday_share',
      'late_reply',
      'active_days_king',
      'short_replies',
      'edited_master',
      'text_messages_king',
      'tone_lexicon',
      'meme_supplier',
      'daily_record',
      'files_and_links',
      'video_master',
      'filler_word',
    ];

    const familyCheck = analyzeChat(coupleChat, { ...baseFilters, nominationStyle: 'family' });
    expect(familyCheck.coupleStats).toBeUndefined();

    const workCheck = analyzeChat(coupleChat, { ...baseFilters, nominationStyle: 'work' });
    expect(workCheck.coupleStats).toBeUndefined();

    const friendsCheck = analyzeChat(coupleChat, { ...baseFilters, nominationStyle: 'friends18' });
    expect(friendsCheck.coupleStats).toBeUndefined();

    for (const groupRep of [familyCheck, workCheck, friendsCheck]) {
      const allGroupIds = [
        ...groupRep.nominations.map((n) => n.id),
        ...groupRep.skippedNominations.map((n) => n.id),
      ];
      expect(allGroupIds).toHaveLength(26);
      for (const id of loveOnlyIds) {
        expect(allGroupIds).not.toContain(id);
      }
    }

    const report = analyzeChat(coupleChat, { ...baseFilters, nominationStyle: 'love' });
    expect(report.nominationStyle).toBe('love');
    expect(report.coupleStats).toBeDefined();

    const cs = report.coupleStats!;
    expect(cs.loveConfessions.totalMessages).toBeGreaterThanOrEqual(10);
    expect(cs.loveConfessions.loveDaysCount).toBeGreaterThanOrEqual(5);
    expect(cs.loveConfessions.firstConfession).not.toBeNull();
    expect(cs.loveConfessions.breakdown.negated).toBeGreaterThanOrEqual(1);
    expect(cs.loveConfessions.breakdown.ambiguous).toBeGreaterThanOrEqual(1);
    expect(cs.loveConfessions.breakdown.other).toBeGreaterThanOrEqual(1);
    expect(cs.cuteWords.total).toBeGreaterThanOrEqual(20);
    expect(cs.hearts.total).toBeGreaterThanOrEqual(20);
    expect(cs.rituals.find((r) => r.key === 'goodMorning')?.total).toBeGreaterThanOrEqual(15);
    expect(cs.rituals.find((r) => r.key === 'goodNight')?.total).toBeGreaterThanOrEqual(10);
    expect(cs.pronouns.weCount).toBeGreaterThan(0);
    expect(cs.pronouns.iCount).toBeGreaterThan(0);
    expect(cs.synchrony).not.toBeNull();
    expect(cs.synchrony?.lowData).toBe(false);
    expect(cs.synchrony?.index).toBeGreaterThanOrEqual(1);
    expect(cs.synchrony?.index).toBeLessThanOrEqual(100);
    expect(cs.sharedLanguage.length).toBeGreaterThanOrEqual(3);

    const nomIds = report.nominations.map((n) => n.id);
    const allLoveIds = [
      ...nomIds,
      ...report.skippedNominations.map((n) => n.id),
    ];
    expect(allLoveIds).toHaveLength(19);
    expect(nomIds).toEqual(expect.arrayContaining(loveOnlyIds));
    for (const id of groupOnlyIds) {
      expect(allLoveIds).not.toContain(id);
    }
    expect(report.nominations.find((n) => n.id === 'alarm_clock')?.title).toBe(
      'Кто первым пишет с утра',
    );
    for (const { formula } of report.nominations) {
      expect(formula).not.toMatch(/[a-z]+_[a-z]+|\b(reply|edited|file|photo|animation|sticker)\b|<=/i);
    }

    const slides = buildStorySlides(report);
    const slideKinds = slides.map((s) => s.kind);
    expect(slideKinds).toEqual(
      expect.arrayContaining([
        'love_confessions',
        'love_tenderness',
        'love_rituals',
        'love_sync',
      ]),
    );
    expect(slides.find((s) => s.kind === 'participants')?.title).toBe('Вы вдвоём');
    expect(slideKinds).not.toContain('quiet');

    const quizQuestions = generateQuiz(report, {
      mode: 'mixed',
      level: 'normal',
      count: 30,
      seed: 7,
    });
    expect(quizQuestions.some((q) => q.id.startsWith('q-love-') || q.id === 'q-hearts-count' || q.id === 'q-sync-index')).toBe(true);

    const anonReport = analyzeChat(coupleChat, {
      ...baseFilters,
      nominationStyle: 'love',
      anonymizeNames: true,
      showQuotes: false,
    });
    const html = await buildDashboardHtml(anonReport, 'dark', '9:16');
    expect(html).toContain('data-style="love"');
    expect(html).not.toMatch(/user301|user302|Аня|Саша/);
    expect(html.match(/url\(data:[^;]+;base64,/g)).toHaveLength(6);
  });
});
