import Papa from "papaparse";
import * as XLSX from "xlsx";

export type DetectedFormat = "csv" | "xlsx" | "json";

export interface ParseResult {
  format: DetectedFormat;
  headers: string[];
  rows: Record<string, unknown>[];
  emptyRowCount: number;
}

const MAX_ROWS = 50_000;

function normalizeHeader(value: unknown, index: number): string {
  const raw = String(value ?? "").trim();
  if (!raw) return `column_${index + 1}`;
  return raw;
}

function isEmptyRow(row: Record<string, unknown>): boolean {
  return Object.values(row).every((v) => {
    if (v === null || v === undefined) return true;
    if (typeof v === "string" && v.trim() === "") return true;
    return false;
  });
}

function detectFormat(fileName: string, mimeType?: string | null, bytes?: Uint8Array): DetectedFormat {
  const lower = fileName.toLowerCase();
  const mime = (mimeType ?? "").toLowerCase();

  if (lower.endsWith(".xlsx") || mime.includes("spreadsheetml") || mime.includes("excel")) {
    return "xlsx";
  }
  if (lower.endsWith(".json") || mime.includes("json")) {
    return "json";
  }
  if (lower.endsWith(".csv") || mime.includes("csv") || mime === "text/csv") {
    return "csv";
  }

  // Sniff content when extension is unreliable
  if (bytes && bytes.length > 0) {
    const head = Buffer.from(bytes.slice(0, 8)).toString("utf8").trimStart();
    if (head.startsWith("{") || head.startsWith("[")) return "json";
    // XLSX magic: PK zip header
    if (bytes[0] === 0x50 && bytes[1] === 0x4b) return "xlsx";
  }

  throw new Error(
    `Unsupported file type for "${fileName}". Upload a CSV, Excel (.xlsx), or JSON file.`,
  );
}

function parseCsv(text: string): ParseResult {
  const parsed = Papa.parse<Record<string, unknown>>(text, {
    header: true,
    skipEmptyLines: "greedy",
    dynamicTyping: false,
    transformHeader: (h, i) => normalizeHeader(h, i),
  });

  if (parsed.errors.length > 0) {
    const fatal = parsed.errors.find((e) => e.type === "Delimiter" || e.type === "Quotes");
    if (fatal) {
      throw new Error(`Malformed CSV: ${fatal.message} (row ${fatal.row ?? "?"})`);
    }
  }

  if (!parsed.meta.fields || parsed.meta.fields.length === 0) {
    throw new Error("CSV has no headers. Ensure the first row contains column names.");
  }

  const headers = parsed.meta.fields.map((h, i) => normalizeHeader(h, i));
  const rows = parsed.data.slice(0, MAX_ROWS);
  const emptyRowCount = rows.filter(isEmptyRow).length;
  const nonEmpty = rows.filter((r) => !isEmptyRow(r));

  if (nonEmpty.length === 0) {
    throw new Error("CSV parsed successfully but contained no data rows.");
  }

  return { format: "csv", headers, rows: nonEmpty, emptyRowCount };
}

function parseJson(text: string): ParseResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("Malformed JSON: could not parse file contents.");
  }

  let records: Record<string, unknown>[];
  if (Array.isArray(data)) {
    records = data as Record<string, unknown>[];
  } else if (data && typeof data === "object") {
    const obj = data as Record<string, unknown>;
    const arrayKey = Object.keys(obj).find((k) => Array.isArray(obj[k]));
    if (arrayKey) {
      records = obj[arrayKey] as Record<string, unknown>[];
    } else {
      records = [obj];
    }
  } else {
    throw new Error("JSON must be an array of objects or an object containing an array.");
  }

  if (records.length === 0) {
    throw new Error("JSON file contained an empty array.");
  }

  const headerSet = new Set<string>();
  for (const row of records.slice(0, MAX_ROWS)) {
    if (!row || typeof row !== "object" || Array.isArray(row)) {
      throw new Error("JSON rows must be objects with named fields.");
    }
    Object.keys(row).forEach((k) => headerSet.add(k));
  }

  const headers = Array.from(headerSet);
  if (headers.length === 0) {
    throw new Error("JSON objects have no fields.");
  }

  const rows = records.slice(0, MAX_ROWS).map((row) => {
    const normalized: Record<string, unknown> = {};
    for (const h of headers) {
      normalized[h] = row[h] ?? null;
    }
    return normalized;
  });

  const emptyRowCount = rows.filter(isEmptyRow).length;
  const nonEmpty = rows.filter((r) => !isEmptyRow(r));
  if (nonEmpty.length === 0) {
    throw new Error("JSON contained only empty rows.");
  }

  return { format: "json", headers, rows: nonEmpty, emptyRowCount };
}

function parseXlsx(bytes: Uint8Array): ParseResult {
  let workbook: XLSX.WorkBook;
  try {
    workbook = XLSX.read(bytes, { type: "array", cellDates: true });
  } catch {
    throw new Error("Malformed Excel file: unable to read workbook.");
  }

  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    throw new Error("Excel workbook has no sheets.");
  }

  const sheet = workbook.Sheets[sheetName];
  const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: null,
    raw: false,
  });

  if (json.length === 0) {
    throw new Error("Excel sheet is empty.");
  }

  const headerSet = new Set<string>();
  for (const row of json.slice(0, MAX_ROWS)) {
    Object.keys(row).forEach((k) => headerSet.add(normalizeHeader(k, headerSet.size)));
  }

  const headers = Array.from(headerSet);
  if (headers.length === 0 || headers.every((h) => h.startsWith("column_"))) {
    // Check if first row was used incorrectly
    throw new Error("Excel sheet is missing usable headers in the first row.");
  }

  const rows = json.slice(0, MAX_ROWS).map((row) => {
    const normalized: Record<string, unknown> = {};
    for (const key of Object.keys(row)) {
      const h = normalizeHeader(key, 0);
      // Prefer original key match
      const match = headers.find((x) => x === key.trim() || x === h) ?? h;
      if (!headers.includes(match)) headers.push(match);
      normalized[match] = row[key];
    }
    for (const h of headers) {
      if (!(h in normalized)) normalized[h] = null;
    }
    return normalized;
  });

  const emptyRowCount = rows.filter(isEmptyRow).length;
  const nonEmpty = rows.filter((r) => !isEmptyRow(r));
  if (nonEmpty.length === 0) {
    throw new Error("Excel sheet contained only empty rows.");
  }

  return { format: "xlsx", headers, rows: nonEmpty, emptyRowCount };
}

export function parseDataset(
  fileName: string,
  buffer: Buffer | Uint8Array,
  mimeType?: string | null,
): ParseResult {
  const bytes = buffer instanceof Buffer ? new Uint8Array(buffer) : buffer;
  if (bytes.length === 0) {
    throw new Error("Uploaded file is empty.");
  }

  const format = detectFormat(fileName, mimeType, bytes);

  if (format === "xlsx") {
    return parseXlsx(bytes);
  }

  const text = Buffer.from(bytes).toString("utf8");
  if (!text.trim()) {
    throw new Error("Uploaded file is empty.");
  }

  if (format === "json") {
    return parseJson(text);
  }

  return parseCsv(text);
}

export function sniffFormat(fileName: string, mimeType?: string | null): DetectedFormat | null {
  try {
    return detectFormat(fileName, mimeType);
  } catch {
    return null;
  }
}
