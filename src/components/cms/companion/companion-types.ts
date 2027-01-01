import type { Appearance } from './Avatar2D';

export type Companion = {
  id: string;
  name: string;
  /** A model on the private server; empty uses the private AI's own. */
  model: string;
  look: Appearance;
  voice: { pitch: number; rate: number; name?: string };
  persona: string;
  /** Call quiet-time talk. Off by default. */
  idleTalk?: boolean;
  idleDelay?: number;
  idleLimit?: number;
};
export type CompanionMessage = {
  role: 'user' | 'assistant';
  at: string;
  content: string;
  error?: string;
  /** Said during a call rather than typed in the thread. */
  via?: 'call';
};
export type CompanionChat = { id: string; messages: CompanionMessage[] };
export type CompanionDay = {
  chat: CompanionChat;
  days: string[];
  memories: string[];
};
export type CompanionState = {
  ready: boolean;
  defaultModel: string;
  today: string;
  /** A private custom TTS endpoint is set; calls use it instead of the device voice. */
  tts?: boolean;
  /** Each with her newest message, for the chat list. */
  companions: (Companion & { last?: CompanionMessage | null })[];
};
