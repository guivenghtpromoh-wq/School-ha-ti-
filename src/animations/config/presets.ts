import type { Transition, Variants } from 'motion/react';
import { durations } from './durations';
import { easings } from './easings';

export const transitions = {
  standard: { duration: durations.normal, ease: easings.standard },
  quick: { duration: durations.fast, ease: easings.standard },
  enter: { duration: durations.deliberate, ease: easings.enter },
  exit: { duration: durations.fast, ease: easings.exit },
} satisfies Record<string, Transition>;

export const fadeVariants: Variants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: transitions.standard },
  exit: { opacity: 0, transition: transitions.exit },
};

export const pageVariants: Variants = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0, transition: { ...transitions.enter, when: 'beforeChildren' } },
  exit: { opacity: 0, y: -4, transition: transitions.exit },
};

export const modalVariants: Variants = {
  hidden: { opacity: 0, y: 12, scale: 0.985 },
  visible: { opacity: 1, y: 0, scale: 1, transition: transitions.enter },
  exit: { opacity: 0, y: 8, scale: 0.99, transition: transitions.exit },
};

export const listVariants: Variants = {
  hidden: {},
  visible: { transition: { staggerChildren: durations.stagger, delayChildren: durations.fast } },
};

export const listItemVariants: Variants = {
  hidden: { opacity: 0, y: 7 },
  visible: { opacity: 1, y: 0, transition: transitions.standard },
};
