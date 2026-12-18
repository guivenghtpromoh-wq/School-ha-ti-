import { durations } from '../config/durations';
import { easings } from '../config/easings';

export const pageTransition = {
  duration: durations.page,
  ease: easings.standard,
} as const;
