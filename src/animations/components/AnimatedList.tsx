import React from 'react';
import { motion, type HTMLMotionProps } from 'motion/react';
import { durations } from '../config/durations';
import { easings } from '../config/easings';
import { useReducedMotion } from '../hooks/useReducedMotion';

type AnimatedListProps = Omit<HTMLMotionProps<'div'>, 'variants' | 'initial' | 'animate'> & {
  children: React.ReactNode;
  stagger?: number;
  animateItems?: boolean;
};

/** Apparition séquencée discrète pour les listes et groupes de résultats. */
export const AnimatedList: React.FC<AnimatedListProps> = ({
  children, stagger = durations.stagger, animateItems = true, ...props,
}) => {
  const reducedMotion = useReducedMotion();
  return (
    <motion.div
      initial={reducedMotion || !animateItems ? false : 'hidden'}
      animate="visible"
      variants={{
        hidden: {},
        visible: { transition: { staggerChildren: reducedMotion ? 0 : stagger } },
      }}
      {...props}
    >
      {React.Children.map(children, (child, index) => {
        if (!React.isValidElement(child)) return child;
        return (
          <motion.div
            key={child.key ?? index}
            variants={{
              hidden: { opacity: 0, y: 6 },
              visible: { opacity: 1, y: 0, transition: { duration: reducedMotion ? 0 : 0.22, ease: easings.standard } },
            }}
          >
            {child}
          </motion.div>
        );
      })}
    </motion.div>
  );
};

export default AnimatedList;
