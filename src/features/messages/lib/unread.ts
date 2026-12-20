import type { Conversation, UiMessage } from '../hooks/useMessagesData';
import type { MessagesPrefs } from '../hooks/usePrefs';

/**
 * Unread state comes from the server (`unreadCount`, per member, updated by
 * POST /conversations/:id/read). The only local addition is the « marquer comme
 * non lu » flag, which is a personal reminder on this device.
 */
export function unreadInfo(conv: Conversation, prefs: MessagesPrefs, _myId?: string, _cached?: UiMessage[]): { count: number; dot: boolean } {
  const manual = prefs.manualUnread.includes(conv.id);
  return { count: conv.unread, dot: manual && conv.unread === 0 };
}
