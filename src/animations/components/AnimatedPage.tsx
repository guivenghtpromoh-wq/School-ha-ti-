import React from 'react';
import { motion, type HTMLMotionProps } from 'motion/react';
import { pageTransition } from '../transitions/page';
import { useReducedMotion } from '../hooks/useReducedMotion';

type AnimatedPageProps = Omit<HTMLMotionProps<'div'>, 'initial' | 'animate' | 'exit' | 'transition'> & {
  pageKey?: string;
  children: React.ReactNode;
};

/** Enveloppe de page légère, utilisable sans modifier le contenu métier. */
export const AnimatedPage: React.FC<AnimatedPageProps> = ({ pageKey, children, ...props }) => {
  const reducedMotion = useReducedMotion();
  return (
    <motion.div
      key={pageKey}
      initial={reducedMotion ? false : { opacity: 0, y: 7 }}
      animate={{ opacity: 1, y: 0 }}
      exit={reducedMotion ? { opacity: 1 } : { opacity: 0, y: -4 }}
      transition={reducedMotion ? { duration: 0 } : pageTransition}
      {...props}
    >
      {children}
    </motion.div>
  );
};

export default AnimatedPage;
