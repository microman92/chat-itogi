import { describe, expect, it } from 'vitest';
import { analyzeChat } from '../analytics';
import { MAX_FILE_SIZE_BYTES } from '../privacy';
import { parseExportStream } from '../streamExport';
import { parseTelegramExport } from '../telegramParser';

function pieces(json: string, width = 1) {
  const bytes = new TextEncoder().encode(json);
  let index = 0;
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (index >= bytes.length) return controller.close();
      controller.enqueue(bytes.subarray(index, index + width));
      index += width;
    },
  });
}

describe('Потоковый импорт Telegram', () => {
  const chat = {
    messages: [
      { type: 'service' },
      { date_unixtime: '1735690000', from_id: 'a', from: 'Юля',
        text: ['Привет 📚 } ] " \\', { type: 'text_link', text: 'ссылка' }] },
      { date_unixtime: 1735689999, from_id: 'b', from: 'МойБот', text: 'строка\nстрока' },
    ],
    id: 10,
    name: 'Семья 🐱',
  };
  const list = [null, { messages: [] }, chat, { ...chat, id: 20 }];

  it('принимает файлы до 2 ГБ', () => {
    expect(MAX_FILE_SIZE_BYTES).toBe(2 ** 31);
  });

  it('сохраняет все форматы экспорта и обрабатывает разрыв на любом байте', async () => {
    for (const raw of [chat, list, { misc: { list, empty: [], nested: [true, false, null] }, chats: { list } }]) {
      const json = '\ufeff  ' + JSON.stringify(raw).replace('Ю', '\\u042e') + '\r\n';
      const parsed = await parseExportStream(pieces(json));
      expect(parsed).toEqual(parseTelegramExport(raw));
    }
  });

  it('считает прочитанные записи до конца файла и отличает их от сообщений отчёта', async () => {
    const json = JSON.stringify(chat);
    const counts: number[] = [];
    let loaded = 0;
    const parsed = await parseExportStream(pieces(json, 13), (bytes, count) => {
      loaded = bytes;
      counts.push(count);
    });
    expect(counts).toContain(1);
    expect(counts.at(-1)).toBe(3);
    expect(loaded).toBe(new TextEncoder().encode(json).length);
    expect(parsed[0]?.messages).toHaveLength(2);
  });

  it.each([
    [' \r\n', 'EMPTY_FILE'],
    ['{}', 'UNSUPPORTED_FORMAT'],
    ['{"messages":[]}', 'NO_MESSAGES'],
    ['{"messages":[{"date_unixtime":1}', 'INVALID_JSON'],
    ['{"messages":[null,]}', 'INVALID_JSON'],
    ['{"messages":[{"text":"bad\\q"}]}', 'INVALID_JSON'],
    ['{"messages":[],"other": [1 2]}', 'INVALID_JSON'],
    [JSON.stringify(chat) + ' garbage', 'INVALID_JSON'],
  ])('возвращает понятную ошибку для %s', async (input, code) => {
    await expect(parseExportStream(pieces(input))).rejects.toMatchObject({ code });
  });

  it('для нескольких лет сравнивает два последних активных года и пересчитывает фильтры', async () => {
    const messages = [2022, 2023, 2024].flatMap((year) => Array.from({ length: 30 }, (_, i) => ({
      date: year + '-01-' + String(i + 1).padStart(2, '0') + 'T12:00:00',
      from_id: String(i % 2),
      from: 'Участник ' + i % 2,
      text: year === 2024 ? 'Йога каждое утро' : 'Вечерний футбол',
    })));
    const [parsed] = await parseExportStream(pieces(JSON.stringify({ messages }), 47));
    const filters = {
      chatKey: parsed!.key, dateFrom: parsed!.minDateKey, dateTo: parsed!.maxDateKey,
      selectedParticipantIds: ['0', '1'], showQuotes: false, anonymizeNames: false,
      nominationStyle: 'family' as const,
    };
    const report = analyzeChat(parsed!, filters);
    expect(report.periodComparison).toMatchObject({
      mode: 'years', first: { label: '2023', messages: 30, words: 60 },
      second: { label: '2024', messages: 30, words: 90 },
    });
    expect(analyzeChat(parsed!, { ...filters, selectedParticipantIds: ['1'],
      dateFrom: '2024-01-01' }).general.totalMessages).toBe(15);
  });
});
