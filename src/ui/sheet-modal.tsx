import React, { useEffect, useState } from "react";
import { Animated, Dimensions, Easing, Modal, Pressable, StyleSheet, View } from "react-native";

const TRAVEL = Dimensions.get("window").height;

/**
 * Bottom sheet whose dark backdrop fades in place.
 * Only the sheet itself slides up and down.
 */
export function SheetModal({ visible, onClose, children, closeLabel = "Close", dismissDisabled }: {
  visible: boolean;
  onClose: () => void;
  children: React.ReactNode;
  closeLabel?: string;
  dismissDisabled?: boolean;
}) {
  const [present, setPresent] = useState(visible);
  const [progress] = useState(() => new Animated.Value(visible ? 1 : 0));
  if (visible && !present) setPresent(true);

  useEffect(() => {
    if (!present) return;
    const animation = Animated.timing(progress, {
      toValue: visible ? 1 : 0,
      duration: visible ? 260 : 200,
      easing: visible ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start(({ finished }) => {
      if (finished && !visible) setPresent(false);
    });
    return () => animation.stop();
  }, [present, visible, progress]);

  if (!present) return null;

  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [TRAVEL, 0] });

  return <Modal
    visible={present}
    transparent
    animationType="none"
    presentationStyle="overFullScreen"
    statusBarTranslucent
    onRequestClose={dismissDisabled ? undefined : onClose}
  >
    <View style={s.root}>
      <Animated.View style={[StyleSheet.absoluteFill, s.scrim, { opacity: progress }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={closeLabel}
          disabled={dismissDisabled}
          onPress={onClose}
          style={s.fill}
        />
      </Animated.View>
      <Animated.View pointerEvents="box-none" style={[s.sheetWrap, { transform: [{ translateY }] }]}>
        {children}
      </Animated.View>
    </View>
  </Modal>;
}

const s = StyleSheet.create({
  root: { flex: 1, justifyContent: "flex-end" },
  sheetWrap: { width: "100%", height: "100%", justifyContent: "flex-end" },
  scrim: { backgroundColor: "#1a1c2966" },
  fill: { flex: 1 },
});
