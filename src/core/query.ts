import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useIsFocused } from "expo-router/react-navigation";
import { api } from "./api";
import { useSession } from "./session";
import { queryClient } from "./cache";
import { effectsForPath, pathsForWriteEffects, type WriteEffect } from "./write-effects";
export { queryClient } from "./cache";

export type ResourceOptions = {
  staleTime?: number;
  refetchOnMount?: boolean | "always";
};

export function useResource<T>(path: string | null, options?: ResourceOptions) {
  const userId = useSession(s => s.user?.id);
  const focused = useIsFocused();
  return useQuery({
    queryKey: [userId, path],
    queryFn: ({ signal }) => {
      if (!path) throw new Error("Choose an outlet before loading this tool.");
      return api<T>(path, { signal });
    },
    enabled: Boolean(path && userId && focused),
    staleTime: options?.staleTime,
    refetchOnMount: options?.refetchOnMount,
  });
}

export async function invalidateWriteEffects(userId: string | undefined, effects: readonly WriteEffect[]) {
  if (!userId || !effects.length) return;
  const paths = pathsForWriteEffects(effects);
  if (effects.includes("all")) {
    await queryClient.invalidateQueries({ queryKey: [userId] });
    return;
  }
  await Promise.all(paths.map(prefix => queryClient.invalidateQueries({
    predicate: query => {
      const key = query.queryKey;
      if (key[0] !== userId) return false;
      const path = typeof key[1] === "string" ? key[1] : "";
      if (path.startsWith(prefix)) return true;
      // notifications use [userId, outletId, "notifications"]
      if (prefix === "/api/notifications" && key[2] === "notifications") return true;
      if (prefix === "/api/dashboard" && (path.includes("/api/dashboard") || key.includes("daily-overview") || key.includes("operations-books"))) return true;
      return false;
    },
  })));
}

export function useWrite() {
  const userId = useSession(s => s.user?.id);
  const saving = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function save<T = unknown>(path: string, body?: unknown, method = "POST", effects?: readonly WriteEffect[]): Promise<T> {
    if (saving.current) throw new Error("A save is already in progress.");
    saving.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await api<T>(path, { method, body });
      await invalidateWriteEffects(userId, effects ?? effectsForPath(path, method));
      return result;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not save your changes.");
      throw failure;
    } finally { saving.current = false; setBusy(false); }
  }
  return { save, busy, error, clearError: () => setError(null) };
}
