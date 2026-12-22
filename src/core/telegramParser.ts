import { AppError } from './privacy';
import type {
  ChatDescriptor,
  NormalizedChat,
  NormalizedMessage,
  ParticipantSummary,
  RawChat,
  RawMessage,
  RawTelegramExport,
  RawTextEntity,
} from '../types/telegram';

const ISO_LOCAL_RE =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/;
const URL_FALLBACK_RE = /(?:https?:\/\/|www\.)\S+/gi;

interface ParsedDateParts {
  timestampSec: number;
  dateKey: string;
  monthKey: string;
  year: number;
  hour: number;
  weekday: number;
}

function parseDateParts(rawDate: unknown, rawUnix: unknown): ParsedDateParts | null {
  let timestampSec = NaN;

  if (typeof rawUnix === 'number' && Number.isFinite(rawUnix)) {
    timestampSec = Math.floor(rawUnix);
  } else if (typeof rawUnix === 'string' && rawUnix.trim() !== '') {
    const parsed = Number(rawUnix);
    if (Number.isFinite(parsed)) {
      timestampSec = Math.floor(parsed);
    }
  }

  if (typeof rawDate === 'string') {
    const match = ISO_LOCAL_RE.exec(rawDate.trim());
    if (match) {
      const year = Number(match[1]);
      const month = Number(match[2]);
      const day = Number(match[3]);
      const hour = Number(match[4]);
      const minute = Number(match[5]);
      const second = match[6] ? Number(match[6]) : 0;

      if (!Number.isFinite(timestampSec)) {
        const ms = Date.parse(rawDate);
        timestampSec = Number.isFinite(ms)
          ? Math.floor(ms / 1000)
          : Math.floor(Date.UTC(year, month - 1, day, hour, minute, second) / 1000);
      }

      const utcDay = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
      const weekday = utcDay === 0 ? 6 : utcDay - 1;
      const mm = String(month).padStart(2, '0');
      const dd = String(day).padStart(2, '0');

      return {
        timestampSec,
        dateKey: `${year}-${mm}-${dd}`,
        monthKey: `${year}-${mm}`,
        year,
        hour,
        weekday,
      };
    }
  }

  if (Number.isFinite(timestampSec)) {
    const dt = new Date(timestampSec * 1000);
    const year = dt.getFullYear();
    const month = dt.getMonth() + 1;
    const day = dt.getDate();
    const hour = dt.getHours();
    const jsDay = dt.getDay();
    const weekday = jsDay === 0 ? 6 : jsDay - 1;
    const mm = String(month).padStart(2, '0');
    const dd = String(day).padStart(2, '0');

    return {
      timestampSec,
      dateKey: `${year}-${mm}-${dd}`,
      monthKey: `${year}-${mm}`,
      year,
      hour,
      weekday,
    };
  }

  return null;
}

function isLinkEntityType(entityType: unknown): boolean {
  return entityType === 'link' || entityType === 'text_link';
}

function extractTextAndLinks(msg: RawMessage): { text: string; linkCount: number } {
  let text = '';
  let textEntityLinks = 0;
  let hasStructuredTextEntities = false;

  if (typeof msg.text === 'string') {
    text = msg.text;
  } else if (Array.isArray(msg.text)) {
    const parts: string[] = [];
    for (const part of msg.text) {
      if (typeof part === 'string') {
        parts.push(part);
      } else if (part && typeof part === 'object') {
        const entity = part as RawTextEntity;
        if (typeof entity.text === 'string') {
          parts.push(entity.text);
        }
        if (isLinkEntityType(entity.type)) {
          textEntityLinks += 1;
          hasStructuredTextEntities = true;
        }
      }
    }
    text = parts.join('');
  }

  let linkCount = 0;
  if (Array.isArray(msg.text_entities) && msg.text_entities.length > 0) {
    for (const item of msg.text_entities) {
      if (item && typeof item === 'object') {
        const entity = item as RawTextEntity;
        if (isLinkEntityType(entity.type)) {
          linkCount += 1;
        }
      }
    }
  } else if (hasStructuredTextEntities) {
    linkCount = textEntityLinks;
  } else if (text.length > 0) {
    const matches = text.match(URL_FALLBACK_RE);
    linkCount = matches ? matches.length : 0;
  }

  return { text, linkCount };
}

function compareMessages(a: NormalizedMessage, b: NormalizedMessage): number {
  return a.timestampSec - b.timestampSec || a.id - b.id;
}

export function createChatBuilder() {
  const messages: NormalizedMessage[] = [];
  const participantMap = new Map<string, { id: string; name: string; count: number }>();
  let index = 0;
  let sorted = true;

  function add(raw: unknown) {
    const i = index++;
    const msg = raw as RawMessage;
    if (!msg || typeof msg !== 'object') {
      return;
    }

    if (msg.type !== undefined && msg.type !== 'message') {
      return;
    }

    const dateParts = parseDateParts(msg.date, msg.date_unixtime);
    if (!dateParts) {
      return;
    }

    const rawFrom =
      typeof msg.from === 'string' && msg.from.trim().length > 0
        ? msg.from.trim()
        : null;
    const rawFromId =
      typeof msg.from_id === 'string' || typeof msg.from_id === 'number'
        ? String(msg.from_id).trim()
        : '';

    const senderName = rawFrom ?? 'Неизвестный участник';
    const senderId = rawFromId || `name:${senderName.toLowerCase()}`;

    const existingParticipant = participantMap.get(senderId);
    if (existingParticipant) {
      existingParticipant.count += 1;
      if (rawFrom) {
        existingParticipant.name = rawFrom;
      }
    } else {
      participantMap.set(senderId, { id: senderId, name: senderName, count: 1 });
    }

    const { text, linkCount } = extractTextAndLinks(msg);
    const mediaType = typeof msg.media_type === 'string' ? msg.media_type : '';
    const isVoice = mediaType === 'voice_message';
    const isVideoNote = mediaType === 'video_message';
    const isVideoFile = mediaType === 'video_file';
    const isAnimation = mediaType === 'animation';
    const isSticker = mediaType === 'sticker';
    const hasFileRef =
      (typeof msg.file === 'string' && msg.file.trim().length > 0) ||
      (typeof msg.file_name === 'string' && msg.file_name.trim().length > 0);
    const hasFile =
      hasFileRef &&
      !isVoice &&
      !isVideoNote &&
      !isSticker &&
      !isAnimation &&
      !isVideoFile;

    let replyToMessageId: number | null = null;
    if (
      typeof msg.reply_to_message_id === 'number' &&
      Number.isFinite(msg.reply_to_message_id)
    ) {
      replyToMessageId = msg.reply_to_message_id;
    } else if (
      typeof msg.reply_to_message_id === 'string' &&
      msg.reply_to_message_id.trim() !== ''
    ) {
      const parsedReplyId = Number(msg.reply_to_message_id);
      if (Number.isFinite(parsedReplyId)) {
        replyToMessageId = parsedReplyId;
      }
    }

    const isEdited = Boolean(msg.edited) || Boolean(msg.edited_unixtime);
    const durationSec =
      typeof msg.duration_seconds === 'number' &&
      Number.isFinite(msg.duration_seconds) &&
      msg.duration_seconds > 0
        ? msg.duration_seconds
        : 0;

    const previous = messages[messages.length - 1];
    const message: NormalizedMessage = {
      id: typeof msg.id === 'number' ? msg.id : i + 1,
      timestampSec: dateParts.timestampSec,
      dateKey: previous?.dateKey === dateParts.dateKey ? previous.dateKey : dateParts.dateKey,
      monthKey: previous?.monthKey === dateParts.monthKey ? previous.monthKey : dateParts.monthKey,
      year: dateParts.year,
      hour: dateParts.hour,
      weekday: dateParts.weekday,
      senderId: existingParticipant?.id ?? senderId,
      senderName,
      isBot: false,
      text,
      charLength: Array.from(text.trim()).length,
      linkCount,
      isVoice,
      voiceDurationSec: isVoice ? durationSec : 0,
      isVideoNote,
      isVideoFile,
      isAnimation,
      isSticker,
      hasPhoto: Boolean(msg.photo),
      hasFile,
      isForwarded: Boolean(msg.forwarded_from),
      isEdited,
      replyToMessageId,
    };
    if (previous && compareMessages(previous, message) > 0) sorted = false;
    messages.push(message);
  }

  function finish(rawChat: RawChat, fallbackIndex: number): NormalizedChat | null {
    if (messages.length === 0) {
      return null;
    }

    if (!sorted) messages.sort(compareMessages);

    const participants: ParticipantSummary[] = Array.from(participantMap.entries())
      .map(([id, info]) => ({
        id,
        name: info.name,
        isBot: /(?:bot|бот)$/iu.test(info.name.trim()),
        messageCount: info.count,
      }))
      .sort((a, b) => b.messageCount - a.messageCount || a.name.localeCompare(b.name, 'ru'));

    const canonicalById = new Map(participants.map((p) => [p.id, p]));
    const yearsSet = new Set<number>();
    for (const m of messages) {
      const canonical = canonicalById.get(m.senderId);
      if (canonical) {
        m.senderName = canonical.name;
        m.isBot = canonical.isBot;
      }
      yearsSet.add(m.year);
    }
    const availableYears = Array.from(yearsSet).sort((a, b) => b - a);

    const rawId =
      typeof rawChat.id === 'number' || typeof rawChat.id === 'string'
        ? String(rawChat.id)
        : String(fallbackIndex + 1);
    const rawName =
      typeof rawChat.name === 'string' && rawChat.name.trim().length > 0
        ? rawChat.name.trim()
        : rawChat.type === 'saved_messages'
          ? 'Избранное'
          : `Чат #${fallbackIndex + 1}`;
    const chatType =
      typeof rawChat.type === 'string' && rawChat.type.trim().length > 0
        ? rawChat.type.trim()
        : 'private_group';

    const firstMsg = messages[0]!;
    const lastMsg = messages[messages.length - 1]!;

    return {
      key: `${rawId}-${fallbackIndex}`,
      name: rawName,
      chatType,
      messages,
      participants,
      minDateKey: firstMsg.dateKey,
      maxDateKey: lastMsg.dateKey,
      availableYears,
    };
  }

  return { add, finish };
}

export function parseTelegramExport(raw: unknown): NormalizedChat[] {
  if (!raw || typeof raw !== 'object') {
    throw new AppError('UNSUPPORTED_FORMAT');
  }

  let candidateChats: RawChat[] = [];

  if (Array.isArray(raw)) {
    candidateChats = raw.filter(
      (item): item is RawChat =>
        Boolean(item) && typeof item === 'object' && Array.isArray((item as RawChat).messages),
    );
  } else {
    const obj = raw as RawTelegramExport;
    if (Array.isArray(obj.messages)) {
      candidateChats = [obj];
    } else if (obj.chats && typeof obj.chats === 'object' && Array.isArray(obj.chats.list)) {
      candidateChats = obj.chats.list.filter(
        (item): item is RawChat =>
          Boolean(item) && typeof item === 'object' && Array.isArray((item as RawChat).messages),
      );
    }
  }

  if (candidateChats.length === 0) {
    throw new AppError('UNSUPPORTED_FORMAT');
  }

  const normalized: NormalizedChat[] = [];
  for (let i = 0; i < candidateChats.length; i += 1) {
    const rawChat = candidateChats[i]!;
    const builder = createChatBuilder();
    for (const message of rawChat.messages as unknown[]) builder.add(message);
    const chat = builder.finish(rawChat, i);
    if (chat) {
      normalized.push(chat);
    }
  }

  if (normalized.length === 0) {
    throw new AppError('NO_MESSAGES');
  }

  normalized.sort((a, b) => b.messages.length - a.messages.length);
  return normalized;
}

export function toChatDescriptor(chat: NormalizedChat): ChatDescriptor {
  return {
    key: chat.key,
    name: chat.name,
    chatType: chat.chatType,
    messageCount: chat.messages.length,
    participantCount: chat.participants.length,
    minDateKey: chat.minDateKey,
    maxDateKey: chat.maxDateKey,
    availableYears: chat.availableYears,
    participants: chat.participants,
  };
}
