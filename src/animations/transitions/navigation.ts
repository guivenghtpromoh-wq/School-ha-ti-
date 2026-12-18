import { durations } from '../config/durations';
import { easings } from '../config/easings';

export const navigationTransition = {
  duration: durations.fast,
  ease: easings.standard,
} as const;
