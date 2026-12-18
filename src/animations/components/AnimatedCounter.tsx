import React, { useEffect } from 'react';
import { animate, motion, useMotionValue, useTransform } from 'motion/react';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { durations } from '../config/durations';
import { easings } from '../config/easings';

type AnimatedCounterProps = {
  value: number;
  duration?: number;
  decimals?: number;
  locale?: string;
  prefix?: string;
  suffix?: string;
  className?: string;
};

/** Anime une valeur numérique sans changer la source de données affichée. */
export const AnimatedCounter: React.FC<AnimatedCounterProps> = ({
  value, duration = durations.deliberate, decimals = 0, locale = 'fr-HT',
  prefix = '', suffix = '', className,
}) => {
  const reducedMotion = useReducedMotion();
  const numericValue = Number.isFinite(value) ? value : 0;
  const motionValue = useMotionValue(reducedMotion ? numericValue : 0);
  const formatted = useTransform(motionValue, (latest) =>
    new Intl.NumberFormat(locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(latest)
  );

  useEffect(() => {
    if (reducedMotion) {
      motionValue.set(numericValue);
      return;
    }
    const controls = animate(motionValue, numericValue, {
      duration,
      ease: easings.standard,
    });
    return () => controls.stop();
  }, [numericValue, duration, motionValue, reducedMotion]);

  return <motion.span className={className}>{prefix}{formatted}{suffix}</motion.span>;
};

export default AnimatedCounter;
