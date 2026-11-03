import { useQuery } from "@tanstack/react-query";
import { api, scoped } from "../../core/api";
import { useSession } from "../../core/session";
import { validDate } from "../../core/format";
import type { Equipment, Product } from "../../core/types";
import { businessDayKey, cutoffOf, dailyOverview, mapOverviewSales, overlapsDay, type MeterReading, type OperationsBooks, type OverviewBundle, type OverviewShift, type SaleDocument } from "./daily-model";

export function useOperationsBooks(from: string, to = from) {
  const { outletId, user } = useSession();
  return useQuery<OperationsBooks, Error>({
    queryKey: [user?.id, outletId, "operations-books", from, to],
    enabled: !!user && !!outletId,
    queryFn: ({ signal }) => loadOperationsBooks(outletId, from, to, signal),
  });
}
export async function loadOperationsBooks(outletId: string, from: string, to = from, signal?: AbortSignal): Promise<OperationsBooks> {
  validDate(from); validDate(to);
  if (from > to) throw new Error("From date must not follow to date.");
  const read = <T,>(path: string) => api<T>(scoped(path, outletId), { signal });
  const [dealer, shifts, readings, documents, equipment, products] = await Promise.all([
    read<{ desk?: { businessDayEnd?: string } }>("/api/dealer"),
    read<OverviewShift[]>("/api/shifts"), read<MeterReading[]>("/api/readings"),
    read<SaleDocument[]>("/api/documents?kind=sale,purchase"), read<(Equipment & { nozzles?: Equipment[] })[]>("/api/equipment"), read<Product[]>("/api/products"),
  ]);
  const cutoff = cutoffOf(dealer.desk?.businessDayEnd);
  const start = Date.parse(`${from}T${cutoff}:00+05:30`), end = Date.parse(`${to}T${cutoff}:00+05:30`) + 86400000;
  const relevant = shifts.filter(s => overlapsDay(s, from, cutoff) || overlapsDay(s, to, cutoff) || (Date.parse(s.startsAt) >= start && Date.parse(s.startsAt) < end));
  const bundles = await Promise.all(relevant.map(s => api<OverviewBundle>(`/api/shifts/${s.id}/entry`, { signal })));
  const byId = new Map(bundles.map(b => [b.shift.id, b]));
  const hydrated = shifts.map(s => {
    const bundle = byId.get(s.id);
    return bundle ? { ...s, entry: { ...s.entry, ...bundle.shift.entry, creditSales: bundle.creditSales ?? bundle.shift.entry.creditSales } } : s;
  });
  const flatEquipment = [...new Map(equipment.flatMap(e => [e, ...(e.nozzles ?? [])]).map(e => [e.id, e])).values()];
  return { shifts: hydrated, sales: mapOverviewSales(documents), documents, equipment: flatEquipment, products, readings, cutoff };
}
export function useDailyOverview(date?: string) {
  const { outletId, user } = useSession();
  const query = useQuery({
    queryKey: [user?.id, outletId, "daily-overview", date ?? "current-business-day"],
    enabled: !!user && !!outletId,
    queryFn: async ({ signal }) => {
      const dealer = await api<{ desk?: { businessDayEnd?: string } }>(scoped("/api/dealer", outletId), { signal });
      const cutoff = cutoffOf(dealer.desk?.businessDayEnd);
      const selectedDate = date ?? businessDayKey(new Date().toISOString(), cutoff);
      validDate(selectedDate);
      const books = await loadOperationsBooks(outletId, selectedDate, selectedDate, signal);
      return { ...dailyOverview(selectedDate, books.shifts, books.sales, books.cutoff), date: selectedDate };
    },
    refetchInterval: date ? false : 60_000,
  });
  return {
    data: query.data,
    isPending: query.isPending, error: query.error, refetch: query.refetch,
  };
}
