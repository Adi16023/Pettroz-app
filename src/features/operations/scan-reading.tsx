import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { SheetModal, Button, ErrorNotice } from "../../ui";
import { Text } from "../../ui/typography";
import { colors, fonts } from "../../ui/theme";
import { messageOf } from "../../core/api";
import { scanBillText, type ScanSource } from "./ocr";
import { readingCandidates, type ReadingCandidate } from "./ocr-reading";

/** Optional helper in a shift entry: scan a bill/pump slip and pick the closing reading from what was read. */
export function ScanReadingSheet({ visible, label, opening, onClose, onPick }: {
  visible: boolean; label: string; opening: number; onClose: () => void; onPick: (value: number) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<ReadingCandidate[] | null>(null);
  const [rawText, setRawText] = useState<string | null>(null);
  const close = () => { setCandidates(null); setRawText(null); setError(null); onClose(); };
  const scan = async (source: ScanSource) => {
    setBusy(true); setError(null);
    try {
      const text = await scanBillText(source);
      if (text !== null) { setRawText(text); setCandidates(readingCandidates(text, opening)); }
    } catch (e) { setError(messageOf(e)); }
    finally { setBusy(false); }
  };
  return <SheetModal visible={visible} onClose={close} dismissDisabled={busy}>
    <View style={s.body}>
      <Text style={s.title}>Scan reading · {label}</Text>
      <Text style={s.hint}>Photograph the bill or pump slip. Tap the number that is the closing reading. Check it before saving.</Text>
      <ErrorNotice message={error} />
      {candidates ? (candidates.length
        ? <View style={s.chips}>{candidates.map(c => <Pressable key={c.text} accessibilityRole="button" accessibilityLabel={`Use ${c.text}`}
            style={[s.chip, !c.valid ? s.chipLow : null]} onPress={() => { onPick(c.value); close(); }}>
            <Text style={[s.chipText, !c.valid ? s.chipTextLow : null]}>{c.text}</Text>
            {!c.valid ? <Text style={s.chipNote}>below opening</Text> : null}
          </Pressable>)}</View>
        : <Text style={s.hint}>No readings found. Try again with a clearer photo.</Text>) : null}
      {rawText !== null ? <View style={s.debug}><Text style={s.debugTitle}>What was read (debug)</Text>
        <Text selectable style={s.debugText}>{rawText.trim() || "(nothing recognised)"}</Text></View> : null}
      <Button title={candidates ? "Scan again with camera" : "Take photo"} busy={busy} onPress={() => { void scan("camera"); }} />
      <Button title="Choose from gallery" variant="secondary" disabled={busy} onPress={() => { void scan("library"); }} />
    </View>
  </SheetModal>;
}
const s = StyleSheet.create({
  body: { gap: 12, padding: 20, paddingBottom: 32, backgroundColor: colors.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20 },
  title: { fontFamily: fonts.semibold, fontSize: 18, color: colors.ink },
  hint: { color: colors.muted, fontSize: 14 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { borderRadius: 10, borderWidth: 1, borderColor: colors.primary, backgroundColor: colors.primaryLight, paddingHorizontal: 12, paddingVertical: 8 },
  chipLow: { borderColor: colors.border, backgroundColor: colors.subtle },
  chipText: { fontFamily: fonts.semibold, fontSize: 16, color: colors.primary },
  chipTextLow: { color: colors.muted },
  debug: { borderRadius: 10, backgroundColor: colors.subtle, padding: 10, gap: 4 },
  debugTitle: { fontFamily: fonts.semibold, fontSize: 12, color: colors.muted },
  debugText: { fontSize: 12, color: colors.ink },
  chipNote: { fontSize: 11, color: colors.muted },
});
