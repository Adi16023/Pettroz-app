import React, { useRef, useState } from "react";
import { Modal, Pressable, StyleSheet, View } from "react-native";
import { Icon } from "./icon";
import { Text, TextInput } from "./typography";
import { colors } from "./theme";
import { today } from "../core/format";
import { DateField } from "./desk";

const SIZE = 260;
const CENTER = SIZE / 2;
const RADIUS = 96;

function pad(value: number) {
  return String(value).padStart(2, "0");
}

function nowTime() {
  const now = new Date();
  return `${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

function readTime(value: string) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return null;
  return { hour, minute };
}

function parseTime(value: string) {
  return readTime(value) ?? readTime(nowTime()) ?? { hour: 0, minute: 0 };
}

function formatTime(value: string) {
  const parsed = readTime(value);
  if (!parsed) return "Select time";
  return `${parsed.hour % 12 || 12}:${pad(parsed.minute)} ${parsed.hour >= 12 ? "PM" : "AM"}`;
}

function point(index: number, count: number) {
  const angle = (index / count) * Math.PI * 2 - Math.PI / 2;
  return { x: CENTER + RADIUS * Math.cos(angle), y: CENTER + RADIUS * Math.sin(angle) };
}

function angleOf(x: number, y: number) {
  let degrees = Math.atan2(y - CENTER, x - CENTER) * (180 / Math.PI) + 90;
  if (degrees < 0) degrees += 360;
  return degrees;
}

function toStored(hour: number, minute: number) {
  return `${pad(hour)}:${pad(minute)}`;
}

function ClockFace({ mode, hour, minute, onHour, onMinute, onHourDone }: {
  mode: "hour" | "minute";
  hour: number;
  minute: number;
  onHour: (hour: number) => void;
  onMinute: (minute: number) => void;
  onHourDone: () => void;
}) {
  const face = useRef<{ measureInWindow: (callback: (x: number, y: number, width: number, height: number) => void) => void } | null>(null);
  const origin = useRef({ x: 0, y: 0, width: SIZE, height: SIZE });
  const hourNow = useRef(hour);
  const [, setTick] = useState(0);

  function measure() {
    face.current?.measureInWindow((x, y, width, height) => {
      origin.current = { x, y, width: width || SIZE, height: height || SIZE };
    });
  }

  function apply(pageX: number, pageY: number) {
    const scaleX = SIZE / origin.current.width;
    const scaleY = SIZE / origin.current.height;
    const x = (pageX - origin.current.x) * scaleX;
    const y = (pageY - origin.current.y) * scaleY;
    const degrees = angleOf(x, y);
    if (mode === "hour") {
      const slot = Math.round(degrees / 30) % 12;
      const hour12 = slot === 0 ? 12 : slot;
      const pm = hourNow.current >= 12;
      const next = hour12 === 12 ? (pm ? 12 : 0) : hour12 + (pm ? 12 : 0);
      hourNow.current = next;
      onHour(next);
      return;
    }
    onMinute(Math.round(degrees / 6) % 60);
  }

  const hour12 = hour % 12 || 12;
  const handAngle = mode === "hour" ? (hour12 % 12) * 30 : minute * 6;
  const tip = point(mode === "hour" ? hour12 % 12 : minute / 5, 12);
  const labels = mode === "hour"
    ? Array.from({ length: 12 }, (_, index) => ({ key: index, label: String(index === 0 ? 12 : index), active: (index === 0 ? 12 : index) === hour12 }))
    : Array.from({ length: 12 }, (_, index) => ({ key: index, label: pad(index * 5), active: minute % 5 === 0 && minute / 5 === index }));

  return <View
    ref={node => { face.current = node as typeof face.current; }}
    onLayout={measure}
    onStartShouldSetResponder={() => true}
    onMoveShouldSetResponder={() => true}
    onResponderGrant={event => {
      hourNow.current = hour;
      const pageX = event.nativeEvent.pageX;
      const pageY = event.nativeEvent.pageY;
      face.current?.measureInWindow((x, y, width, height) => {
        origin.current = { x, y, width: width || SIZE, height: height || SIZE };
        apply(pageX, pageY);
        setTick(value => value + 1);
      });
      measure();
    }}
    onResponderMove={event => apply(event.nativeEvent.pageX, event.nativeEvent.pageY)}
    onResponderRelease={() => { if (mode === "hour") onHourDone(); }}
    style={t.clock}
  >
    <View style={t.face} />
    <View pointerEvents="none" style={[t.handSpin, { transform: [{ rotate: `${handAngle}deg` }] }]}>
      <View style={t.hand} />
    </View>
    <View pointerEvents="none" style={[t.mark, t.markOn, { left: tip.x - 18, top: tip.y - 18 }]} />
    <View style={t.hub} />
    {labels.map(item => {
      const pos = point(item.key, 12);
      return <Pressable
        key={`${mode}-${item.key}`}
        accessibilityRole="button"
        accessibilityLabel={mode === "hour" ? `Hour ${item.label}` : `Minute ${item.label}`}
        onPress={() => {
          if (mode === "hour") {
            const hour12Value = Number(item.label);
            const pm = hour >= 12;
            onHour(hour12Value === 12 ? (pm ? 12 : 0) : hour12Value + (pm ? 12 : 0));
            onHourDone();
            return;
          }
          onMinute(Number(item.label));
        }}
        style={[t.mark, { left: pos.x - 18, top: pos.y - 18 }]}
      >
        <Text style={[t.markText, item.active && t.markTextOn]}>{item.label}</Text>
      </Pressable>;
    })}
    {mode === "minute" && minute % 5 !== 0 ? <View pointerEvents="none" style={[t.mark, { left: tip.x - 18, top: tip.y - 18 }]}>
      <Text style={[t.markText, t.markTextOn]}>{pad(minute)}</Text>
    </View> : null}
  </View>;
}

export function TimeField({ label, value, onChange, allowEmpty = false, compact, disabled, hideLabel }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  allowEmpty?: boolean;
  compact?: boolean;
  disabled?: boolean;
  hideLabel?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"hour" | "minute">("hour");
  const [keyboard, setKeyboard] = useState(false);
  const initial = parseTime(value);
  const [hour, setHour] = useState(initial.hour);
  const [minute, setMinute] = useState(initial.minute);
  const [hourText, setHourText] = useState(String(initial.hour % 12 || 12));
  const [minuteText, setMinuteText] = useState(pad(initial.minute));
  const pm = hour >= 12;

  function openPicker() {
    if (disabled) return;
    const next = parseTime(value);
    setHour(next.hour);
    setMinute(next.minute);
    setHourText(String(next.hour % 12 || 12));
    setMinuteText(pad(next.minute));
    setMode("hour");
    setKeyboard(false);
    setOpen(true);
  }

  function setPeriod(nextPm: boolean) {
    setHour(current => {
      if (nextPm && current < 12) return current + 12;
      if (!nextPm && current >= 12) return current - 12;
      return current;
    });
  }

  function fromKeyboard() {
    const hour12 = Math.min(12, Math.max(1, Number(hourText) || (hour % 12 || 12)));
    const nextMinute = Math.min(59, Math.max(0, Number(minuteText) || 0));
    const nextHour = hour12 === 12 ? (pm ? 12 : 0) : hour12 + (pm ? 12 : 0);
    return { hour: nextHour, minute: nextMinute, hour12 };
  }

  function toggleKeyboard() {
    if (keyboard) {
      const next = fromKeyboard();
      setHour(next.hour);
      setMinute(next.minute);
      setHourText(String(next.hour12));
      setMinuteText(pad(next.minute));
      setKeyboard(false);
      return;
    }
    setHourText(String(hour % 12 || 12));
    setMinuteText(pad(minute));
    setKeyboard(true);
  }

  function confirm() {
    const next = keyboard ? fromKeyboard() : { hour, minute };
    onChange(toStored(next.hour, next.minute));
    setOpen(false);
  }

  return <View style={compact ? t.compactField : t.field}>
    {hideLabel ? null : <Text style={t.label}>{label}</Text>}
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityValue={{ text: formatTime(value) }}
      disabled={disabled}
      onPress={openPicker}
      style={[t.value, compact && t.valueCompact, disabled && t.disabled]}
    >
      <Icon name="time" size={compact ? 14 : 16} color={colors.primary} />
      <Text numberOfLines={1} style={[t.valueText, compact && t.valueTextCompact, t.flex, !readTime(value) && t.placeholder]}>{formatTime(value)}</Text>
      <Icon name="chevron-down" size={compact ? 14 : 16} color={colors.muted} />
    </Pressable>
    <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
      <View style={t.overlay}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close time picker" onPress={() => setOpen(false)} style={t.scrim} />
        <View style={t.dialog} accessibilityViewIsModal>
          <Text style={t.title}>{label}</Text>
          <View style={t.readout}>
            <Pressable accessibilityRole="button" accessibilityLabel="Choose hour" onPress={() => { setMode("hour"); setKeyboard(false); }} style={[t.part, mode === "hour" && !keyboard && t.partOn]}>
              <Text style={[t.partText, mode === "hour" && !keyboard && t.partTextOn]}>{keyboard ? (hourText || "–") : String(hour % 12 || 12)}</Text>
            </Pressable>
            <Text style={t.colon}>:</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Choose minute" onPress={() => { setMode("minute"); setKeyboard(false); }} style={[t.part, mode === "minute" && !keyboard && t.partOn]}>
              <Text style={[t.partText, mode === "minute" && !keyboard && t.partTextOn]}>{keyboard ? (minuteText || "–") : pad(minute)}</Text>
            </Pressable>
            <View style={t.period}>
              <Pressable accessibilityRole="button" accessibilityLabel="AM" accessibilityState={{ selected: !pm }} onPress={() => setPeriod(false)} style={[t.periodBtn, !pm && t.periodOn]}>
                <Text style={[t.periodText, !pm && t.periodTextOn]}>AM</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="PM" accessibilityState={{ selected: pm }} onPress={() => setPeriod(true)} style={[t.periodBtn, pm && t.periodOn]}>
                <Text style={[t.periodText, pm && t.periodTextOn]}>PM</Text>
              </Pressable>
            </View>
          </View>
          {keyboard ? <View style={t.keys}>
            <TextInput accessibilityLabel="Hour" keyboardType="number-pad" value={hourText} onChangeText={text => setHourText(text.replace(/[^\d]/g, "").slice(0, 2))} style={t.keyInput} />
            <Text style={t.colon}>:</Text>
            <TextInput accessibilityLabel="Minute" keyboardType="number-pad" value={minuteText} onChangeText={text => setMinuteText(text.replace(/[^\d]/g, "").slice(0, 2))} style={t.keyInput} />
          </View> : <ClockFace
            mode={mode}
            hour={hour}
            minute={minute}
            onHour={next => { setHour(next); setHourText(String(next % 12 || 12)); }}
            onMinute={next => { setMinute(next); setMinuteText(pad(next)); }}
            onHourDone={() => setMode("minute")}
          />}
          <View style={t.actions}>
            <Pressable accessibilityRole="button" accessibilityLabel={keyboard ? "Use clock" : "Type time"} onPress={toggleKeyboard} style={t.modeBtn}>
              <Text style={t.link}>{keyboard ? "Clock" : "Keyboard"}</Text>
            </Pressable>
            <View style={t.flex} />
            {allowEmpty ? <Pressable accessibilityRole="button" onPress={() => { onChange(""); setOpen(false); }}><Text style={t.link}>Clear</Text></Pressable> : null}
            <Pressable accessibilityRole="button" onPress={() => setOpen(false)}><Text style={t.link}>Cancel</Text></Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Set time" onPress={confirm} style={t.ok}>
              <Text style={t.okText}>OK</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  </View>;
}

export function DateTimeField({ label, value, onChange, allowEmpty = false }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  allowEmpty?: boolean;
}) {
  const date = /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : "";
  const time = /T\d{2}:\d{2}/.test(value) ? value.slice(11, 16) : (readTime(value) ? value : "");
  return <View style={t.stack}>
    <DateField label={`${label} date`} value={date} allowEmpty={allowEmpty} onChange={next => {
      if (!next) { onChange(""); return; }
      onChange(`${next}T${time || "00:00"}`);
    }} />
    <TimeField label={`${label} time`} value={time} allowEmpty={allowEmpty} onChange={next => {
      if (!next) { onChange(""); return; }
      onChange(`${date || today()}T${next}`);
    }} />
  </View>;
}

const t = StyleSheet.create({
  flex: { flex: 1 },
  stack: { gap: 10 },
  field: { gap: 7 },
  compactField: { gap: 0 },
  label: { fontSize: 14, fontWeight: "500", color: colors.ink },
  value: { minHeight: 48, borderRadius: 12, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12 },
  valueCompact: { minHeight: 36, height: 36, borderRadius: 8, paddingHorizontal: 8, gap: 4 },
  valueText: { fontSize: 15, fontWeight: "600", color: colors.ink },
  valueTextCompact: { fontSize: 13 },
  placeholder: { color: colors.muted, fontWeight: "500" },
  disabled: { opacity: 0.5 },
  overlay: { flex: 1, justifyContent: "center", paddingHorizontal: 20, backgroundColor: "#1a1c2966" },
  scrim: { ...StyleSheet.absoluteFill },
  dialog: {
    backgroundColor: colors.surface, borderRadius: 20, padding: 18, gap: 16, width: "100%", maxWidth: 340, alignSelf: "center",
    shadowColor: "#333333", shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.18, shadowRadius: 24, elevation: 8,
  },
  title: { fontSize: 13, fontWeight: "600", color: colors.muted },
  readout: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  part: { minWidth: 68, minHeight: 56, borderRadius: 12, backgroundColor: colors.subtle, alignItems: "center", justifyContent: "center", paddingHorizontal: 8 },
  partOn: { backgroundColor: colors.primaryLight },
  partText: { fontSize: 32, fontWeight: "700", color: colors.ink, fontVariant: ["tabular-nums"] },
  partTextOn: { color: colors.primary },
  colon: { fontSize: 28, fontWeight: "700", color: colors.ink },
  period: { marginLeft: 4, borderRadius: 10, overflow: "hidden", borderWidth: 1, borderColor: colors.border },
  periodBtn: { minWidth: 46, minHeight: 28, alignItems: "center", justifyContent: "center", paddingHorizontal: 8 },
  periodOn: { backgroundColor: colors.primary },
  periodText: { fontSize: 12, fontWeight: "700", color: colors.muted },
  periodTextOn: { color: "#fff" },
  clock: { width: SIZE, height: SIZE, alignSelf: "center" },
  face: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, borderRadius: SIZE / 2, backgroundColor: colors.background },
  handSpin: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
  hand: { position: "absolute", left: CENTER - 1.5, top: CENTER - RADIUS, width: 3, height: RADIUS, backgroundColor: colors.primary, borderRadius: 2 },
  hub: { position: "absolute", left: CENTER - 5, top: CENTER - 5, width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary },
  mark: { position: "absolute", width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  markOn: { backgroundColor: colors.primary },
  markText: { fontSize: 14, fontWeight: "700", color: colors.ink },
  markTextOn: { color: "#fff" },
  keys: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, minHeight: SIZE },
  keyInput: { width: 84, minHeight: 56, borderRadius: 12, borderWidth: 1, borderColor: colors.border, textAlign: "center", fontSize: 28, color: colors.ink, backgroundColor: colors.background },
  actions: { flexDirection: "row", alignItems: "center", gap: 14 },
  modeBtn: { minHeight: 40, justifyContent: "center" },
  link: { color: colors.primary, fontWeight: "700", fontSize: 14 },
  ok: { minHeight: 40, borderRadius: 10, backgroundColor: colors.primary, paddingHorizontal: 16, alignItems: "center", justifyContent: "center" },
  okText: { color: "#fff", fontWeight: "700", fontSize: 14 },
});
