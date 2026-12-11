import React, { useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { SheetModal } from "./sheet-modal";
import { Icon } from "./icon";
import { Text } from "./typography";
import { colors } from "./theme";
import { dateLabel, today } from "../core/format";
import { monthCells } from "../core/date-range";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function DateField({ label, value, onChange, allowEmpty = false, inline = false }: {
  label: string; value: string; onChange: (value: string) => void; allowEmpty?: boolean; inline?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [pane, setPane] = useState<"days" | "months" | "years">("days");
  const selected = /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : today();
  const [cursor, setCursor] = useState(() => selected.slice(0, 7));
  const [yearAnchor, setYearAnchor] = useState(() => Number(selected.slice(0, 4)));
  const year = Number(cursor.slice(0, 4));
  const month = Number(cursor.slice(5, 7)) - 1;
  const cells = useMemo(() => monthCells(year, month), [year, month]);
  const monthName = new Date(year, month, 1).toLocaleDateString("en-IN", { month: "long" });
  const years = Array.from({ length: 12 }, (_, index) => yearAnchor - 5 + index);
  function setCursorMonth(nextYear: number, nextMonth: number) {
    const date = new Date(nextYear, nextMonth, 1, 12);
    setCursor(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`);
  }
  function move(delta: number) {
    if (pane === "years") {
      setYearAnchor(current => current + delta * 12);
      return;
    }
    if (pane === "months") {
      setCursorMonth(year + delta, month);
      return;
    }
    setCursorMonth(year, month + delta);
  }
  function openCalendar() {
    if (inline && open) {
      setOpen(false);
      return;
    }
    setCursor(selected.slice(0, 7));
    setYearAnchor(Number(selected.slice(0, 4)));
    setPane("days");
    setOpen(true);
  }
  const calendar = <>
    <View style={d.calHead}>
      <Pressable accessibilityRole="button" accessibilityLabel={pane === "years" ? "Previous years" : pane === "months" ? "Previous year" : "Previous month"} onPress={() => move(-1)} style={d.step}><Icon name="chevron-back" size={18} color={colors.ink} /></Pressable>
      <View style={d.calTitleRow}>
        <Pressable accessibilityRole="button" accessibilityLabel="Choose month" onPress={() => setPane(pane === "months" ? "days" : "months")} style={[d.calPick, pane === "months" && d.calPickOn]}>
          <Text style={[d.calTitle, pane === "months" && d.calPickTextOn]}>{monthName}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Choose year" onPress={() => { setYearAnchor(year); setPane(pane === "years" ? "days" : "years"); }} style={[d.calPick, pane === "years" && d.calPickOn]}>
          <Text style={[d.calTitle, pane === "years" && d.calPickTextOn]}>{year}</Text>
        </Pressable>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={pane === "years" ? "Next years" : pane === "months" ? "Next year" : "Next month"} onPress={() => move(1)} style={d.step}><Icon name="chevron-forward" size={18} color={colors.ink} /></Pressable>
    </View>
    {pane === "months" ? <View style={d.grid}>{MONTHS.map((name, index) =>
      <Pressable key={name} accessibilityRole="button" accessibilityLabel={name} onPress={() => { setCursorMonth(year, index); setPane("days"); }} style={[d.pickCell, index === month && d.dayActive]}>
        <Text style={[d.dayText, index === month && d.dayTextActive]}>{name}</Text>
      </Pressable>)}</View> : null}
    {pane === "years" ? <View style={d.grid}>{years.map(item =>
      <Pressable key={item} accessibilityRole="button" accessibilityLabel={String(item)} onPress={() => { setCursorMonth(item, month); setPane("days"); }} style={[d.pickCell, item === year && d.dayActive]}>
        <Text style={[d.dayText, item === year && d.dayTextActive]}>{item}</Text>
      </Pressable>)}</View> : null}
    {pane === "days" ? <>
      <View style={d.week}>{["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map(day => <Text key={day} style={d.weekDay}>{day}</Text>)}</View>
      <View style={d.grid}>{cells.map((day, index) => day
        ? <Pressable key={day} accessibilityRole="button" onPress={() => { onChange(day); setOpen(false); }} style={[d.day, day === value && d.dayActive, day === today() && d.dayToday]}>
          <Text style={[d.dayText, day === value && d.dayTextActive]}>{Number(day.slice(8))}</Text>
        </Pressable>
        : <View key={`empty-${index}`} style={d.day} />)}</View>
    </> : null}
    <View style={d.calActions}>
      {allowEmpty ? <Pressable accessibilityRole="button" onPress={() => { onChange(""); setOpen(false); }}><Text style={d.link}>Clear</Text></Pressable> : <View />}
      <Pressable accessibilityRole="button" onPress={() => { onChange(today()); setOpen(false); }}><Text style={d.link}>Today</Text></Pressable>
    </View>
  </>;
  return <View style={d.field}>
    <Text style={d.fieldLabel}>{label}</Text>
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={openCalendar} style={d.dateValue}>
      <Icon name="calendar-days" size={16} color={colors.primary} />
      <Text style={[d.dateText, d.flex]}>{value ? dateLabel(`${value}T12:00:00`) : "Any date"}</Text>
      <Icon name="chevron-down" size={16} color={colors.muted} />
    </Pressable>
    {inline ? (open ? <View style={d.inline}>{calendar}</View> : null) : <SheetModal visible={open} onClose={() => setOpen(false)} closeLabel="Close calendar">
        <View style={d.sheet}>{calendar}</View>
    </SheetModal>}
  </View>;
}

const d = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  field: { gap: 7 },
  fieldLabel: { fontSize: 14, fontWeight: "500", color: colors.ink },
  step: { width: 40, height: 40, borderRadius: 12, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.border },
  dateValue: { minHeight: 48, borderRadius: 12, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12 },
  dateText: { fontSize: 15, fontWeight: "600", color: colors.ink },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: 18, paddingBottom: 32, gap: 12 },
  inline: { borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 10, gap: 8, backgroundColor: colors.subtle },
  calHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  calTitleRow: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  calPick: { minHeight: 36, borderRadius: 10, paddingHorizontal: 10, alignItems: "center", justifyContent: "center", backgroundColor: colors.subtle },
  calPickOn: { backgroundColor: colors.primaryLight },
  calPickTextOn: { color: colors.primary },
  calTitle: { fontSize: 16, fontWeight: "700", color: colors.ink },
  pickCell: { width: "33.33%", height: 48, alignItems: "center", justifyContent: "center", borderRadius: 10 },
  week: { flexDirection: "row" },
  weekDay: { width: "14.28%", textAlign: "center", color: colors.muted, fontSize: 12, fontWeight: "600" },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  day: { width: "14.28%", height: 40, alignItems: "center", justifyContent: "center", borderRadius: 10 },
  dayActive: { backgroundColor: colors.primary },
  dayToday: { borderWidth: 1, borderColor: colors.primary },
  dayText: { fontSize: 14, fontWeight: "600", color: colors.ink },
  dayTextActive: { color: "#fff" },
  calActions: { flexDirection: "row", justifyContent: "space-between", paddingTop: 4 },
  link: { color: colors.primary, fontWeight: "700", fontSize: 14 },
});
