import { EventEmitter } from 'events';

export interface ChatRoomDefinition {
  id: 'general' | 'alerte-live' | 'ajutor';
  label: string;
  shortLabel: string;
  description: string;
  badgeClass: string;
}

export const CHAT_ROOMS: ChatRoomDefinition[] = [
  {
    id: 'general',
    label: 'Discuții Generale',
    shortLabel: 'General',
    description: 'Întrebări rapide despre apeluri necunoscute, operatori și experiențe zilnice din România.',
    badgeClass: 'bg-blue-500/20 text-blue-300 border-blue-500/40',
  },
  {
    id: 'alerte-live',
    label: 'Alerte Țepe Live',
    shortLabel: 'Alerte Live',
    description: 'Semnalează în timp real campanii active de spam, apeluri dubioase și SMS-uri false.',
    badgeClass: 'bg-red-500/20 text-red-300 border-red-500/40',
  },
  {
    id: 'ajutor',
    label: 'Ajutor & Întrebări',
    shortLabel: 'Ajutor',
    description: 'Blocare numere pe Android/iPhone, sesizări DNSC (1911) și protecție GDPR.',
    badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
  },
];

const VALID_ROOM_IDS = new Set<string>(CHAT_ROOMS.map((r) => r.id));

export function isValidChatRoom(room: string): room is ChatRoomDefinition['id'] {
  return VALID_ROOM_IDS.has(room);
}

export interface ChatBroadcastMessage {
  id: number;
  room: string;
  authorName: string;
  message: string;
  isAdmin: boolean;
  createdAt: string | Date;
}

export type ChatBusEvent =
  | { type: 'message'; data: ChatBroadcastMessage }
  | { type: 'delete'; id: number; room?: string };

const emitter = new EventEmitter();
emitter.setMaxListeners(500);

let activeConnections = 0;

export function emitChatMessage(msg: ChatBroadcastMessage): void {
  const payload: ChatBusEvent = {
    type: 'message',
    data: {
      ...msg,
      createdAt: msg.createdAt instanceof Date ? msg.createdAt.toISOString() : msg.createdAt,
    },
  };
  emitter.emit('chat', payload);
}

export function emitChatDelete(id: number, room?: string): void {
  const payload: ChatBusEvent = { type: 'delete', id, room };
  emitter.emit('chat', payload);
}

export function subscribeChat(listener: (event: ChatBusEvent) => void): () => void {
  emitter.on('chat', listener);
  return () => {
    emitter.off('chat', listener);
  };
}

export function incrementOnlineChat(): number {
  activeConnections += 1;
  return activeConnections;
}

export function decrementOnlineChat(): number {
  activeConnections = Math.max(0, activeConnections - 1);
  return activeConnections;
}

export function getOnlineChatCount(): number {
  return Math.max(1, activeConnections);
}
