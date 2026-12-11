import { create } from "zustand";

export type AttendanceSection =
  | "overview"
  | "records"
  | "employees"
  | "register"
  | "shifts"
  | "roster"
  | "leave"
  | "balances"
  | "payroll"
  | "queries"
  | "reports"
  | "settings";

export type AttendanceIntent =
  | "create-punch"
  | "create-employee"
  | "create-leave"
  | "create-query"
  | "create-advance"
  | null;

interface AttendanceNav {
  section: AttendanceSection;
  intent: AttendanceIntent;
  /** Dealer attendance workspace starts on the attendance home screen. */
  home: boolean;
  open: (section: AttendanceSection, intent?: AttendanceIntent) => void;
  showHome: () => void;
  clearIntent: () => void;
  reset: () => void;
}

export const useAttendanceNav = create<AttendanceNav>(set => ({
  section: "records",
  intent: null,
  home: true,
  open: (section, intent = null) => set({ section, intent, home: false }),
  showHome: () => set({ home: true, intent: null }),
  clearIntent: () => set({ intent: null }),
  reset: () => set({ section: "records", intent: null, home: true }),
}));
