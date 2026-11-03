import { useQuery } from "@tanstack/react-query";
import { api, scoped } from "./api";
import { useSession } from "./session";

export interface Notice {
  id: string;
  tone: "bad" | "warn" | "info";
  text: string;
  href: string;
}

export function useNotifications() {
  const { user, outletId } = useSession();
  return useQuery<Notice[], Error>({
    queryKey: [user?.id, outletId, "notifications"],
    enabled: !!user && !!outletId,
    queryFn: ({ signal }) => api<Notice[]>(scoped("/api/notifications", outletId), { signal }),
    refetchInterval: 60_000,
  });
}

export function moduleForNotice(notice: Notice): string | null {
  const segment = notice.href.split("?")[0].split("/").filter(Boolean)[0];
  return segment || null;
}
