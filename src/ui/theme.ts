export const colors = {
  background: "#f4f1ee", surface: "#ffffff", ink: "#333333", muted: "#6b6b6b",
  primary: "#e63425", primaryLight: "#fcebe9", border: "#e5e5e5",
  secondary: "#1a1c29", secondaryForeground: "#f3f3f3", subtle: "#eeeeee",
  orange: "#f59e0b", danger: "#e63425", dangerLight: "#fcebe9",
  warning: "#a16207", warningLight: "#fef3c7", success: "#10b981",
};

export const fonts = {
  regular: "Inter_400Regular",
  medium: "Inter_500Medium",
  semibold: "Inter_600SemiBold",
  bold: "Inter_700Bold",
  extrabold: "Inter_800ExtraBold",
  black: "Inter_900Black",
};

export function fontForWeight(weight?: string | number): string {
  if (weight === "bold") return fonts.bold;
  const numeric = Number(weight);
  if (numeric >= 900) return fonts.black;
  if (numeric >= 800) return fonts.extrabold;
  if (numeric >= 700) return fonts.bold;
  if (numeric >= 600) return fonts.semibold;
  if (numeric >= 500) return fonts.medium;
  return fonts.regular;
}
