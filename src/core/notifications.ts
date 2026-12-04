import { useQuery } from "@tanstack/react-query";
import { api, scoped } from "./api";
import { useSession } from "./session";
import { queryClient } from "./cache";

export interface Notice {
  id: string;
  tone: "bad" | "warn" | "info";
  text: string;
  href: string;
}

export type NoticeHistory = Notice & { readAt: string };

export function useNotifications() {
  const { user, outletId } = useSession();
  return useQuery<Notice[], Error>({
    queryKey: [user?.id, outletId, "notifications"],
    enabled: !!user && !!outletId,
    queryFn: ({ signal }) => api<Notice[]>(scoped("/api/notifications", outletId), { signal }),
    refetchInterval: 60_000,
  });
}

export function useNotificationHistory() {
  const { user, outletId } = useSession();
  return useQuery<NoticeHistory[], Error>({
    queryKey: [user?.id, outletId, "notifications-history"],
    enabled: !!user && !!outletId,
    queryFn: ({ signal }) => api<NoticeHistory[]>(scoped("/api/notifications/history", outletId), { signal }),
  });
}

export async function markNotificationsRead(outletId: string, items: Notice[]) {
  if (!outletId || !items.length) return;
  await api<{ ok: boolean; count: number }>("/api/notifications/read", {
    method: "POST",
    body: { outletId, items },
  });
  await queryClient.invalidateQueries({
    predicate: query => query.queryKey[2] === "notifications" || query.queryKey[2] === "notifications-history",
  });
}

export function moduleForNotice(notice: Notice): string | null {
  const segment = notice.href.split("?")[0].split("/").filter(Boolean)[0];
  return segment || null;
}
