import { forwardRef, type ComponentRef } from "react";
import {
  StyleSheet, Text as NativeText, TextInput as NativeTextInput,
  type TextProps, type TextInputProps, type TextStyle, type StyleProp,
} from "react-native";
import { colors, fontForWeight } from "./theme";

function typography(style: StyleProp<TextStyle>) {
  const resolved = StyleSheet.flatten(style);
  // Prefer an explicit Inter family (e.g. fonts.extrabold); otherwise map fontWeight → family.
  return {
    fontFamily: resolved?.fontFamily ?? fontForWeight(resolved?.fontWeight),
    fontWeight: "normal" as const,
  };
}

export const Text = forwardRef<ComponentRef<typeof NativeText>, TextProps>(function Text({ style, ...props }, ref) {
  return <NativeText ref={ref} {...props} style={[{ color: colors.ink }, style, typography(style)]} />;
});

export const TextInput = forwardRef<ComponentRef<typeof NativeTextInput>, TextInputProps>(function TextInput({ style, ...props }, ref) {
  return <NativeTextInput ref={ref} {...props} style={[{ color: colors.ink }, style, typography(style)]} />;
});
