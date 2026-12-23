import { useCallback, useEffect, useState } from 'react';
import { fetchJson } from './request-utils';

/** The chat id used until the first message is sent. */
export const NEW_CHAT = 'new';

export type AiChatSummary = {
  id: string;
  title: string;
  updatedAt: string;
  messages: number;
};

// Chats that were opened but never used are not worth listing.
export const listedChats = (chats: AiChatSummary[]) =>
  chats.filter((chat) => chat.messages > 0 || chat.title.trim());

/** The saved AI chats of the workspace, loaded once and on request. */
export function useAiChats() {
  const [chats, setChats] = useState<AiChatSummary[]>([]);
  const visibleChats = listedChats(chats);
  const loadChats = useCallback(async () => {
    try {
      const data = await fetchJson<{ chats: typeof chats }>(
        '/api/workspace/chats',
        { cache: 'no-store' }
      );
      setChats(data.chats);
    } catch {
      /* The chat list is secondary; the chat view reports its own errors. */
    }
  }, []);
  useEffect(() => {
    void loadChats();
  }, [loadChats]);
  return { chats, visibleChats, loadChats };
}

/** The chat the AI drawer shows, remembered in this browser. */
export function useAiDrawerChat() {
  const [aiDrawerChatId, setAiDrawerChatId] = useState(() => {
    try {
      return localStorage.getItem('notes-ai-drawer-chat') || NEW_CHAT;
    } catch {
      return NEW_CHAT;
    }
  });
  useEffect(() => {
    try {
      if (aiDrawerChatId && aiDrawerChatId !== NEW_CHAT) {
        localStorage.setItem('notes-ai-drawer-chat', aiDrawerChatId);
      } else {
        localStorage.removeItem('notes-ai-drawer-chat');
      }
    } catch {
      /* ignore storage errors */
    }
  }, [aiDrawerChatId]);
  return [aiDrawerChatId, setAiDrawerChatId] as const;
}
