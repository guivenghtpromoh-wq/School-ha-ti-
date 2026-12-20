import React, { createContext, useContext } from 'react';
import { createPortal } from 'react-dom';

/** Overlay host inside .shm-root so menus, sheets and toasts escape pane stacking contexts but keep theme variables. */
export const OverlayHostContext = createContext<HTMLElement | null>(null);

export const Portal: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const host = useContext(OverlayHostContext);
  return host ? createPortal(children, host) : <>{children}</>;
};

/** Exit back to School Haïti; `inHeader` is true when no side rail is shown (mobile, tablet). */
export const ExitContext = createContext<{ onExit: () => void; inHeader: boolean }>({ onExit: () => undefined, inHeader: false });
