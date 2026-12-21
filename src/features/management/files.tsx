import React, { useEffect, useState } from "react";
import { Image, Platform } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import { File, Paths } from "expo-file-system";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import * as Linking from "expo-linking";
import { useNavigation, usePreventRemove } from "expo-router/react-navigation";
import { api, messageOf, scoped } from "../../core/api";
import { useResource, useWrite } from "../../core/query";
import { useSession } from "../../core/session";
import { Button, Detail, ErrorNotice, Label, Loading, Picker, RecordCard, Row, Screen, Section } from "../../ui";
import { confirmAction, object, options, records, text, type RecordData } from "./shared";
import { appendStaffDocument, brandingImage, IMAGE_TYPES, payslipHtml, reportHtml, spreadsheetXml, STAFF_DOCUMENTS, uploadPayload, type ExportSheet } from "./file-model";

async function pickFile(imageOnly: boolean) {
  const picked = await DocumentPicker.getDocumentAsync({
    type: imageOnly ? IMAGE_TYPES : ["image/png", "image/jpeg", "application/pdf"],
    copyToCacheDirectory: true, multiple: false, base64: true,
  });
  return picked.canceled ? null : picked.assets[0];
}
async function fileBase64(asset: DocumentPicker.DocumentPickerAsset) {
  if (Platform.OS === "web") {
    if (asset.base64) return asset.base64;
    if (asset.uri.startsWith("data:")) return asset.uri;
    throw new Error("The selected file could not be read. Use the native app to upload it.");
  }
  const file = new File(asset.uri);
  if (file.size > 8 * 1024 * 1024) throw new Error("File must be 8 MB or smaller.");
  return file.base64();
}
function releasePickedFile(asset: DocumentPicker.DocumentPickerAsset | null) {
  if (asset && Platform.OS !== "web") {
    try { new File(asset.uri).delete(); } catch { /* The picker may have already removed its copy. */ }
  }
}
async function openFile(url: unknown) {
  if (typeof url !== "string" || !/^https?:\/\//i.test(url)) throw new Error("No download link is available. Refresh this record.");
  await Linking.openURL(url);
}

export function StaffAttachments({ person }: { person: RecordData }) {
  const { user, outletId } = useSession();
  const write = useWrite();
  const [label, setLabel] = useState("Photo");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  usePreventRemove(busy, () => { /* Keep the employee open until its upload or attachment write finishes. */ });
  const profile = object(person.profile);
  const documents = records(profile.documents);
  const canWrite = ["owner", "super_admin", "admin", "hr"].includes(user?.role ?? "");
  const photoUrl = text(profile.photoUrl || person.photoUrl);
  async function upload() {
    let asset: DocumentPicker.DocumentPickerAsset | null = null;
    setBusy(true); setError(null); setNotice(null);
    let uploaded: { id: string; key: string; url: string | null } | null = null;
    try {
      asset = await pickFile(label === "Photo");
      if (!asset) return;
      const data = await fileBase64(asset);
      const saved = await write.save<{ id: string; key: string; url: string | null }>("/api/files", uploadPayload(asset, data, outletId, "staff"));
      uploaded = saved;
      // Fetch fresh document metadata to preserve attachments added from another session.
      const people = await api<RecordData[]>(scoped("/api/parties", outletId));
      const latest = people.find(p => p.id === person.id);
      if (!latest) throw new Error("The employee is no longer available.");
      const next = appendStaffDocument(object(latest.profile), label, saved, asset.name);
      await write.save(`/api/parties/${person.id}`, { profile: { documents: next.documents, ...(label === "Photo" ? { photoKey: saved.key } : {}) } }, "PATCH");
      setNotice(`${label} saved.`);
    } catch (e) {
      setError(`${messageOf(e)}${uploaded ? " The file uploaded, but attaching it failed. Refresh and retry; the backend has no orphan-file delete endpoint." : ""}`);
    } finally { releasePickedFile(asset); setBusy(false); }
  }

  async function removeDocument(doc: RecordData) {
    setBusy(true); setError(null); setNotice(null);
    try {
      const people = await api<RecordData[]>(scoped("/api/parties", outletId));
      const latest = people.find(p => p.id === person.id);
      if (!latest) throw new Error("The employee is no longer available.");
      const current = object(latest.profile);
      const remaining = records(current.documents).filter(item => item.key !== doc.key).map(item => ({ label: item.label, name: item.name, key: item.key }));
      await write.save(`/api/parties/${person.id}`, { profile: { documents: remaining, ...(current.photoKey === doc.key ? { photoKey: "" } : {}) } }, "PATCH");
      setNotice("Attachment removed from the profile. The stored file is not deleted.");
    } catch (e) { setError(messageOf(e)); }
    finally { setBusy(false); }
  }
  return <Section title="Photo & documents">
    <ErrorNotice message={error || write.error} />
    {notice ? <Label>{notice}</Label> : null}
    {photoUrl ? <Image source={{ uri: photoUrl }} accessibilityLabel={`${text(person.name)} photo`} style={{ width: 120, height: 120, borderRadius: 12 }} resizeMode="cover" /> : <Label muted>No photo uploaded.</Label>}
    {canWrite && profile.photoKey ? <Button title="Remove photo" variant="secondary" disabled={busy} onPress={() => confirmAction("Remove photo?", "This clears the employee's profile photo.", () => { void removeDocument({ key: profile.photoKey }); })} /> : null}
    {documents.map((doc, i) => <RecordCard key={text(doc.key) || i} title={text(doc.label)} subtitle={text(doc.name)}>
      <Row><Button title="Open" variant="secondary" disabled={busy || !doc.url} onPress={() => { void openFile(doc.url).catch(e => setError(messageOf(e))); }} />
        {canWrite ? <Button title="Remove" variant="danger" disabled={busy} onPress={() => confirmAction("Remove attachment?", "This detaches the document from the employee profile, not from file storage.", () => { void removeDocument(doc); })} /> : null}
      </Row>
    </RecordCard>)}
    {canWrite ? <>
      <Picker label="Document to upload / replace" value={label} options={options(STAFF_DOCUMENTS)} onChange={setLabel} disabled={busy} />
      <Label muted>PNG/JPEG or PDF, up to 8 MB. Photos also accept WebP. Uploading the same document label replaces that profile attachment.</Label>
      <Button title="Choose file & upload" busy={busy} onPress={() => { void upload(); }} />
    </> : null}
  </Section>;
}

export function PolicyLogo({ configured }: { configured: boolean }) {
  const { outletId, user } = useSession();
  const write = useWrite();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  usePreventRemove(busy, () => { /* Keep the screen open until the upload and policy patch finish. */ });
  async function upload() {
    let asset: DocumentPicker.DocumentPickerAsset | null = null;
    setBusy(true); setError(null); setSaved(false);
    try {
      asset = await pickFile(true);
      if (!asset) return;
      const uploaded = await write.save<{ key: string }>("/api/files", uploadPayload(asset, await fileBase64(asset), outletId, "logo"));
      const latest = await api<RecordData>(scoped("/api/dealer", outletId));
      const general = object(object(object(latest.prefs).attendance).general);
      await write.save("/api/dealer", { outletId, attendance: { general: { ...general, logoKey: uploaded.key } } }, "PATCH");
      setSaved(true);
    } catch (e) { setError(messageOf(e)); }
    finally { releasePickedFile(asset); setBusy(false); }
  }
  if (!["owner", "manager", "super_admin"].includes(user?.role ?? "")) return null;
  return <Section title="Attendance company logo"><ErrorNotice message={error || write.error} />
    <Label>{saved ? "Attendance logo saved." : configured ? "An attendance company logo is configured." : "No attendance company logo has been uploaded."}</Label>
    <Label muted>Stores the same general.logoKey used by web attendance settings. Bill branding is configured separately under Settings → Branding.</Label>
    <Button title="Choose logo & upload" busy={busy} onPress={() => { void upload(); }} />
  </Section>;
}

export function BrandingSettings({ onFormOpenChange }: { onFormOpenChange?: (open: boolean) => void }) {
  const { user, outletId } = useSession();
  const query = useResource<RecordData>(scoped("/api/dealer?images=1", outletId));
  const write = useWrite();
  const [images, setImages] = useState<RecordData | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const pending = Boolean(images);
  const navigation = useNavigation();
  usePreventRemove(pending || busy, ({ data: action }) => {
    if (!busy) confirmAction("Discard image changes?", "Selected branding images have not been saved.", () => navigation.dispatch(action.action));
  });
  useEffect(() => { onFormOpenChange?.(pending); return () => onFormOpenChange?.(false); }, [pending, onFormOpenChange]);
  const data = images ?? query.data ?? {};
  const canWrite = user?.role === "owner";
  async function choose(key: string) {
    let asset: DocumentPicker.DocumentPickerAsset | null = null;
    setBusy(true); setError(null); setNotice(null);
    try {
      asset = await pickFile(true);
      if (!asset) return;
      const image = brandingImage(await fileBase64(asset), asset.mimeType || "");
      setImages(prev => ({ ...(prev ?? { companyImage: query.data?.companyImage ?? "", bannerImage: query.data?.bannerImage ?? "" }), [key]: image }));
    } catch (e) { setError(messageOf(e)); }
    finally { releasePickedFile(asset); setBusy(false); }
  }
  async function save() {
    setBusy(true); setError(null);
    try {
      await write.save("/api/dealer", { companyImage: data.companyImage || "", bannerImage: data.bannerImage || "" }, "PATCH");
      setImages(null); setNotice("Branding images saved.");
    } catch (e) { setError(messageOf(e)); }
    finally { setBusy(false); }
  }
  return <Screen title="Branding images" refreshing={query.isRefetching} onRefresh={() => { void query.refetch(); }}>
    <ErrorNotice message={error || write.error || (query.error ? messageOf(query.error) : null)} retry={() => { void query.refetch(); }} />
    {notice ? <Section><Label>{notice}</Label></Section> : null}
    {!canWrite ? <Section><Label muted>Only the dealer owner may save bill branding images.</Label></Section> : null}
    {query.isLoading ? <Loading /> : [["companyImage", "Company image", "400 × 400 px square logo"], ["bannerImage", "Banner image", "1440 × 140 px dashboard banner"]].map(([key, title, hint]) =>
      <Section key={key} title={title}>
        <Label muted>{hint}. Use an optimized PNG, JPEG or WebP under about 500 KB. Images are not automatically cropped.</Label>
        {data[key] ? <Image source={{ uri: text(data[key]) }} accessibilityLabel={title} style={{ width: "100%", height: key === "companyImage" ? 160 : 90 }} resizeMode="contain" /> : <Label muted>No image configured.</Label>}
        {canWrite && query.data ? <Row><Button title="Choose image" busy={busy} onPress={() => { void choose(key); }} />
          <Button title="Clear image" variant="secondary" disabled={busy || !data[key]} onPress={() => setImages(prev => ({ ...(prev ?? { companyImage: query.data?.companyImage ?? "", bannerImage: query.data?.bannerImage ?? "" }), [key]: "" }))} /></Row> : null}
      </Section>)}
    {canWrite && images ? <Row><Button title="Save images" busy={busy} onPress={() => { void save(); }} />
      <Button title="Cancel" variant="secondary" disabled={busy} onPress={() => confirmAction("Discard image changes?", "Selected images have not been saved.", () => setImages(null))} /></Row> : null}
  </Screen>;
}

async function sharePdf(html: string, landscape = false) {
  if (Platform.OS === "web") throw new Error("PDF file export requires the native Android or iOS app.");
  if (!await Sharing.isAvailableAsync()) throw new Error("File sharing is not available on this device.");
  const { uri } = await Print.printToFileAsync({ html, width: landscape ? 842 : 595, height: landscape ? 595 : 842 });
  try { await Sharing.shareAsync(uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf", dialogTitle: "Share Petroz PDF" }); }
  finally { try { new File(uri).delete(); } catch { /* The native share flow may have released the file. */ } }
}
async function shareSpreadsheet(sheet: ExportSheet) {
  if (Platform.OS === "web") throw new Error("Excel file export requires the native Android or iOS app.");
  if (!await Sharing.isAvailableAsync()) throw new Error("File sharing is not available on this device.");
  const safe = sheet.filename.replace(/[^a-zA-Z0-9_-]+/g, "-") || "attendance";
  const file = new File(Paths.document, `${safe}-${Date.now()}.xls`);
  try {
    await file.write(spreadsheetXml(sheet));
    await Sharing.shareAsync(file.uri, { mimeType: "application/vnd.ms-excel", UTI: "com.microsoft.excel.xls", dialogTitle: "Share attendance Excel" });
  } finally { if (file.exists) file.delete(); }
}

export function AttendanceExport({ sheet, outlet, disabled = false }: { sheet: ExportSheet; outlet: string; disabled?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function exportFile(kind: "pdf" | "xls") {
    setBusy(true); setError(null);
    try { if (kind === "pdf") await sharePdf(reportHtml(sheet, outlet), true); else await shareSpreadsheet(sheet); }
    catch (e) { setError(messageOf(e)); }
    finally { setBusy(false); }
  }
  return <Section title={`Export ${sheet.title}`}><ErrorNotice message={error} />
    <Row><Button title="Share Excel" busy={busy} disabled={disabled || !sheet.rows.length} variant="secondary" onPress={() => { void exportFile("xls"); }} />
      <Button title="Share PDF" busy={busy} disabled={disabled || !sheet.rows.length} onPress={() => { void exportFile("pdf"); }} /></Row>
    <Label muted>Exports the selected date range. Excel uses the same SpreadsheetML .xls format as the web attendance export; it is not CSV.</Label>
  </Section>;
}

export function PayslipExport({ row, person }: { row: RecordData; person: RecordData }) {
  const { outlets, outletId } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function exportFile() {
    setBusy(true); setError(null);
    try { await sharePdf(payslipHtml(row, person, outlets.find(o => o.id === outletId)?.name ?? "")); }
    catch (e) { setError(messageOf(e)); }
    finally { setBusy(false); }
  }
  return <Section title="Payslip PDF"><Detail data={{ Employee: person.name || row.partyName, Month: row.note }} /><ErrorNotice message={error} />
    <Button title="Share payslip PDF" busy={busy} onPress={() => { void exportFile(); }} />
  </Section>;
}
