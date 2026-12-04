import { useEffect, useId } from "react";
import { create } from "zustand";

/** Nested screens register here so the tab bar can collapse the Billing dome. */
type TabBarState = {
  holders: Record<string, true>;
  acquire: (id: string) => void;
  release: (id: string) => void;
};

export const useTabBarStore = create<TabBarState>(set => ({
  holders: {},
  acquire: id => set(state => (state.holders[id] ? state : { holders: { ...state.holders, [id]: true } })),
  release: id => set(state => {
    if (!state.holders[id]) return state;
    const next = { ...state.holders };
    delete next[id];
    return { holders: next };
  }),
}));

export function useTabBarCompact() {
  return useTabBarStore(state => Object.keys(state.holders).length > 0);
}

/** Keep the tab bar compact while this screen is mounted and `active` is true. */
export function useCompactTabBar(active = true) {
  const id = useId();
  const acquire = useTabBarStore(state => state.acquire);
  const release = useTabBarStore(state => state.release);
  useEffect(() => {
    if (!active) return;
    acquire(id);
    return () => release(id);
  }, [active, id, acquire, release]);
}
