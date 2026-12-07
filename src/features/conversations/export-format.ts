/** Turns messages into an export file. Pure, so what can and cannot be included is easy to check. */
import { isShownTo, previewText } from '@/features/chat/model';
import type { ConversationState, Message } from '@/types/models';

export interface ExportedMessage {
  sentAt: string;
  sender: string;
  type: Message['type'];
  text: string;
  edited: boolean;
  forwarded: boolean;
  /** Name, type and size only. Never a link or storage identifier. */
  attachment: { name: string; mimeType: string; bytes: number } | null;
  replyTo: { sender: string; preview: string } | null;
}

export interface ExportFile {
  conversation: string;
  exportedAt: string;
  /** False when older messages exist that were not read. */
  complete: boolean;
  messages: ExportedMessage[];
}

/**
 * Leaves out deleted messages and anything this person removed from their view.
 * A quotation is kept only when the quoted message is itself in the export.
 */
export function toExport(
  messages: Message[],
  options: {
    conversation: string;
    state: Pick<ConversationState, 'hidden' | 'clearedAt'>;
    nameOf: (uid: string) => string;
    textOf: (message: Message) => string;
    complete: boolean;
    at?: number;
  },
): ExportFile {
  const included = messages
    .filter((m) => m.deletedAt === null && !m.pending && isShownTo(m, options.state))
    .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
  const byId = new Map(included.map((m) => [m.id, m]));
  return {
    conversation: options.conversation,
    exportedAt: new Date(options.at ?? Date.now()).toISOString(),
    complete: options.complete,
    messages: included.map((m) => {
      const quoted = m.replyTo ? byId.get(m.replyTo.id) : undefined;
      return {
        sentAt: new Date(m.createdAt).toISOString(),
        sender: m.type === 'system' ? '' : options.nameOf(m.senderId),
        type: m.type,
        text: options.textOf(m),
        edited: m.editedAt !== null,
        forwarded: m.forwarded,
        attachment: m.attachment ? { name: m.attachment.name, mimeType: m.attachment.mime, bytes: m.attachment.size } : null,
        replyTo: quoted ? { sender: options.nameOf(quoted.senderId), preview: previewText(quoted.type, quoted.text, quoted.attachment?.name) } : null,
      };
    }),
  };
}

const stamp = (iso: string) => new Date(iso).toLocaleString();

/** Every character a text viewer may treat as the start of a new line. */
const LINE_BREAK = /\r\n|[\n\r\v\f\u0085\u2028\u2029]/;

/**
 * Names are chosen by people, so they are kept to one line: otherwise a name could
 * add lines that read like someone else's message.
 */
const oneLine = (value: string) => value.split(LINE_BREAK).join(' ');

export function asText(file: ExportFile): string {
  const lines = [
    `ChatWhisper export: ${oneLine(file.conversation)}`,
    `Exported ${stamp(file.exportedAt)}. ${file.messages.length} messages.`,
    ...(file.complete ? [] : ['Only the most recent history is included; older messages exist.']),
    '',
  ];
  for (const m of file.messages) {
    if (m.type === 'system') {
      lines.push(`[${stamp(m.sentAt)}] — ${oneLine(m.text)}`);
      continue;
    }
    const notes = [m.forwarded ? 'forwarded' : '', m.edited ? 'edited' : ''].filter(Boolean).join(', ');
    lines.push(`[${stamp(m.sentAt)}] ${oneLine(m.sender)}${notes ? ` (${notes})` : ''}:`);
    if (m.replyTo) lines.push(`    > ${oneLine(m.replyTo.sender)}: ${oneLine(m.replyTo.preview)}`);
    if (m.attachment) lines.push(`    [attachment: ${oneLine(m.attachment.name)}]`);
    if (m.text) lines.push(...m.text.split(LINE_BREAK).map((line) => `    ${line}`));
  }
  return `${lines.join('\n')}\n`;
}

export const exportFileName = (title: string, extension: 'txt' | 'json') =>
  `ChatWhisper ${title.replace(/[^\p{L}\p{N} _-]+/gu, '').trim().slice(0, 40) || 'conversation'}.${extension}`;
