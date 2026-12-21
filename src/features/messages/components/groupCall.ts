import { createContext, useContext } from 'react';

/** Opens the group-call overlay for a group conversation (mounted once in the messaging shell). */
export const GroupCallContext = createContext<{ start: (conversationId: string, callType: 'AUDIO' | 'VIDEO') => void; activeId: string | null }>({
  start: (conversationId, callType) => {
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('school:messaging-group-call-start', { detail: { conversationId, callType } }));
  },
  activeId: null,
});
export const useGroupCall = () => useContext(GroupCallContext);
