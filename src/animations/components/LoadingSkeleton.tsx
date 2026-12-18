import React from 'react';
import { motion } from 'motion/react';
import { useReducedMotion } from '../hooks/useReducedMotion';

type LoadingSkeletonProps = {
  width?: string | number;
  height?: string | number;
  radius?: string | number;
  lines?: number;
  gap?: number;
  className?: string;
  label?: string;
};

/** Placeholder neutre de chargement, sans contenu fictif. */
export const LoadingSkeleton: React.FC<LoadingSkeletonProps> = ({
  width = '100%', height = 14, radius = 6, lines = 1, gap = 10,
  className = '', label = 'Chargement du contenu',
}) => {
  const reducedMotion = useReducedMotion();
  const rows = Array.from({ length: Math.max(1, lines) });
  return (
    <div className={`w-full ${className}`} role="status" aria-label={label} aria-busy="true">
      <span className="sr-only">{label}</span>
      <div className="flex flex-col" style={{ gap }}>
        {rows.map((_, index) => (
          <motion.div
            key={index}
            className=""
            style={{
              width: index === rows.length - 1 && rows.length > 1 ? '72%' : width,
              height,
              borderRadius: radius,
              backgroundColor: "var(--sh-border, #E7ECE8)",
            }}
            animate={reducedMotion ? undefined : { opacity: [0.58, 1, 0.58] }}
            transition={reducedMotion ? undefined : { duration: 1.35, repeat: Infinity, ease: 'easeInOut' }}
          />
        ))}
      </div>
    </div>
  );
};

export default LoadingSkeleton;
