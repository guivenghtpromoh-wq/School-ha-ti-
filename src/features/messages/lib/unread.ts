import type { Conversation, UiMessage } from '../hooks/useMessagesData';
import type { MessagesPrefs } from '../hooks/usePrefs';

/**
 * Unread state is computed on this device: the API stores `isRead` but exposes no
 * endpoint to update it (see DEPENDENCIES.md, D-READ). When the conversation's
 * messages are cached locally we can count exactly; otherwise we only know whether
 * the latest message is newer than the last one seen, and show a count-less badge.
 */
export function unreadInfo(conv: Conversation, prefs: MessagesPrefs, myId: string, cached?: UiMessage[]): { count: number; dot: boolean } {
  const manual = prefs.manualUnread.includes(conv.id);
  const seen = prefs.lastRead[conv.id];
  const last = conv.last;
  if (!last || last.senderId === myId || (seen && last.createdAt <= seen)) return { count: 0, dot: manual };
  if (cached?.length) {
    const count = cached.filter((m) => m.senderId !== myId && (!seen || m.createdAt > seen)).length;
    if (count) return { count, dot: false };
  }
  return { count: 0, dot: true };
}
