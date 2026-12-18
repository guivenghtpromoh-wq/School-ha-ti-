import { afterEach, describe, expect, it, vi } from 'vitest';
import { getInitialLanguage } from '../../src/context/LanguageContext';

describe('language preference storage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('falls back to French when browser storage is unavailable', () => {
    vi.stubGlobal('window', undefined);
    expect(getInitialLanguage()).toBe('fr');
  });

  it('restores Haitian Creole when a supported preference is stored', () => {
    vi.stubGlobal('window', {
      localStorage: { getItem: () => 'ht' },
    });
    expect(getInitialLanguage()).toBe('ht');
  });

  it('rejects unsupported or corrupted stored language values', () => {
    vi.stubGlobal('window', {
      localStorage: { getItem: () => 'en' },
    });
    expect(getInitialLanguage()).toBe('fr');
  });

  it('falls back safely when localStorage throws', () => {
    vi.stubGlobal('window', {
      localStorage: {
        getItem: () => {
          throw new Error('Storage access denied');
        },
      },
    });
    expect(getInitialLanguage()).toBe('fr');
  });
});
