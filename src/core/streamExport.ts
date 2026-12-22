import type { NormalizedChat, RawChat } from '../types/telegram';
import { AppError, MAX_FILE_SIZE_BYTES } from './privacy';
import { createChatBuilder } from './telegramParser';

type Parser<T> = Generator<void, T, string | null>;
type Role = 'root' | 'chats' | 'list' | 'chat' | 'skip';

// Yield only at chunk boundaries. JSON.parse handles one message at a time,
// including nested text entities, reactions and escaped characters.
function* parseChunks(counter: { messages: number }): Parser<NormalizedChat[]> {
  let chunk = '';
  let pos = 0;
  let eof = false;
  let candidates = 0;
  const result: NormalizedChat[] = [];

  function* refill(): Parser<void> {
    const input = yield;
    eof = input === null;
    chunk = input ?? '';
    pos = 0;
  }

  function* peek(): Parser<string> {
    while (!eof) {
      while (pos < chunk.length) {
        const ch = chunk[pos]!;
        if (ch !== ' ' && ch !== '\r' && ch !== '\n' && ch !== '\t') return ch;
        pos++;
      }
      yield* refill();
    }
    return '';
  }

  function* readValue(): Parser<unknown> {
    const first = chunk[pos];
    const primitive = first !== '"' && first !== '[' && first !== '{';
    let depth = 0;
    let quoted = false;
    let escape = false;
    let prefix = '';
    while (true) {
      const start = pos;
      let complete = false;
      while (pos < chunk.length) {
        const ch = chunk[pos]!;
        if (primitive && /[,\]}\t\r\n ]/.test(ch)) {
          complete = true;
          break;
        }
        pos++;
        if (quoted) {
          if (escape) escape = false;
          else if (ch === '\\') escape = true;
          else if (ch === '"') quoted = false;
        } else if (ch === '"') quoted = true;
        else if (ch === '{' || ch === '[') depth++;
        else if (ch === '}' || ch === ']') depth--;
        if (!primitive && !quoted && depth === 0) {
          complete = true;
          break;
        }
      }
      prefix += chunk.slice(start, pos);
      if (complete || eof) return JSON.parse(prefix);
      yield* refill();
    }
  }

  function* visit(role: Role, depth = 0): Parser<void> {
    if (depth > 512) throw new AppError('INVALID_JSON');
    const opening = yield* peek();
    if (opening !== '[' && opening !== '{') {
      yield* readValue();
      return;
    }
    const array = opening === '[';
    const closing = array ? ']' : '}';
    pos++;
    const metadata: RawChat = {};
    let builder: ReturnType<typeof createChatBuilder> | undefined;
    if ((yield* peek()) !== closing) {
      while (true) {
        if (array) {
          yield* visit(role === 'list' || role === 'root' ? 'chat' : 'skip', depth + 1);
        } else {
          if ((yield* peek()) !== '"') throw new AppError('INVALID_JSON');
          const key = yield* readValue();
          if ((yield* peek()) !== ':') throw new AppError('INVALID_JSON');
          pos++;
          const ch = yield* peek();
          const chat = role === 'root' || role === 'chat';
          if (chat && key === 'messages' && ch === '[') {
            builder = createChatBuilder();
            pos++;
            if ((yield* peek()) !== ']') {
              while (true) {
                builder.add(yield* readValue());
                counter.messages++;
                if ((yield* peek()) !== ',') break;
                pos++;
                yield* peek();
              }
            }
            if (chunk[pos++] !== ']') throw new AppError('INVALID_JSON');
          } else if (chat && (key === 'name' || key === 'id' || key === 'type')
              && ch !== '[' && ch !== '{') {
            metadata[key] = yield* readValue();
          } else if (role === 'root' && key === 'chats' && ch === '{') {
            yield* visit('chats', depth + 1);
          } else if (role === 'chats' && key === 'list' && ch === '[') {
            yield* visit('list', depth + 1);
          } else {
            // Walk unrelated export sections without retaining entire arrays.
            yield* visit('skip', depth + 1);
          }
        }
        if ((yield* peek()) !== ',') break;
        pos++;
      }
    }
    if (chunk[pos++] !== closing) throw new AppError('INVALID_JSON');
    if (builder) {
      const chat = builder.finish(metadata, candidates++);
      if (chat) result.push(chat);
    }
  }

  if (!(yield* peek())) throw new AppError('EMPTY_FILE');
  yield* visit('root');
  if (yield* peek()) throw new AppError('INVALID_JSON');
  if (!candidates) throw new AppError('UNSUPPORTED_FORMAT');
  if (!result.length) throw new AppError('NO_MESSAGES');
  return result.sort((a, b) => b.messages.length - a.messages.length);
}

export async function parseExportStream(
  stream: ReadableStream<Uint8Array>,
  onProgress?: (bytes: number, messages: number) => void,
): Promise<NormalizedChat[]> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  const counter = { messages: 0 };
  const parser = parseChunks(counter);
  let bytes = 0;
  try {
    parser.next();
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_FILE_SIZE_BYTES) throw new AppError('FILE_TOO_LARGE');
      parser.next(decoder.decode(value, { stream: true }));
      onProgress?.(bytes, counter.messages);
    }
    parser.next(decoder.decode());
    const result = parser.next(null);
    if (!result.done) throw new AppError('INVALID_JSON');
    return result.value;
  } catch (error) {
    await reader.cancel().catch(() => {});
    if (error instanceof SyntaxError) throw new AppError('INVALID_JSON');
    throw error;
  } finally {
    reader.releaseLock();
  }
}
