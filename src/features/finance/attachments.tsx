import React, { useState } from "react";
import { Linking } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import { api, messageOf } from "../../core/api";
import { Button, ErrorNotice, Label, Row, Section } from "../../ui";

export async function uploadFinanceFile(outletId: string, kind: string) {
  const result = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, multiple: false });
  if (result.canceled) return null;
  const asset = result.assets[0];
  const file = new File(asset.uri);
  if ((asset.size ?? file.size) > 8 * 1024 * 1024) throw new Error("Files must be 8 MB or smaller.");
  if (file.size === 0) throw new Error("Choose a non-empty file.");
  const uploaded = await api<{ id: string }>("/api/files", { method: "POST", body: {
    outletId, kind, name: asset.name, contentType: asset.mimeType || "application/octet-stream", data: await file.base64(),
  } });
  return { id: uploaded.id, name: asset.name };
}
export function AttachmentLink({ id }: { id?: string | null }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  if (!id) return null;
  async function open() {
    setBusy(true); setError(null);
    try {
      const file = await api<{ url: string }>(`/api/files/${encodeURIComponent(id!)}`);
      if (!file.url.startsWith("https://")) throw new Error("The file server returned an invalid download link.");
      await Linking.openURL(file.url);
    } catch (failure) { setError(messageOf(failure)); }
    finally { setBusy(false); }
  }
  return <Section><ErrorNotice message={error} /><Button title="Open attachment" variant="secondary" busy={busy} onPress={() => { void open(); }} /></Section>;
}
export function AttachmentPicker({ id, name, disabled, busy, onPick, onClear }: {
  id?: string; name?: string; disabled: boolean; busy: boolean; onPick: () => void; onClear: () => void;
}) {
  return <Section title="Attachment"><Label muted>{id ? name || "An attachment is saved with this record." : "Optional invoice / receipt (up to 8 MB)."}</Label>
    <Row><Button title={id ? "Replace attachment" : "Choose attachment"} variant="secondary" disabled={disabled} busy={busy} onPress={onPick} />
      {id ? <Button title="Remove" variant="secondary" disabled={disabled || busy} onPress={onClear} /> : null}</Row>
  </Section>;
}
