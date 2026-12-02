import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useEffectEvent, useState } from 'react';

export interface Loaded<T> {
  data: T | undefined;
  error: Error | null;
  reload: () => void;
}

/**
 * Loads data when the screen gains focus, when `key` changes, and on `reload()`.
 * Data stays on screen while a reload is in flight.
 */
export function useLoad<T>(load: () => Promise<T>, key = ''): Loaded<T> {
  const [state, setState] = useState<{ data?: T; error: Error | null }>({ error: null });
  const [tick, setTick] = useState(0);
  const run = useEffectEvent(load);

  useFocusEffect(
    useCallback(() => {
      setTick((t) => t + 1);
    }, []),
  );

  useEffect(() => {
    let alive = true;
    run().then(
      (data) => alive && setState({ data, error: null }),
      (e: unknown) =>
        alive && setState((s) => ({ ...s, error: e instanceof Error ? e : new Error(String(e)) })),
    );
    return () => {
      alive = false;
    };
  }, [tick, key]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data: state.data, error: state.error, reload };
}
