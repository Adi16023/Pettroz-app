import { colors, surface } from "./theme";

/** Attendance HRMS layout tokens — same palette as the rest of the app. */
export const hrms = {
  background: colors.background,
  surface: colors.surface,
  ink: colors.ink,
  muted: colors.muted,
  soft: colors.primaryLight,
  accent: colors.primary,
  brown: colors.secondary,
  taupe: colors.muted,
  border: colors.border,
  cardDark: colors.secondary,
  cardDarkText: colors.secondaryForeground,
  cardDarkMuted: "#a8aab8",
  iconWash: colors.subtle,
  success: colors.success,
  danger: colors.danger,
} as const;

export const hrmsSurface = {
  ...surface,
  borderRadius: 22,
} as const;
