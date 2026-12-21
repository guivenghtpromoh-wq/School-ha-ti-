import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';

/**
 * Independent navigation system for the messaging module.
 * Five tabs, each with its own stack, so returning to a tab restores where the user was.
 */
export type TabId = 'updates' | 'calls' | 'communities' | 'chats' | 'you';

export type Route =
  | { name: 'chats' }
  | { name: 'newChat' }
  | { name: 'conversation'; id: string }
  | { name: 'conversationInfo'; id: string }
  | { name: 'groups' }
  | { name: 'groupManage'; id: string }
  | { name: 'newGroup' }
  | { name: 'addMembers'; id: string; mode: 'add' | 'invite' }
  | { name: 'invitations' }
  | { name: 'communities' }
  | { name: 'updates' }
  | { name: 'statusViewer' }
  | { name: 'calls' }
  | { name: 'contacts' }
  | { name: 'you' }
  | { name: 'shared'; id: string; tab: 'media' | 'docs' | 'links' }
  | { name: 'globalSearch' }
  | { name: 'archived' }
  | { name: 'starredMessages' }
  | { name: 'settings' }
  | { name: 'privacy' }
  | { name: 'security' }
  | { name: 'notifications' }
  | { name: 'appearance' }
  | { name: 'storage' }
  | { name: 'accessibility' }
  | { name: 'devices' }
  | { name: 'designLab' };

export type RouteName = Route['name'];

const roots: Record<TabId, Route> = {
  updates: { name: 'updates' },
  calls: { name: 'calls' },
  communities: { name: 'communities' },
  chats: { name: 'chats' },
  you: { name: 'you' },
};

export const tabOrder: TabId[] = ['updates', 'calls', 'communities', 'chats', 'you'];

interface NavValue {
  tab: TabId;
  stack: Route[];
  current: Route;
  direction: 'push' | 'pop' | 'tab';
  /** Monotonic key so screens re-run their enter animation. */
  key: number;
  setTab: (t: TabId) => void;
  push: (r: Route) => void;
  /** Replace everything above the tab root with this route (used by split layouts). */
  open: (r: Route) => void;
  pop: () => void;
  popToRoot: () => void;
}

const NavContext = createContext<NavValue | null>(null);

export const NavigationProvider: React.FC<{ children: React.ReactNode; initialTab?: TabId }> = ({ children, initialTab = 'chats' }) => {
  const [tab, setTabState] = useState<TabId>(initialTab);
  const [stacks, setStacks] = useState<Record<TabId, Route[]>>(() => ({
    updates: [roots.updates], calls: [roots.calls], communities: [roots.communities], chats: [roots.chats], you: [roots.you],
  }));
  const [direction, setDirection] = useState<'push' | 'pop' | 'tab'>('tab');
  const keyRef = useRef(0);
  const [key, setKey] = useState(0);
  const bump = () => { keyRef.current += 1; setKey(keyRef.current); };

  const setTab = useCallback((t: TabId) => {
    setDirection('tab');
    setTabState((prev) => {
      if (prev === t) {
        // Second tap on the active tab returns to its root (iOS convention).
        setStacks((s) => ({ ...s, [t]: [roots[t]] }));
      }
      return t;
    });
    bump();
  }, []);

  const push = useCallback((r: Route) => {
    setDirection('push');
    setStacks((s) => ({ ...s, [tab]: [...s[tab], r] }));
    bump();
  }, [tab]);

  const open = useCallback((r: Route) => {
    setDirection('push');
    setStacks((s) => ({ ...s, [tab]: [s[tab][0], r] }));
    bump();
  }, [tab]);

  const pop = useCallback(() => {
    setDirection('pop');
    setStacks((s) => (s[tab].length > 1 ? { ...s, [tab]: s[tab].slice(0, -1) } : s));
    bump();
  }, [tab]);

  const popToRoot = useCallback(() => {
    setDirection('pop');
    setStacks((s) => ({ ...s, [tab]: [s[tab][0]] }));
    bump();
  }, [tab]);

  const stack = stacks[tab];
  const value = useMemo<NavValue>(() => ({
    tab, stack, current: stack[stack.length - 1], direction, key, setTab, push, open, pop, popToRoot,
  }), [tab, stack, direction, key, setTab, push, open, pop, popToRoot]);

  return <NavContext.Provider value={value}>{children}</NavContext.Provider>;
};

export function useNav(): NavValue {
  const ctx = useContext(NavContext);
  if (!ctx) throw new Error('useNav must be used inside NavigationProvider');
  return ctx;
}

/** Routes that, on split / desktop layouts, render in the detail pane instead of the list pane. */
export const detailRoutes: RouteName[] = [
  'conversation', 'conversationInfo', 'groupManage', 'addMembers', 'shared', 'privacy', 'security', 'notifications',
  'appearance', 'storage', 'accessibility', 'devices', 'settings', 'designLab', 'statusViewer', 'starredMessages',
];
