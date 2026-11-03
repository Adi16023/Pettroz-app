import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { AUDIT_STOCK_ROWS, reconcileFuel, nozzleSales, type StockAudit } from "./audit-model";

type Cell = { value: string | number | null; formula?: string; date?: boolean };
const xml = (value: unknown) => String(value ?? "").replace(/[<>&"']/g, c => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" }[c]!));
const column = (n: number): string => n ? column(Math.floor((n - 1) / 26)) + String.fromCharCode(65 + (n - 1) % 26) : "";
const encode = (value: string) => new TextEncoder().encode(value);
function concat(parts: Uint8Array[]) {
  const result = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
  let at = 0;
  for (const part of parts) { result.set(part, at); at += part.length; }
  return result;
}
function crc32(bytes: Uint8Array) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function header(size: number) {
  const bytes = new Uint8Array(size);
  return { bytes, view: new DataView(bytes.buffer) };
}
// XLSX is an OOXML ZIP package. Stored entries avoid native compression dependencies.
export function zipFiles(files: { name: string; bytes: Uint8Array }[]) {
  const local: Uint8Array[] = [], central: Uint8Array[] = [];
  let offset = 0, centralLength = 0;
  for (const file of files) {
    const name = encode(file.name), crc = crc32(file.bytes);
    const a = header(30), b = header(46);
    a.view.setUint32(0, 0x04034b50, true); a.view.setUint16(4, 20, true); a.view.setUint16(6, 0x800, true);
    a.view.setUint32(14, crc, true); a.view.setUint32(18, file.bytes.length, true); a.view.setUint32(22, file.bytes.length, true); a.view.setUint16(26, name.length, true);
    b.view.setUint32(0, 0x02014b50, true); b.view.setUint16(4, 20, true); b.view.setUint16(6, 20, true); b.view.setUint16(8, 0x800, true);
    b.view.setUint32(16, crc, true); b.view.setUint32(20, file.bytes.length, true); b.view.setUint32(24, file.bytes.length, true);
    b.view.setUint16(28, name.length, true); b.view.setUint32(42, offset, true);
    local.push(a.bytes, name, file.bytes); central.push(b.bytes, name);
    offset += 30 + name.length + file.bytes.length; centralLength += 46 + name.length;
  }
  const end = header(22);
  end.view.setUint32(0, 0x06054b50, true); end.view.setUint16(8, files.length, true); end.view.setUint16(10, files.length, true);
  end.view.setUint32(12, centralLength, true); end.view.setUint32(16, offset, true);
  return concat([...local, ...central, end.bytes]);
}
function decodeBase64(value: string) {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const data = value.replace(/=+$/, "");
  const output = new Uint8Array(Math.floor(data.length * 6 / 8));
  let acc = 0, bits = 0, at = 0;
  for (const char of data) {
    const n = chars.indexOf(char);
    if (n < 0) throw new Error("Invalid signature image.");
    acc = (acc << 6) | n; bits += 6;
    if (bits >= 8) { bits -= 8; output[at++] = (acc >>> bits) & 255; }
  }
  return output;
}
export function auditWorkbookBytes(audit: StockAudit) {
  const data = audit.data;
  const slots = Math.max(8, ...data.fuels.map(f => f.nozzles.length));
  const last = Math.max(slots + 2, data.fuels.length * 2 + 2);
  const rows = new Map<number, Map<number, Cell>>();
  const merges: string[] = [];
  const set = (r: number, c: number, value: Cell["value"], formula?: string, date = false) => {
    if (!rows.has(r)) rows.set(r, new Map());
    rows.get(r)!.set(c, { value, formula, date });
  };
  const merge = (r: number, from: number, to: number, value: Cell["value"]) => {
    if (to > from) merges.push(`${column(from)}${r}:${column(to)}${r}`);
    for (let c = from; c <= to; c++) set(r, c, c === from ? value : null);
  };
  const formula = (r: number, c: number, expression: string, value: number | string | null) => { if (value != null) set(r, c, value, expression); };
  merge(1, 1, 2, "Dealer Names"); merge(1, 3, last, data.dealerName);
  merge(2, 1, 2, "SAP Code"); merge(2, 3, last, data.sapCode);
  merge(3, 1, 2, ""); merge(3, 4, 5, "On Previous Visit");
  merge(3, 6, 7, null); set(3, 6, Date.parse(`${data.previousDate}T00:00:00Z`) / 86400000 + 25569, undefined, true);
  set(3, 8, "On Date"); merge(3, 9, last, null); set(3, 9, Date.parse(`${data.auditDate}T00:00:00Z`) / 86400000 + 25569, undefined, true);
  merge(4, 1, last, "TOTALIZER READINGS");
  const salesRows: number[] = [];
  let row = 5;
  data.fuels.forEach((f, index) => {
    merge(row, 1, last, f.label);
    if (index === 0) {
      set(++row, 1, "Readings");
      for (let i = 0; i < slots; i++) set(row, i + 2, f.nozzles[i]?.label ?? `Nozzle-${i + 1}`);
      set(row, last, "Total");
    }
    const previous = row + 1, current = row + 2, testing = row + 3, sales = row + 4;
    ["(a) On previous visit", "On date", "Qty for testing", "Sales"].forEach((label, i) => set(previous + i, 1, label));
    for (let i = 0; i < slots; i++) {
      const n = f.nozzles[i], c = i + 2;
      set(previous, c, n?.previous ?? null); set(current, c, n?.current ?? null); set(testing, c, n?.testing ?? null);
      formula(sales, c, `${column(c)}${current}-${column(c)}${previous}-${column(c)}${testing}`, n ? nozzleSales(n) : 0);
    }
    formula(sales, last, `SUM(B${sales}:${column(slots + 1)}${sales})`, reconcileFuel(f).nozzle);
    salesRows.push(sales); row = sales + 1;
  });
  set(row, 2, "STOCKS IN TANKS");
  const stockHeader = ++row;
  data.fuels.forEach((f, i) => merge(stockHeader, 3 + i * 2, 4 + i * 2, f.label));
  const start = stockHeader + 1;
  AUDIT_STOCK_ROWS.forEach(([key, label], index) => {
    const r = start + index;
    set(r, 2, label);
    data.fuels.forEach((f, i) => {
      const c = 3 + i * 2, at = (offset: number) => `${column(c)}${start + offset}`, result = reconcileFuel(f);
      const expressions: Record<string, string> = {
        total: `${at(0)}+${at(1)}`, dip: `${at(2)}-${at(3)}`, nozzle: `${column(last)}${salesRows[i]}`,
        variation: `${at(5)}-${at(4)}`, tankAllowance: `${at(3)}*4%`,
        evaporation: `IF(${at(6)}<0,${at(5)}*${f.family === "diesel" ? "0.2%" : "0.75%"},0)`,
        allowed: `IF(${at(6)}<0,-(${at(7)}+${at(8)}),${at(7)})`,
        within: `IF(OR(AND(${at(6)}>=0,${at(6)}<=${at(9)}),AND(${at(6)}<0,${at(6)}>=${at(9)})),"YES","NO")`,
      };
      const value = key === "opening" || key === "receipts" || key === "actual" ? f[key] : key === "within" ? result.within == null ? null : result.within ? "YES" : "NO" : result[key];
      merge(r, c, c + 1, null);
      if (expressions[key]) formula(r, c, expressions[key], value); else set(r, c, value);
    });
  });
  row = start + AUDIT_STOCK_ROWS.length + 1;
  for (const [label, value] of [["Audit notes", data.notes], ["Verified by", data.verifiedBy], ["Designation", data.designation], ["Status", audit.status]]) {
    merge(row, 1, 2, label); merge(row++, 3, last, value);
  }
  const signatureRow = row;
  if (data.signature) row += 5;
  const ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const relns = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const packageNs = "http://schemas.openxmlformats.org/package/2006/relationships";
  const declaration = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const files: { name: string; bytes: Uint8Array }[] = [];
  const add = (name: string, content: string) => files.push({ name, bytes: encode(declaration + content) });
  const bold = (r: number) => r <= 6 || r === stockHeader || salesRows.includes(r) || r === start + 6 || r === start + 10;
  const sheetRows = [...rows].sort(([a], [b]) => a - b).map(([r, cells]) => `<row r="${r}" ht="${r <= 4 ? 25 : 23}" customHeight="1">${[...cells].sort(([a], [b]) => a - b).map(([c, cell]) => {
    const numeric = typeof cell.value === "number", style = cell.date ? 5 : numeric || cell.formula ? bold(r) ? 4 : 3 : bold(r) ? 2 : 1;
    const attributes = `r="${column(c)}${r}" s="${style}"`;
    if (cell.formula) return `<c ${attributes}${numeric ? "" : ' t="str"'}><f>${xml(cell.formula)}</f><v>${xml(cell.value)}</v></c>`;
    if (cell.value == null) return `<c ${attributes}/>`;
    return numeric ? `<c ${attributes}><v>${cell.value}</v></c>` : `<c ${attributes} t="inlineStr"><is><t xml:space="preserve">${xml(cell.value)}</t></is></c>`;
  }).join("")}</row>`).join("");
  add("xl/worksheets/sheet1.xml", `<worksheet xmlns="${ns}" xmlns:r="${relns}"><dimension ref="A1:${column(last)}${row}"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="6" topLeftCell="A7" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="23"/><cols><col min="1" max="1" width="15.43" customWidth="1"/><col min="2" max="2" width="25" customWidth="1"/><col min="3" max="${last}" width="15" customWidth="1"/></cols><sheetData>${sheetRows}</sheetData><mergeCells count="${merges.length}">${merges.map(ref => `<mergeCell ref="${ref}"/>`).join("")}</mergeCells><pageMargins left="0.25" right="0.25" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>${data.signature ? '<drawing r:id="rId1"/>' : ""}</worksheet>`);
  add("_rels/.rels", `<Relationships xmlns="${packageNs}"><Relationship Id="rId1" Type="${relns}/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  add("xl/workbook.xml", `<workbook xmlns="${ns}" xmlns:r="${relns}"><bookViews><workbookView/></bookViews><sheets><sheet name="STOCK VARIATION" sheetId="1" r:id="rId1"/></sheets><definedNames><definedName name="_xlnm.Print_Area" localSheetId="0">'STOCK VARIATION'!$A$1:$${column(last)}$${row}</definedName></definedNames><calcPr fullCalcOnLoad="1"/></workbook>`);
  add("xl/_rels/workbook.xml.rels", `<Relationships xmlns="${packageNs}"><Relationship Id="rId1" Type="${relns}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${relns}/styles" Target="styles.xml"/></Relationships>`);
  add("xl/styles.xml", `<styleSheet xmlns="${ns}"><numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0.00;[Red]-#,##0.00"/><numFmt numFmtId="165" formatCode="dd-mmm-yyyy"/></numFmts><fonts count="2"><font><sz val="10"/><name val="Arial"/></font><font><b/><sz val="10"/><name val="Arial"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE8F1FA"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border/><border>${["left", "right", "top", "bottom"].map(side => `<${side} style="thin"><color rgb="FFD1D5DB"/></${side}>`).join("")}</border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="6">${[[0,0,0,0],[0,0,0,1],[0,1,2,1],[164,0,0,1],[164,1,2,1],[165,1,2,1]].map(([numFmtId,fontId,fillId,borderId]) => `<xf numFmtId="${numFmtId}" fontId="${fontId}" fillId="${fillId}" borderId="${borderId}" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>`).join("")}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`);
  if (data.signature) {
    const match = /^data:image\/(png|jpeg);base64,(.+)$/.exec(data.signature);
    if (!match) throw new Error("Invalid signature image.");
    const extension = match[1] === "png" ? "png" : "jpeg";
    files.push({ name: `xl/media/signature.${extension}`, bytes: decodeBase64(match[2]) });
    add("xl/worksheets/_rels/sheet1.xml.rels", `<Relationships xmlns="${packageNs}"><Relationship Id="rId1" Type="${relns}/drawing" Target="../drawings/drawing1.xml"/></Relationships>`);
    add("xl/drawings/_rels/drawing1.xml.rels", `<Relationships xmlns="${packageNs}"><Relationship Id="rId1" Type="${relns}/image" Target="../media/signature.${extension}"/></Relationships>`);
    add("xl/drawings/drawing1.xml", `<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><xdr:oneCellAnchor><xdr:from><xdr:col>2</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${signatureRow}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:ext cx="1714500" cy="714375"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="1" name="Signature"/><xdr:cNvPicPr/></xdr:nvPicPr><xdr:blipFill><a:blip xmlns:r="${relns}" r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor></xdr:wsDr>`);
  }
  add("[Content_Types].xml", `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${data.signature ? '<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>' : ""}</Types>`);
  return zipFiles(files);
}
export async function exportAudit(audit: StockAudit) {
  if (!(await Sharing.isAvailableAsync())) throw new Error("File sharing is not available on this device.");
  const file = new File(Paths.document, `stock-audit-${audit.data.auditDate}.xlsx`);
  file.create({ overwrite: true });
  await file.write(auditWorkbookBytes(audit));
  await Sharing.shareAsync(file.uri, { mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", UTI: "org.openxmlformats.spreadsheetml.sheet", dialogTitle: "Stock variation audit report" });
}
