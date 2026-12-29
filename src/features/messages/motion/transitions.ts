import { useEffect, useState } from 'react';
import { duration, easing } from '../theme/tokens';

/**
 * Centralised motion system. CSS animations read the same values through
 * --shm-d-* / --shm-e-* custom properties; JS-driven motion uses these helpers.
 */
export const motion = { duration, easing } as const;

export type MotionKind = keyof typeof duration;

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

/** CSS transition shorthand for a property, honouring reduced motion. */
export function transition(prop: string, kind: MotionKind, curve: keyof typeof easing = 'standard', reduced = false): string {
  return `${prop} ${reduced ? 1 : duration[kind]}ms ${easing[curve]}`;
}

/** Returns true for `ms` after `trigger` changes — used for one-shot enter animations. */
export function useTransientFlag(trigger: unknown, ms: number): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    setOn(true);
    const t = window.setTimeout(() => setOn(false), ms);
    return () => window.clearTimeout(t);
  }, [trigger, ms]);
  return on;
}

/** Light haptic feedback where the platform supports it (Android Chrome). Never required. */
export function haptic(pattern: number | number[] = 8): void {
  try { (navigator as Navigator & { vibrate?: (p: number | number[]) => boolean }).vibrate?.(pattern); } catch { /* unsupported */ }
}
