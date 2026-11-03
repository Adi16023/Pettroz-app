import { File, Paths } from "expo-file-system";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { type Report, reportHtml, workbookBytes } from "./workbook";

export async function shareReport(report: Report, format: "xlsx" | "pdf") {
  if (!await Sharing.isAvailableAsync()) throw new Error("Native file sharing is not available on this device.");
  const name = report.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 70) || "finance-report";
  let uri: string;
  if (format === "pdf") {
    const result = await Print.printToFileAsync({ html: reportHtml(report), width: 842, height: 595 });
    uri = result.uri;
  } else {
    const file = new File(Paths.cache, `${name}-${Date.now()}.xlsx`);
    await file.write(workbookBytes(report));
    uri = file.uri;
  }
  await Sharing.shareAsync(uri, { mimeType: format === "pdf" ? "application/pdf" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    UTI: format === "pdf" ? "com.adobe.pdf" : "org.openxmlformats.spreadsheetml.sheet", dialogTitle: report.title });
  return uri;
}
