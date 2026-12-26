export type MessageRole = 'user' | 'assistant';
export type MessageKind = 'text' | 'image';

export interface ChatMessage {
  id: string;
  chatId: string;
  ownerId: string;
  role: MessageRole;
  kind: MessageKind;
  content: string;
  createdAt: number;
  streaming?: boolean;
  error?: boolean;
}

export interface ChatThread {
  id: string;
  ownerId: string;
  title: string;
  lastMessagePreview: string;
  messageCount: number;
  createdAt: number;
  updatedAt: number;
}

export const LIMITS = {
  TITLE_MAX: 120,
  PREVIEW_MAX: 180,
  CONTENT_MAX: 20000,
  DISPLAY_NAME_MAX: 100,
  PHOTO_URL_MAX: 500,
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
} as const;
