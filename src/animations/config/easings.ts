/** Courbes sobres : mouvements courts, sans rebond décoratif. */
type CubicBezier = [number, number, number, number];

export const easings: Record<'standard' | 'enter' | 'exit' | 'linear', CubicBezier> = {
  standard: [0.2, 0, 0, 1],
  enter: [0.16, 1, 0.3, 1],
  exit: [0.4, 0, 1, 1],
  linear: [0, 0, 1, 1],
};
