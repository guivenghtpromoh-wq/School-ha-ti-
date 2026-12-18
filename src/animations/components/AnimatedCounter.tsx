import React, { useEffect, useMemo, useState } from 'react';
import { animate, useMotionValue, useMotionValueEvent } from 'motion/react';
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
  const formatter = useMemo(
    () => new Intl.NumberFormat(locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals }),
    [locale, decimals],
  );
  const motionValue = useMotionValue(reducedMotion ? numericValue : 0);
  const [displayValue, setDisplayValue] = useState(() => formatter.format(reducedMotion ? numericValue : 0));

  useMotionValueEvent(motionValue, 'change', (latest) => {
    setDisplayValue(formatter.format(latest));
  });

  useEffect(() => {
    if (reducedMotion) {
      motionValue.set(numericValue);
      setDisplayValue(formatter.format(numericValue));
      return;
    }
    const controls = animate(motionValue, numericValue, {
      duration,
      ease: easings.standard,
    });
    return () => controls.stop();
  }, [numericValue, duration, formatter, motionValue, reducedMotion]);

  return <span className={className}>{prefix}{displayValue}{suffix}</span>;
};

export default AnimatedCounter;
