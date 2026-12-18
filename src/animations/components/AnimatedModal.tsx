import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { modalTransition } from '../transitions/modal';
import { useReducedMotion } from '../hooks/useReducedMotion';

type AnimatedModalProps = {
  isOpen: boolean;
  onClose?: () => void;
  children: React.ReactNode;
  title?: string;
  ariaLabel?: string;
  closeOnBackdrop?: boolean;
  className?: string;
};

/** Modale accessible avec fermeture clavier et respect de la préférence de mouvement. */
export const AnimatedModal: React.FC<AnimatedModalProps> = ({
  isOpen, onClose, children, title, ariaLabel, closeOnBackdrop = true, className = '',
}) => {
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (!isOpen || !onClose) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-black/55 p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={reducedMotion ? { duration: 0 } : modalTransition}
          onMouseDown={(event) => {
            if (closeOnBackdrop && event.target === event.currentTarget) onClose?.();
          }}
        >
          <motion.section
            role="dialog"
            aria-modal="true"
            aria-label={ariaLabel || title || 'Fenêtre de dialogue'}
            aria-labelledby={title ? 'school-haiti-modal-title' : undefined}
            className={`relative my-auto max-h-[min(90vh,800px)] w-full max-w-xl overflow-y-auto rounded-xl border border-[var(--sh-border,#E2E8E3)] bg-[var(--sh-surface,#FFFFFF)] text-[var(--sh-text,#202B27)] shadow-2xl ${className}`}
            initial={reducedMotion ? false : { opacity: 0, y: 12, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.99 }}
            transition={reducedMotion ? { duration: 0 } : modalTransition}
          >
            {(title || onClose) && (
              <header className="flex items-center justify-between gap-4 border-b border-[var(--sh-border,#E2E8E3)] px-5 py-4">
                {title ? <h2 id="school-haiti-modal-title" className="text-base font-semibold">{title}</h2> : <span />}
                {onClose && (
                  <button type="button" onClick={onClose} aria-label="Fermer la fenêtre" className="flex h-9 w-9 items-center justify-center rounded-lg text-xl text-current/65 transition-colors hover:bg-black/5 focus-visible:outline-2">
                    ×
                  </button>
                )}
              </header>
            )}
            <div>{children}</div>
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default AnimatedModal;
