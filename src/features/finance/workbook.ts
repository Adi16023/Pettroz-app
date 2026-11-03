export type Cell = string | number | boolean | null;
export interface Report { title: string; subtitle?: string; columns: string[]; rows: Cell[][] }
export function escapeMarkup(value: unknown) {
  return String(value ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}
function utf8(value: string) {
  const bytes: number[] = [];
  for (const character of value) {
    const code = character.codePointAt(0)!;
    if (code < 0x80) bytes.push(code);
    else if (code < 0x800) bytes.push(0xc0 | (code >> 6), 0x80 | (code & 63));
    else if (code < 0x10000) bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63));
    else bytes.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 63), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63));
  }
  return new Uint8Array(bytes);
}
function crc32(bytes: Uint8Array) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function concat(parts: Uint8Array[]) {
  const result = new Uint8Array(parts.reduce((n, part) => n + part.length, 0));
  let offset = 0;
  for (const part of parts) { result.set(part, offset); offset += part.length; }
  return result;
}
function header(size: number) {
  const bytes = new Uint8Array(size);
  const data = new DataView(bytes.buffer);
  return { bytes, short: (offset: number, value: number) => data.setUint16(offset, value, true), long: (offset: number, value: number) => data.setUint32(offset, value, true) };
}
// XLSX is an Open Packaging Convention ZIP. Stored entries avoid native compression dependencies.
function zip(entries: [string, string][]) {
  const local: Uint8Array[] = [], central: Uint8Array[] = [];
  let offset = 0;
  for (const [path, content] of entries) {
    const name = utf8(path), bytes = utf8(content), crc = crc32(bytes);
    const file = header(30);
    file.long(0, 0x04034b50); file.short(4, 20); file.short(6, 0x800); file.short(12, 33);
    file.long(14, crc); file.long(18, bytes.length); file.long(22, bytes.length); file.short(26, name.length);
    local.push(file.bytes, name, bytes);
    const directory = header(46);
    directory.long(0, 0x02014b50); directory.short(4, 20); directory.short(6, 20); directory.short(8, 0x800); directory.short(14, 33);
    directory.long(16, crc); directory.long(20, bytes.length); directory.long(24, bytes.length); directory.short(28, name.length);
    directory.long(42, offset);
    central.push(directory.bytes, name);
    offset += file.bytes.length + name.length + bytes.length;
  }
  const directoryBytes = concat(central), end = header(22);
  end.long(0, 0x06054b50); end.short(8, entries.length); end.short(10, entries.length);
  end.long(12, directoryBytes.length); end.long(16, offset);
  return concat([...local, directoryBytes, end.bytes]);
}
function columnName(index: number) {
  let name = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + (n - 1) % 26) + name;
  return name;
}
function cellXml(value: Cell, column: number, row: number, bold = false) {
  const reference = `${columnName(column)}${row}`;
  if (typeof value === "number" && Number.isFinite(value)) return `<c r="${reference}" s="2"><v>${value}</v></c>`;
  if (typeof value === "boolean") return `<c r="${reference}" t="b"><v>${value ? 1 : 0}</v></c>`;
  return `<c r="${reference}" t="inlineStr"${bold ? ' s="1"' : ""}><is><t xml:space="preserve">${escapeMarkup(String(value ?? "").slice(0, 32767))}</t></is></c>`;
}
export function workbookBytes(report: Report): Uint8Array {
  if (!report.columns.length || report.columns.length > 16384) throw new Error("Invalid report columns.");
  if (report.rows.length > 100000) throw new Error("Choose a smaller date range (maximum 100,000 rows).");
  const last = columnName(report.columns.length - 1);
  const rows = [
    `<row r="1">${cellXml(report.title, 0, 1, true)}</row>`,
    `<row r="2">${cellXml(report.subtitle || "", 0, 2)}</row>`,
    `<row r="4">${report.columns.map((value, i) => cellXml(value, i, 4, true)).join("")}</row>`,
    ...report.rows.map((row, i) => `<row r="${i + 5}">${report.columns.map((_, column) => cellXml(row[column] ?? "", column, i + 5)).join("")}</row>`),
  ].join("");
  const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  return zip([
    ["[Content_Types].xml", `${xml}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
    ["_rels/.rels", `${xml}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `${xml}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Report" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels", `${xml}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ["xl/styles.xml", `${xml}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
    ["xl/worksheets/sheet1.xml", `${xml}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="A1:${last}${report.rows.length + 4}"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="4" topLeftCell="A5" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${report.columns.map((column, i) => `<col min="${i + 1}" max="${i + 1}" width="${Math.min(50, Math.max(18, column.length + 2))}" customWidth="1"/>`).join("")}</cols><sheetData>${rows}</sheetData><autoFilter ref="A4:${last}${Math.max(4, report.rows.length + 4)}"/><pageSetup orientation="landscape" paperSize="9" fitToWidth="1" fitToHeight="0"/></worksheet>`],
  ]);
}
export function reportHtml(report: Report) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"/><style>@page{size:A4 landscape;margin:20px}body{font-family:Arial,sans-serif;font-size:10px;color:#152a24}h1{font-size:20px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccd5d0;padding:5px;text-align:left;overflow-wrap:anywhere}thead{display:table-header-group}tr{page-break-inside:avoid}th{background:#e8f1ec}</style></head><body><h1>${escapeMarkup(report.title)}</h1><p>${escapeMarkup(report.subtitle)}</p><table><thead><tr>${report.columns.map(column => `<th>${escapeMarkup(column)}</th>`).join("")}</tr></thead><tbody>${report.rows.map(row => `<tr>${report.columns.map((_, i) => `<td>${escapeMarkup(row[i])}</td>`).join("")}</tr>`).join("")}</tbody></table><p>${report.rows.length} rows</p></body></html>`;
}
