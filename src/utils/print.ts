export type PrintableSection = 'report-cards' | 'receipt';

/**
 * Prints one explicitly selected section. The target marker is cleared after
 * the browser finishes (or cancels) the print dialog.
 */
export const printSection = (section: PrintableSection): void => {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const body = document.body;
  const previousTarget = body.dataset.printTarget;
  const cleanup = () => {
    if (previousTarget) body.dataset.printTarget = previousTarget;
    else delete body.dataset.printTarget;
    window.removeEventListener('afterprint', cleanup);
  };

  body.dataset.printTarget = section;
  window.addEventListener('afterprint', cleanup);

  try {
    window.print();
  } catch (error) {
    cleanup();
    throw error;
  }
};
