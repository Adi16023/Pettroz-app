import { useCallback, useEffect, useState } from "react";
import type { FieldErrors } from "./validation";

const DEFAULT_DELAY = 300;

/**
 * Debounced live error for one controlled value.
 * Pristine fields stay quiet until blur/submit.
 */
export function useLiveError(
  value: string,
  check: (value: string) => string | null,
  delay = DEFAULT_DELAY,
) {
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!touched) return;
    const id = setTimeout(() => {
      const next = check(value);
      setError(current => (current === next ? current : next));
    }, delay);
    return () => clearTimeout(id);
  }, [value, touched, delay, check]);

  const touch = useCallback(() => setTouched(true), []);

  const validateNow = useCallback(() => {
    setTouched(true);
    const msg = check(value);
    setError(msg);
    return msg === null;
  }, [value, check]);

  const reset = useCallback(() => {
    setTouched(false);
    setError(null);
  }, []);

  return {
    error: touched ? error : null,
    touched,
    touch,
    onBlur: touch,
    validateNow,
    reset,
  };
}

type Checks<T> = { [K in keyof T]?: (value: T[K], all: T) => string | null };

function computeErrors<T extends Record<string, unknown>>(
  draft: T,
  checks: Checks<T>,
  nextTouched: Partial<Record<keyof T, boolean>>,
  nextSubmitted: boolean,
): FieldErrors {
  const next: FieldErrors = {};
  for (const key of Object.keys(checks) as (keyof T)[]) {
    const check = checks[key];
    if (!check) continue;
    if (!nextSubmitted && !nextTouched[key]) continue;
    const msg = check(draft[key], draft);
    if (msg) next[String(key)] = msg;
  }
  return next;
}

/**
 * Debounced live errors for a controlled draft object.
 * Call `touch(key)` from onBlur only — never from onChange.
 */
export function useLiveErrors<T extends Record<string, unknown>>(
  values: T,
  checks: Checks<T>,
  delay = DEFAULT_DELAY,
) {
  const [touched, setTouched] = useState<Partial<Record<keyof T, boolean>>>({});
  const [submitted, setSubmitted] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});

  useEffect(() => {
    const id = setTimeout(() => {
      const next = computeErrors(values, checks, touched, submitted);
      setErrors(current => (JSON.stringify(current) === JSON.stringify(next) ? current : next));
    }, delay);
    return () => clearTimeout(id);
  }, [touched, submitted, delay, values, checks]);

  const touch = useCallback((key: keyof T) => {
    setTouched(current => (current[key] ? current : { ...current, [key]: true }));
  }, []);

  const validateAll = useCallback(() => {
    setSubmitted(true);
    const next = computeErrors(values, checks, touched, true);
    setErrors(next);
    return Object.keys(next).length === 0;
  }, [checks, touched, values]);

  const reset = useCallback(() => {
    setTouched({});
    setSubmitted(false);
    setErrors({});
  }, []);

  return { errors, touch, validateAll, reset, submitted };
}
