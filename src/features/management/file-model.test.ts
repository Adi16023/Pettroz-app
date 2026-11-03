import { describe, expect, it } from "vitest";
import { appendStaffDocument, attendanceSheet, ATTENDANCE_COLUMNS, brandingImage, escapeMarkup, payslipHtml, reportHtml, spreadsheetXml, uploadPayload } from "./file-model";

describe("native upload payloads", () => {
  it("uses the exact base64 /api/files contract", () => {
    expect(uploadPayload({ name: "identity.pdf", mimeType: "application/pdf", size: 3 }, "YWJj", "outlet", "staff")).toEqual({
      outletId: "outlet", kind: "staff", name: "identity.pdf", contentType: "application/pdf", data: "YWJj",
    });
  });
  it("strips data URI headers", () => {
    expect(uploadPayload({ name: "photo.png" }, "data:image/png;base64,YWJj", "outlet", "staff").data).toBe("YWJj");
  });
  it("rejects empty or corrupt file data", () => {
    expect(() => uploadPayload({ name: "bad" }, "", "outlet", "staff")).toThrow();
    expect(() => uploadPayload({ name: "bad" }, "!!!", "outlet", "staff")).toThrow();
  });
  it("rejects files larger than backend's 8 MB limit", () => {
    expect(() => uploadPayload({ name: "large.pdf", size: 8 * 1024 * 1024 + 1 }, "YWJj", "outlet", "staff")).toThrow("8 MB");
  });
  it("requires an outlet assignment", () => {
    expect(() => uploadPayload({ name: "id.pdf" }, "YWJj", "", "staff")).toThrow("outlet");
  });
  it("preserves other attachment keys and replaces only the selected label", () => {
    const profile = { department: "Operations", documents: [
      { label: "PAN Card", name: "old.pdf", key: "old", url: "https://signed-old" },
      { label: "Aadhaar Card", name: "aadhaar.pdf", key: "aadhaar", url: "https://signed-aadhaar" },
    ] };
    const result = appendStaffDocument(profile, "PAN Card", { id: "new", key: "new-key", url: "https://signed-new" }, "new.pdf");
    expect(result).toEqual({ department: "Operations", documents: [
      { label: "Aadhaar Card", name: "aadhaar.pdf", key: "aadhaar" },
      { label: "PAN Card", name: "new.pdf", key: "new-key" },
    ] });
    expect(profile.documents[0].key).toBe("old");
  });
  it("uses the web profile.photoKey and Photo document convention", () => {
    expect(appendStaffDocument({}, "Photo", { id: "photo", key: "photo-key", url: null }, "face.jpg")).toEqual({
      photoKey: "photo-key", documents: [{ label: "Photo", name: "face.jpg", key: "photo-key" }],
    });
  });
});

describe("dealer branding uses data images, not file keys", () => {
  it("builds the exact storedImage-compatible payload", () => {
    expect(brandingImage("YWJj", "image/png")).toBe("data:image/png;base64,YWJj");
    expect(brandingImage("data:image/webp;base64,YWJj", "image/webp")).toBe("data:image/webp;base64,YWJj");
  });
  it("rejects unsupported image formats and raw URLs", () => {
    expect(() => brandingImage("YWJj", "image/gif")).toThrow();
    expect(() => brandingImage("https://image.test", "image/png")).toThrow();
  });
  it("enforces the backend's 700,000 character limit", () => {
    expect(() => brandingImage("A".repeat(700000), "image/png")).toThrow("backend limit");
  });
});

describe("attendance native exports", () => {
  const sheet = { title: "Attendance <report>", filename: "attendance", columns: ["Name", "Hours"], rows: [["A & B", 8.5]] };
  it("retains the web attendance visible column order", () => {
    expect(ATTENDANCE_COLUMNS).toEqual(["Employee", "Code", "Designation", "Shift", "Check in", "Check out", "Work hours", "Status", "Location"]);
  });
  it("generates actual Excel SpreadsheetML, with typed numeric cells and escaped strings", () => {
    const xml = spreadsheetXml(sheet);
    expect(xml).toContain('xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"');
    expect(xml).toContain('<Data ss:Type="Number">8.5</Data>');
    expect(xml).toContain("A &amp; B");
    expect(xml).not.toContain("A & B");
  });
  it("escapes untrusted outlet, title and cell content in PDF HTML", () => {
    const html = reportHtml(sheet, '<script>alert("x")</script>');
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("Attendance &lt;report&gt;");
    expect(html).not.toContain("<script>");
    expect(html).toContain("@page{size:A4 landscape");
  });
  it("builds a real punch row with assigned shift and calculated completed hours", () => {
    const result = attendanceSheet([
      { partyId: "staff", checkIn: "2026-11-03T08:30:00Z", checkOut: "2026-11-03T16:30:00Z", geofenceOk: true, manualBy: "owner" },
    ], [{ id: "staff", name: "Employee", employeeCode: "E01", designation: "Cashier" }], [
      { id: "shift", label: "Morning", startsAt: "2026-11-03T08:00:00Z", endsAt: "2026-11-03T17:00:00Z", entry: { duties: [{ userId: "staff" }] } },
    ], "Station", "Today");
    expect(result.columns).toBe(ATTENDANCE_COLUMNS);
    expect(result.rows[0].slice(0, 4)).toEqual(["Employee", "E01", "Cashier", "Morning"]);
    expect(result.rows[0][6]).toBe("8.00");
    expect(result.rows[0][7]).toBe("Late");
    expect(result.rows[0][8]).toBe("Station · Inside fence · Manual");
  });
  it("does not fabricate shift, hours or lateness for an unclosed unassigned punch", () => {
    const result = attendanceSheet([{ partyId: "staff", partyName: "Employee", checkIn: "2026-11-03T08:00:00Z" }], [], [], "Station", "Today");
    expect(result.rows[0][3]).toBe("—");
    expect(result.rows[0][6]).toBe("—");
    expect(result.rows[0][7]).toBe("Present");
  });
});

describe("payslip PDFs", () => {
  it("preserves the web payslip's employee and pay fields", () => {
    const html = payslipHtml({ partyName: "Worker", note: "2026-11", net: 19000, status: "paid", lines: [
      { description: "basic", amount: 18000, qty: 26 },
      { description: "allowances", amount: 2000 }, { description: "ot", amount: 500 },
      { description: "deductions", amount: 500 }, { description: "advance", amount: 1000 },
    ] }, { name: "Worker", employeeCode: "E01", designation: "Cashier" }, "Station");
    for (const label of ["Name", "Employee ID", "Designation", "Month", "Paid days", "Status", "Basic", "Allowances", "Overtime", "Deductions", "Advance recovered", "Net pay"]) expect(html).toContain(label);
    expect(html).toContain("Worker");
    expect(html).toContain("E01");
    expect(html).toContain("19,000");
    expect(html).toContain("@page{size:A4");
  });
  it("escapes employee-controlled text and handles missing optional components", () => {
    const html = payslipHtml({ note: "2026-11", net: 1000 }, { name: "<img onerror=alert(1)>", designation: "A&B" }, "Station");
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img");
    expect(html).toContain("A&amp;B");
    expect(html).not.toContain("NaN");
  });
  it("escapes every special markup character", () => {
    expect(escapeMarkup(`<>&"'`)).toBe("&lt;&gt;&amp;&quot;&#39;");
  });
});
