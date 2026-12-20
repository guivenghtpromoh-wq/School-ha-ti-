import { createContext, useContext } from 'react';

/** Opens the group-call overlay for a group conversation (mounted once in the messaging shell). */
export const GroupCallContext = createContext<{ start: (conversationId: string, callType: 'AUDIO' | 'VIDEO') => void; activeId: string | null }>({
  start: () => undefined,
  activeId: null,
});
export const useGroupCall = () => useContext(GroupCallContext);
