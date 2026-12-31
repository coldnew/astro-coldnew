import type { Appearance } from './Avatar2D';

export type Companion = {
  id: string;
  name: string;
  /** A model on the private server; empty uses the private AI's own. */
  model: string;
  look: Appearance;
  voice: { pitch: number; rate: number };
  persona: string;
};
export type CompanionMessage = {
  role: 'user' | 'assistant';
  at: string;
  content: string;
  error?: string;
};
export type CompanionDay = {
  chat: { id: string; messages: CompanionMessage[] };
  days: string[];
  memories: string[];
};
export type CompanionState = {
  ready: boolean;
  defaultModel: string;
  today: string;
  companions: Companion[];
};
