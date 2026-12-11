import React, { createContext, useCallback, useContext, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Icon } from "./icon";
import { Text, TextInput } from "./typography";
import { colors } from "./theme";
import { SheetModal } from "./sheet-modal";
import { DateField } from "./date-field";
import { dateLabel } from "../core/format";

export type FilterOption = { label: string; value: string };

export type FilterGroup = {
  id: string;
  label: string;
  value: string;
  defaultValue: string;
  alwaysBadge: boolean;
  options: FilterOption[];
  optionsKey: string;
  order: number;
  kind?: "options" | "date";
};

type ToolbarApi = {
  filters: FilterGroup[];
  searches: string[];
  open: boolean;
  setOpen: (open: boolean) => void;
  upsertFilter: (filter: Omit<FilterGroup, "order">) => void;
  removeFilter: (id: string) => void;
  bindFilter: (id: string, onChange: (value: string) => void) => void;
  changeFilter: (id: string, value: string) => void;
  registerSearch: (id: string) => void;
  unregisterSearch: (id: string) => void;
};

const QueryToolbarContext = createContext<ToolbarApi | null>(null);

export function QueryToolbarProvider({ children }: { children: React.ReactNode }) {
  const [filters, setFilters] = useState<FilterGroup[]>([]);
  const [searches, setSearches] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const handlers = useRef(new Map<string, (value: string) => void>());
  const orders = useRef(new Map<string, number>());
  const nextOrder = useRef(0);

  const upsertFilter = useCallback((next: Omit<FilterGroup, "order">) => {
    if (!orders.current.has(next.id)) orders.current.set(next.id, nextOrder.current++);
    const order = orders.current.get(next.id) ?? 0;
    setFilters(current => {
      const index = current.findIndex(item => item.id === next.id);
      const item = { ...next, order };
      if (index < 0) return [...current, item].sort((a, b) => a.order - b.order);
      const prev = current[index];
      if (prev.value === item.value && prev.label === item.label && prev.optionsKey === item.optionsKey && prev.alwaysBadge === item.alwaysBadge && prev.defaultValue === item.defaultValue && prev.kind === item.kind) {
        return current;
      }
      const copy = current.slice();
      copy[index] = item;
      return copy;
    });
  }, []);
  const removeFilter = useCallback((id: string) => {
    handlers.current.delete(id);
    orders.current.delete(id);
    setFilters(current => current.filter(item => item.id !== id));
  }, []);
  const bindFilter = useCallback((id: string, onChange: (value: string) => void) => { handlers.current.set(id, onChange); }, []);
  const changeFilter = useCallback((id: string, value: string) => { handlers.current.get(id)?.(value); }, []);
  const registerSearch = useCallback((id: string) => setSearches(current => current.includes(id) ? current : [...current, id]), []);
  const unregisterSearch = useCallback((id: string) => setSearches(current => current.filter(item => item !== id)), []);

  const api = useMemo<ToolbarApi>(() => ({
    filters,
    searches,
    open,
    setOpen,
    upsertFilter,
    removeFilter,
    bindFilter,
    changeFilter,
    registerSearch,
    unregisterSearch,
  }), [filters, searches, open, upsertFilter, removeFilter, bindFilter, changeFilter, registerSearch, unregisterSearch]);

  return <QueryToolbarContext.Provider value={api}>{children}</QueryToolbarContext.Provider>;
}

export function useQueryToolbar() {
  return useContext(QueryToolbarContext);
}

export function inferFilterLabel(label: string | undefined, options: FilterOption[]) {
  if (label) return label;
  const first = options[0]?.label ?? "";
  const stripped = first.replace(/^(all|any)\s+/i, "").trim();
  if (stripped && stripped.toLowerCase() !== first.toLowerCase()) {
    return stripped.charAt(0).toUpperCase() + stripped.slice(1);
  }
  if (options.some(option => option.value === "lube" || option.value === "fmcg")) return "Category";
  return "View";
}

export function isFilterDefaultCatchAll(options: FilterOption[]) {
  const first = options[0];
  if (!first) return false;
  return first.value === "all" || first.value === "" || /^(all|any)\b/i.test(first.label);
}

export function useRegisterFilter(input: {
  label?: string;
  value: string;
  options: FilterOption[];
  onChange: (value: string) => void;
  defaultValue?: string;
  alwaysBadge?: boolean;
  kind?: "options" | "date";
}) {
  const toolbar = useQueryToolbar();
  const id = useId();
  const optionsKey = input.options.map(option => `${option.value}\0${option.label}`).join("|");
  const label = inferFilterLabel(input.label, input.options);
  const defaultValue = input.defaultValue ?? input.options[0]?.value ?? input.value;
  const alwaysBadge = input.alwaysBadge ?? !isFilterDefaultCatchAll(input.options);
  const bindFilter = toolbar?.bindFilter;
  const removeFilter = toolbar?.removeFilter;
  const upsertFilter = toolbar?.upsertFilter;
  const onChange = input.onChange;
  const options = input.options;
  const value = input.value;

  useLayoutEffect(() => {
    if (!removeFilter) return;
    return () => removeFilter(id);
  }, [id, removeFilter]);

  useLayoutEffect(() => {
    if (!bindFilter || !upsertFilter) return;
    bindFilter(id, onChange);
    upsertFilter({
      id,
      label,
      value,
      defaultValue,
      alwaysBadge,
      options,
      optionsKey,
      kind: input.kind ?? "options",
    });
  }, [bindFilter, upsertFilter, id, label, value, defaultValue, alwaysBadge, options, optionsKey, onChange, input.kind]);

  return { toolbar, id };
}

function selectedLabel(group: { value: string; options: FilterOption[]; kind?: "options" | "date" }) {
  if (group.kind === "date") return group.value ? dateLabel(`${group.value}T12:00:00`) : "Any date";
  return group.options.find(option => option.value === group.value)?.label ?? group.value;
}

function visibleBadges(groups: { id: string; label: string; value: string; defaultValue: string; alwaysBadge: boolean; options: FilterOption[] }[]) {
  return groups.filter(group => group.value !== group.defaultValue);
}

export function FilterButton({ count, onPress }: { count: number; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={count ? `Filters, ${count} applied` : "Filters"}
    onPress={onPress} style={q.filterButton}>
    <View style={q.filterGlyph}>
      <Icon name="filter" size={20} color={colors.ink} />
      {count > 0 ? <View style={q.count}><Text style={q.countText}>{count}</Text></View> : null}
    </View>
  </Pressable>;
}

export function AppliedFilterBadges({ groups, onRemove, onOpen, onClear }: {
  groups: { id: string; label: string; value: string; defaultValue: string; alwaysBadge: boolean; options: FilterOption[]; kind?: "options" | "date" }[];

  onRemove: (id: string, defaultValue: string) => void;
  onOpen: () => void;
  onClear: () => void;
}) {
  const badges = visibleBadges(groups);
  if (!badges.length) return null;
  const applied = groups.filter(group => group.value !== group.defaultValue).length;
  return <View style={q.badges}>
    {badges.map(group => {
      const text = `${group.label}: ${selectedLabel(group)}`;
      const removable = group.value !== group.defaultValue;
      return <View key={group.id} style={q.badge}>
        <Pressable accessibilityRole="button" accessibilityLabel={text} onPress={onOpen} style={q.badgeBody}>
          <Text style={q.badgeText} numberOfLines={1}>{text}</Text>
        </Pressable>
        {removable ? <Pressable accessibilityRole="button" accessibilityLabel={`Remove filter ${text}`} hitSlop={6}
          onPress={() => onRemove(group.id, group.defaultValue)} style={q.badgeClear}>
          <Icon name="close" size={14} color={colors.primary} />
        </Pressable> : null}
      </View>;
    })}
    {applied > 1 ? <Pressable accessibilityRole="button" accessibilityLabel="Clear filters" onPress={onClear} style={q.clearAll}>
      <Text style={q.clearAllText}>Clear all</Text>
    </Pressable> : null}
  </View>;
}

export function FilterDrawer({ visible, groups, onChange, onClose, onClear }: {
  visible: boolean;
  groups: { id: string; label: string; value: string; options: FilterOption[]; kind?: "options" | "date" }[];
  onChange: (id: string, value: string) => void;
  onClose: () => void;
  onClear: () => void;
}) {
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const many = groups.reduce((sum, group) => sum + group.options.length, 0) > 8;
  return <SheetModal visible={visible} onClose={onClose} closeLabel="Close filters">
      <View style={q.sheet}>
        <View style={q.head}>
          <Text style={q.title}>Filters</Text>
          <View style={q.headActions}>
            <Pressable accessibilityRole="button" accessibilityLabel="Clear filters" onPress={onClear} hitSlop={8}>
              <Text style={q.clearAllText}>Clear all</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Close filters" onPress={onClose} hitSlop={8}>
              <Icon name="close" size={20} color={colors.muted} />
            </Pressable>
          </View>
        </View>
        {many ? <View style={q.optionSearch}>
          <Icon name="search" size={16} color={colors.muted} />
          <TextInput accessibilityLabel="Search filter options" placeholder="Search options" placeholderTextColor={colors.muted}
            value={query} onChangeText={setQuery} autoCapitalize="none" autoCorrect={false} style={q.optionSearchInput} />
        </View> : null}
        <ScrollView keyboardShouldPersistTaps="handled" style={q.list}>
          {groups.map(group => {
            if (group.kind === "date") {
              if (needle && !group.label.toLowerCase().includes(needle)) return null;
              return <View key={group.id} style={q.group}>
                <DateField label={group.label} value={group.value} allowEmpty inline onChange={next => onChange(group.id, next)} />
              </View>;
            }
            const options = needle ? group.options.filter(option => option.label.toLowerCase().includes(needle) || group.label.toLowerCase().includes(needle)) : group.options;
            if (!options.length) return null;
            return <View key={group.id} style={q.group}>
              <Text style={q.groupLabel}>{group.label}</Text>
              {options.map(option => {
                const active = option.value === group.value;
                return <Pressable key={option.value} accessibilityRole="button" accessibilityState={{ selected: active }}
                  onPress={() => onChange(group.id, option.value)} style={q.option}>
                  <View style={[q.radio, active && q.radioActive]}>{active ? <View style={q.radioDot} /> : null}</View>
                  <Text style={[q.optionText, active && q.optionTextActive]}>{option.label}</Text>
                </Pressable>;
              })}
            </View>;
          })}
        </ScrollView>
        <Pressable accessibilityRole="button" accessibilityLabel="Show results" onPress={onClose} style={q.apply}>
          <Text style={q.applyText}>Show results</Text>
        </Pressable>
      </View>
  </SheetModal>;
}

export function QueryFilterChrome({ standalone }: { standalone?: boolean }) {
  const toolbar = useQueryToolbar();
  if (!toolbar || !toolbar.filters.length) return null;
  const count = toolbar.filters.filter(group => group.value !== group.defaultValue).length;
  const clear = () => toolbar.filters.forEach(group => {
    if (group.value !== group.defaultValue) toolbar.changeFilter(group.id, group.defaultValue);
  });
  return <>
    {standalone ? <View style={q.standaloneRow}>
      <FilterButton count={count} onPress={() => toolbar.setOpen(true)} />
    </View> : null}
    <AppliedFilterBadges groups={toolbar.filters} onOpen={() => toolbar.setOpen(true)}
      onRemove={(id, defaultValue) => toolbar.changeFilter(id, defaultValue)} onClear={clear} />
    <FilterDrawer visible={toolbar.open} groups={toolbar.filters} onChange={toolbar.changeFilter}
      onClose={() => toolbar.setOpen(false)} onClear={clear} />
  </>;
}

export function StandaloneFilter({ label, value, options, onChange, defaultValue, alwaysBadge }: {
  label?: string;
  value: string;
  options: FilterOption[];
  onChange: (value: string) => void;
  defaultValue?: string;
  alwaysBadge?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const resolvedLabel = inferFilterLabel(label, options);
  const resolvedDefault = defaultValue ?? options[0]?.value ?? value;
  const resolvedAlways = alwaysBadge ?? !isFilterDefaultCatchAll(options);
  const group = { id: "local", label: resolvedLabel, value, defaultValue: resolvedDefault, alwaysBadge: resolvedAlways, options };
  const count = value !== resolvedDefault ? 1 : 0;
  const clear = () => { if (value !== resolvedDefault) onChange(resolvedDefault); };
  return <View style={q.standalone}>
    <View style={q.standaloneRow}>
      <FilterButton count={count} onPress={() => setOpen(true)} />
    </View>
    <AppliedFilterBadges groups={[group]} onOpen={() => setOpen(true)} onRemove={() => onChange(resolvedDefault)} onClear={clear} />
    <FilterDrawer visible={open} groups={[group]} onChange={(_id, next) => onChange(next)} onClose={() => setOpen(false)} onClear={clear} />
  </View>;
}

const q = StyleSheet.create({
  filterButton: {
    width: 44, height: 48, borderRadius: 12, backgroundColor: colors.surface,
    alignItems: "center", justifyContent: "center", overflow: "visible",
  },
  filterGlyph: {
    width: 20, height: 20, alignItems: "center", justifyContent: "center", overflow: "visible",
  },
  count: {
    position: "absolute", top: -7, right: -8, minWidth: 16, height: 16, borderRadius: 8,
    backgroundColor: colors.primary, alignItems: "center", justifyContent: "center", paddingHorizontal: 4,
  },
  countText: { color: "#fff", fontSize: 10, fontWeight: "700" },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" },
  badge: {
    flexDirection: "row", alignItems: "center", maxWidth: "100%", borderRadius: 999,
    backgroundColor: colors.primaryLight, borderWidth: 1, borderColor: colors.primary, paddingLeft: 10, paddingRight: 4, minHeight: 32,
  },
  badgeBody: { flexShrink: 1, paddingVertical: 6, paddingRight: 4 },
  badgeText: { color: colors.primary, fontSize: 12, fontWeight: "700" },
  badgeClear: { width: 24, height: 24, alignItems: "center", justifyContent: "center" },
  clearAll: { minHeight: 32, justifyContent: "center", paddingHorizontal: 4 },
  clearAllText: { color: colors.primary, fontSize: 13, fontWeight: "700" },
  standalone: { gap: 8 },
  standaloneRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  standaloneLabel: { fontSize: 14, fontWeight: "600", color: colors.ink },
  modal: { flex: 1, justifyContent: "flex-end", backgroundColor: "#1a1c2966" },
  scrim: { flex: 1 },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: 18, paddingBottom: 28, gap: 12, maxHeight: "82%" },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  headActions: { flexDirection: "row", alignItems: "center", gap: 14 },
  title: { fontSize: 18, fontWeight: "700", color: colors.ink },
  optionSearch: { minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: colors.border, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12 },
  optionSearchInput: { flex: 1, minHeight: 40, fontSize: 15, color: colors.ink },
  list: { maxHeight: 420 },
  group: { gap: 2, marginBottom: 12 },
  groupLabel: { fontSize: 12, fontWeight: "700", color: colors.muted, textTransform: "uppercase", letterSpacing: 0.4, marginBottom: 4 },
  option: { minHeight: 46, flexDirection: "row", alignItems: "center", gap: 10 },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  radioActive: { borderColor: colors.primary },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary },
  optionText: { flex: 1, fontSize: 15, color: colors.ink },
  optionTextActive: { color: colors.primary, fontWeight: "700" },
  apply: { minHeight: 48, borderRadius: 12, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  applyText: { color: "#fff", fontSize: 15, fontWeight: "700" },
});
