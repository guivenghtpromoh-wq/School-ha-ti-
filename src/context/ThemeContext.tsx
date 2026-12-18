import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';

export type SchoolTheme = 'light' | 'dark';
type ThemeContextValue = { theme: SchoolTheme; toggleTheme: () => void; setTheme: (theme: SchoolTheme) => void };
const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

const getInitialTheme = (): SchoolTheme => {
  try {
    const stored = localStorage.getItem('school-haiti-theme');
    if (stored === 'light' || stored === 'dark') return stored;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  } catch { return 'light'; }
};

export const ThemeProvider: React.FC<React.PropsWithChildren> = ({ children }) => {
  const [theme, setTheme] = useState<SchoolTheme>(getInitialTheme);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    try { localStorage.setItem('school-haiti-theme', theme); } catch { /* Storage may be unavailable. */ }
  }, [theme]);
  const value = useMemo(() => ({
    theme, setTheme,
    toggleTheme: () => setTheme(current => current === 'dark' ? 'light' : 'dark'),
  }), [theme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

export const useSchoolTheme = (): ThemeContextValue => {
  const value = useContext(ThemeContext);
  if (!value) throw new Error('useSchoolTheme must be used within ThemeProvider');
  return value;
};
