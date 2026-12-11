import React, { useEffect, useState } from "react";
import { Modal, Pressable, StyleSheet, View } from "react-native";
import { Button } from "./index";
import { Icon } from "./icon";
import { Text } from "./typography";
import { colors } from "./theme";

export type ConfirmOptions = {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
};

type Pending = ConfirmOptions & { resolve: (value: boolean) => void };

let present: ((options: ConfirmOptions) => Promise<boolean>) | null = null;

export function confirmDialog(options: ConfirmOptions) {
  if (!present) return Promise.resolve(false);
  return present(options);
}

export function confirmDiscard(action: () => void, message = "Unsaved changes will be lost.") {
  void confirmDialog({
    title: "Discard changes?",
    message,
    confirmLabel: "Discard",
    cancelLabel: "Keep editing",
    destructive: true,
  }).then(ok => { if (ok) action(); });
}

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [pending, setPending] = useState<Pending | null>(null);

  useEffect(() => {
    present = options => new Promise(resolve => {
      setPending(current => {
        current?.resolve(false);
        return { ...options, resolve };
      });
    });
    return () => { present = null; };
  }, []);

  const close = (value: boolean) => {
    pending?.resolve(value);
    setPending(null);
  };

  return <>
    {children}
    <Modal visible={Boolean(pending)} transparent animationType="fade" onRequestClose={() => close(false)}>
      <View style={s.overlay}>
        <Pressable style={s.scrim} accessibilityLabel="Keep editing" onPress={() => close(false)} />
        <View style={s.card} accessibilityViewIsModal>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" hitSlop={8} onPress={() => close(false)} style={s.close}>
            <Icon name="close" size={18} color={colors.muted} />
          </Pressable>
          <Text style={s.title}>{pending?.title}</Text>
          <Text style={s.body}>{pending?.message}</Text>
          <View style={s.actions}>
            <Button title={pending?.cancelLabel ?? "Cancel"} variant="secondary" onPress={() => close(false)} />
            <Button title={pending?.confirmLabel ?? "Confirm"} variant={pending?.destructive ? "danger" : "primary"} onPress={() => close(true)} />
          </View>
        </View>
      </View>
    </Modal>
  </>;
}

const s = StyleSheet.create({
  overlay: { flex: 1, justifyContent: "center", paddingHorizontal: 24, backgroundColor: "#1a1c2966" },
  scrim: { ...StyleSheet.absoluteFill },
  card: {
    backgroundColor: colors.surface, borderRadius: 12, paddingTop: 22, paddingHorizontal: 20, paddingBottom: 18, gap: 10,
    shadowColor: "#333333", shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.18, shadowRadius: 24, elevation: 8,
  },
  close: { position: "absolute", top: 10, right: 10, width: 32, height: 32, alignItems: "center", justifyContent: "center", zIndex: 1 },
  title: { fontSize: 18, fontWeight: "700", color: colors.ink, paddingRight: 28 },
  body: { fontSize: 15, lineHeight: 22, color: colors.muted },
  actions: { flexDirection: "row", justifyContent: "flex-end", flexWrap: "wrap", gap: 10, marginTop: 8 },
});
