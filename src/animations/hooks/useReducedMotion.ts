import { useReducedMotion as useMotionReducedMotion } from 'motion/react';

/** Centralise la préférence système pour toutes les animations de l'application. */
export function useReducedMotion(): boolean {
  return useMotionReducedMotion() ?? false;
}

export default useReducedMotion;
