import { money } from "../../core/format";
type Data = Record<string, unknown> & { id?: string };
const text = (value: unknown) => value == null ? "" : String(value);
export const STAFF_DOCUMENTS = ["Aadhaar Card", "PAN Card", "Passport", "Voter ID", "Offer Letter", "Appointment Letter", "Experience Letter", "Relieving Letter", "Cancelled Cheque", "Bank Passbook", "Photo", "Additional Document"];
export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];
export function uploadPayload(asset: { name: string; mimeType?: string; size?: number }, base64: string, outletId: string, kind: string) {
  const data = base64.includes(",") ? base64.slice(base64.indexOf(",") + 1) : base64;
  const decodedSize = Math.floor(data.length * 3 / 4) - (data.endsWith("==") ? 2 : data.endsWith("=") ? 1 : 0);
  if (!data || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) throw new Error("Choose a readable file.");
  if (decodedSize > 8 * 1024 * 1024 || (asset.size ?? 0) > 8 * 1024 * 1024) throw new Error("File must be 8 MB or smaller.");
  if (!outletId) throw new Error("Choose an outlet before uploading.");
  return { outletId, kind, name: asset.name, contentType: asset.mimeType || "application/octet-stream", data };
}
export function brandingImage(base64: string, mimeType: string) {
  if (!IMAGE_TYPES.includes(mimeType)) throw new Error("Choose a PNG, JPEG or WebP image.");
  const raw = base64.includes(",") ? base64.slice(base64.indexOf(",") + 1) : base64;
  const value = `data:${mimeType};base64,${raw}`;
  if (!raw || !/^[A-Za-z0-9+/]+={0,2}$/.test(raw)) throw new Error("Choose a readable image.");
  if (value.length > 700000) throw new Error("Image exceeds the backend limit. Choose an optimized image under about 500 KB (logo 400 × 400 px; banner 1440 × 140 px).");
  return value;
}
export function appendStaffDocument(profile: Data, label: string, uploaded: { key: string; id: string; url: string | null }, name: string): Data {
  const documents = (Array.isArray(profile.documents) ? profile.documents as Data[] : []).filter(doc => doc.label !== label)
    .map(doc => ({ label: doc.label, name: doc.name, key: doc.key }));
  documents.push({ label, name, key: uploaded.key });
  return { ...profile, documents, ...(label === "Photo" ? { photoKey: uploaded.key } : {}) };
}

export type ExportSheet = { title: string; filename: string; columns: string[]; rows: (string | number | null | undefined)[][] };
export const escapeMarkup = (value: unknown) => text(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
export function spreadsheetXml(sheet: ExportSheet) {
  const name = sheet.title.replace(/[\\/?*[\]:]/g, " ").trim().slice(0, 31) || "Export";
  const head = sheet.columns.map(column => `<Cell><Data ss:Type="String">${escapeMarkup(column)}</Data></Cell>`).join("");
  const rows = sheet.rows.map(row => `<Row>${sheet.columns.map((_, i) => {
    const value = row[i];
    return typeof value === "number" && Number.isFinite(value) ? `<Cell><Data ss:Type="Number">${value}</Data></Cell>` : `<Cell><Data ss:Type="String">${escapeMarkup(value)}</Data></Cell>`;
  }).join("")}</Row>`).join("");
  return `<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="${escapeMarkup(name)}"><Table><Row>${head}</Row>${rows}</Table></Worksheet></Workbook>`;
}
const css = `body{font-family:Helvetica,Arial,sans-serif;color:#1a1c29;font-size:10px;margin:26px}h1{font-size:21px;color:#E63425}h2{font-size:14px;background:#f3f4f6;padding:8px}table{width:100%;border-collapse:collapse;table-layout:fixed}th,td{border-bottom:1px solid #ddd;padding:7px;word-wrap:break-word;text-align:left}th{background:#1a1c29;color:white}thead{display:table-header-group}tr{page-break-inside:avoid}tbody tr:nth-child(even){background:#f7f8fa}.brand{font-weight:bold;font-size:15px;color:#E63425}.net{font-size:15px;font-weight:bold}.foot{margin-top:22px;color:#666;font-size:9px}`;
export function reportHtml(sheet: ExportSheet, outlet: string) {
  return `<!doctype html><html><head><meta charset="utf-8"/><style>@page{size:A4 landscape;margin:12mm}${css}</style></head><body><div class="brand">PETROZ</div><h1>${escapeMarkup(sheet.title)}</h1><p>${escapeMarkup(outlet)}</p><table><thead><tr>${sheet.columns.map(col => `<th>${escapeMarkup(col)}</th>`).join("")}</tr></thead><tbody>${sheet.rows.map(row => `<tr>${sheet.columns.map((_, i) => `<td>${escapeMarkup(row[i])}</td>`).join("")}</tr>`).join("")}</tbody></table><p class="foot">${sheet.rows.length} records · Exported from Petroz</p></body></html>`;
}
export const ATTENDANCE_COLUMNS = ["Employee", "Code", "Designation", "Shift", "Check in", "Check out", "Work hours", "Status", "Location"];
export function attendanceSheet(punches: Data[], people: Data[], shifts: Data[], outlet: string, period: string): ExportSheet {
  const rows = punches.map(punch => {
    const person = people.find(p => p.id === punch.partyId);
    const checkIn = new Date(text(punch.checkIn));
    const checkOut = punch.checkOut ? new Date(text(punch.checkOut)) : null;
    const shift = shifts.find(s => {
      const entry = s.entry && typeof s.entry === "object" ? s.entry as Data : {};
      const duties = Array.isArray(entry.duties) ? entry.duties as Data[] : [];
      const cashierIds = Array.isArray(entry.cashierIds) ? entry.cashierIds : [];
      return (duties.some(d => d.userId === punch.partyId) || cashierIds.includes(punch.partyId))
        && checkIn.getTime() >= Date.parse(text(s.startsAt)) && checkIn.getTime() <= Date.parse(text(s.endsAt));
    });
    const hours = checkOut ? Math.max(0, (checkOut.getTime() - checkIn.getTime()) / 3600000).toFixed(2) : "—";
    const late = shift && checkIn.getTime() - Date.parse(text(shift.startsAt)) > 15 * 60000;
    const location = [outlet, punch.geofenceOk ? "Inside fence" : "Outside fence", punch.manualBy ? "Manual" : text(punch.device)].filter(Boolean).join(" · ");
    return [text(person?.name || punch.partyName), text(person?.employeeCode) || "—", text(person?.designation || person?.staffType || person?.role) || "—", text(shift?.label) || "—",
      checkIn.toLocaleString("en-IN"), checkOut?.toLocaleString("en-IN") ?? "—", hours, late ? "Late" : "Present", location];
  });
  return { title: `Attendance · ${period}`, filename: "attendance", columns: ATTENDANCE_COLUMNS, rows };
}
export function payslipHtml(row: Data, person: Data, outlet: string) {
  const lines = Array.isArray(row.lines) ? row.lines as Data[] : [];
  const line = (key: string) => lines.find(l => l.description === key);
  const section = (title: string, fields: [string, unknown][]) => `<h2>${escapeMarkup(title)}</h2><table>${fields.map(([label, value]) => `<tr${label === "Net pay" ? ' class="net"' : ""}><td>${escapeMarkup(label)}</td><td>${escapeMarkup(value)}</td></tr>`).join("")}</table>`;
  return `<!doctype html><html><head><meta charset="utf-8"/><style>@page{size:A4;margin:16mm}${css}</style></head><body><div class="brand">PETROZ</div><h1>Payslip · ${escapeMarkup(person.name || row.partyName || "Staff")}</h1><p>${escapeMarkup(outlet)}</p>${section("Employee", [
    ["Name", person.name || row.partyName || "Staff"], ["Employee ID", person.employeeCode || "—"], ["Designation", person.designation || "—"],
    ["Month", row.note || "—"], ["Paid days", line("basic")?.qty ?? 0], ["Status", row.status], ["Payslip number", row.docNo || "—"],
  ])}${section("Pay", [
    ["Basic", money(Number(line("basic")?.amount ?? 0))], ["Allowances", money(Number(line("allowances")?.amount ?? 0))],
    ["Overtime", money(Number(line("ot")?.amount ?? 0))], ["Deductions", money(Number(line("deductions")?.amount ?? 0))],
    ["Advance recovered", money(Number(line("advance")?.amount ?? 0))], ["Net pay", money(Number(row.net ?? row.amount))],
  ])}<p class="foot">Generated from the saved payroll record. This document does not initiate a payment.</p></body></html>`;
}
