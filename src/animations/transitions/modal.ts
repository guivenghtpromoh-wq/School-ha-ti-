import { durations } from '../config/durations';
import { easings } from '../config/easings';

export const modalTransition = {
  duration: durations.modal,
  ease: easings.enter,
} as const;
