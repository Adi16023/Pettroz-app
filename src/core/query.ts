import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useIsFocused } from "expo-router/react-navigation";
import { api } from "./api";
import { useSession } from "./session";
import { queryClient } from "./cache";
export { queryClient } from "./cache";
export function useResource<T>(path: string | null) {
  const userId = useSession(s => s.user?.id);
  const focused = useIsFocused();
  return useQuery({
    queryKey: [userId, path],
    queryFn: ({ signal }) => {
      if (!path) throw new Error("Choose an outlet before loading this tool.");
      return api<T>(path, { signal });
    },
    enabled: Boolean(path && userId && focused),
  });
}
export function useWrite() {
  const saving = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function save<T = unknown>(path: string, body?: unknown, method = "POST"): Promise<T> {
    if (saving.current) throw new Error("A save is already in progress.");
    saving.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await api<T>(path, { method, body });
      await queryClient.invalidateQueries();
      return result;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not save your changes.");
      throw failure;
    } finally { saving.current = false; setBusy(false); }
  }
  return { save, busy, error, clearError: () => setError(null) };
}
