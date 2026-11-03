import Ionicons from "@expo/vector-icons/Ionicons";
import type { ComponentProps } from "react";
export function Icon(props: ComponentProps<typeof Ionicons>) {
  return <Ionicons {...props} accessible={false} aria-hidden />;
}
