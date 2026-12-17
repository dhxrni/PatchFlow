import { useCallback, useEffect, useRef, useState } from 'react';

const PEEK_DURATION_MS = 3000;

/** Reveals a password field's plaintext for 3 seconds when triggered, then re-masks it automatically. */
export function usePasswordPeek() {
  const [visible, setVisible] = useState(false);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
  }, []);

  const reveal = useCallback(() => {
    setVisible(true);
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    timeoutRef.current = setTimeout(() => setVisible(false), PEEK_DURATION_MS);
  }, []);

  return { visible, reveal };
}
