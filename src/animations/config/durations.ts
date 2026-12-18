/** Durées communes du système d'animation School Haïti (secondes). */
export const durations = {
  instant: 0.08,
  fast: 0.16,
  normal: 0.24,
  deliberate: 0.36,
  page: 0.28,
  modal: 0.22,
  stagger: 0.045,
} as const;

export type AnimationDuration = keyof typeof durations;
