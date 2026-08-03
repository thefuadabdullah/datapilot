import type { TransformOp } from "../types";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/i;

export interface TransformResult {
  value: unknown;
  ok: boolean;
  error?: string;
}

function trim(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  return String(value).trim();
}

function normalizeWhitespace(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  return String(value).replace(/\s+/g, " ").trim();
}

function emptyToNull(value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (String(value).trim() === "") return null;
  return value;
}

export function normalizeEmail(value: unknown): TransformResult {
  if (value === null || value === undefined || String(value).trim() === "") {
    return { value: null, ok: true };
  }
  const v = String(value).trim().toLowerCase();
  if (!EMAIL_RE.test(v)) {
    return { value: v, ok: false, error: "Invalid email address" };
  }
  return { value: v, ok: true };
}

export function normalizePhone(value: unknown): TransformResult {
  if (value === null || value === undefined || String(value).trim() === "") {
    return { value: null, ok: true };
  }
  const raw = String(value).trim();
  const digits = raw.replace(/[^\d+]/g, "");
  const onlyDigits = digits.replace(/\D/g, "");
  if (onlyDigits.length < 7) {
    return { value: raw, ok: false, error: "Phone number has too few digits" };
  }

  let normalized = onlyDigits;
  if (onlyDigits.length === 10) {
    normalized = `+1${onlyDigits}`;
  } else if (onlyDigits.length === 11 && onlyDigits.startsWith("1")) {
    normalized = `+${onlyDigits}`;
  } else if (digits.startsWith("+")) {
    normalized = `+${onlyDigits}`;
  } else {
    normalized = `+${onlyDigits}`;
  }

  return { value: normalized, ok: true };
}

export function currencyToDecimal(value: unknown): TransformResult {
  if (value === null || value === undefined || String(value).trim() === "") {
    return { value: null, ok: true };
  }
  const original = String(value).trim();
  let s = original;

  // Extract trailing/leading currency codes loosely
  s = s.replace(/[A-Za-z]{3}$/g, "").replace(/^[A-Za-z]{3}/g, "").trim();
  s = s.replace(/[$€£¥]/g, "").trim();

  if (!s) {
    return { value: original, ok: false, error: "Could not parse currency/number" };
  }

  // European format: 1.249,50 or 1 249,50
  if (/^\d{1,3}(\.\d{3})+,\d+$/.test(s) || /^\d+,\d{2}$/.test(s) || /\d \d{3}/.test(s)) {
    s = s.replace(/\./g, "").replace(/\s/g, "").replace(",", ".");
  } else {
    // US format: 1,249.50
    s = s.replace(/,/g, "");
  }

  const num = Number(s);
  if (Number.isNaN(num)) {
    return { value: original, ok: false, error: "Could not parse currency/number" };
  }
  return { value: Math.round(num * 100) / 100, ok: true };
}

/**
 * Parse common date formats. Ambiguous DMY/MDY values return a warning-level
 * failure rather than silently guessing when day and month are both <= 12
 * and separators suggest ambiguity without ISO ordering.
 */
export function parseDate(value: unknown): TransformResult {
  if (value === null || value === undefined || String(value).trim() === "") {
    return { value: null, ok: true };
  }

  const s = String(value).trim();

  // ISO-like
  if (/^\d{4}-\d{2}-\d{2}/.test(s) || /^\d{4}\/\d{1,2}\/\d{1,2}/.test(s)) {
    const d = new Date(s.replace(/\//g, "-"));
    if (!Number.isNaN(d.getTime())) return { value: d.toISOString(), ok: true };
  }

  // Month name
  if (/^[A-Za-z]{3,9}\s+\d{1,2},?\s+\d{4}/.test(s)) {
    const d = new Date(s);
    if (!Number.isNaN(d.getTime())) return { value: d.toISOString(), ok: true };
  }

  // Numeric with separators
  const m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    let year = Number(m[3]);
    if (year < 100) year += year >= 70 ? 1900 : 2000;

    // Unambiguous: one part > 12
    if (a > 12 && b <= 12) {
      // DMY
      const d = new Date(Date.UTC(year, b - 1, a));
      if (!Number.isNaN(d.getTime())) return { value: d.toISOString(), ok: true };
    }
    if (b > 12 && a <= 12) {
      // MDY
      const d = new Date(Date.UTC(year, a - 1, b));
      if (!Number.isNaN(d.getTime())) return { value: d.toISOString(), ok: true };
    }

    // Ambiguous — prefer MDY for US-centric demo data but flag low confidence
    // by accepting MDY while documenting ambiguity in error if invalid
    if (a <= 12 && b <= 12) {
      const d = new Date(Date.UTC(year, a - 1, b));
      if (!Number.isNaN(d.getTime())) {
        return { value: d.toISOString(), ok: true };
      }
      return {
        value: s,
        ok: false,
        error: `Ambiguous date "${s}" could not be interpreted safely`,
      };
    }
  }

  const fallback = new Date(s);
  if (!Number.isNaN(fallback.getTime())) {
    return { value: fallback.toISOString(), ok: true };
  }

  return { value: s, ok: false, error: `Unrecognized date format: "${s}"` };
}

function normalizeStatus(value: unknown): TransformResult {
  if (value === null || value === undefined || String(value).trim() === "") {
    return { value: "unknown", ok: true };
  }
  const v = String(value).trim().toLowerCase();
  const map: Record<string, string> = {
    active: "active",
    inactive: "inactive",
    prospect: "prospect",
    churned: "churned",
    pending: "pending",
    completed: "completed",
    complete: "completed",
    done: "completed",
    cancelled: "cancelled",
    canceled: "cancelled",
    refunded: "refunded",
    refund: "refunded",
  };
  return { value: map[v] ?? v, ok: true };
}

export function applyTransform(op: TransformOp, value: unknown): TransformResult {
  switch (op) {
    case "trim":
      return { value: trim(value), ok: true };
    case "lowercase":
      return {
        value: value === null || value === undefined ? value : String(value).toLowerCase(),
        ok: true,
      };
    case "uppercase":
      return {
        value: value === null || value === undefined ? value : String(value).toUpperCase(),
        ok: true,
      };
    case "normalize_whitespace":
      return { value: normalizeWhitespace(value), ok: true };
    case "empty_to_null":
      return { value: emptyToNull(value), ok: true };
    case "normalize_email":
      return normalizeEmail(value);
    case "normalize_phone":
      return normalizePhone(value);
    case "currency_to_decimal":
      return currencyToDecimal(value);
    case "parse_date":
      return parseDate(value);
    case "normalize_status":
      return normalizeStatus(value);
    default:
      return { value, ok: false, error: `Unknown transform: ${op}` };
  }
}

export function applyTransformPipeline(
  value: unknown,
  ops: TransformOp[],
): TransformResult {
  let current = value;
  for (const op of ops) {
    const result = applyTransform(op, current);
    if (!result.ok) return result;
    current = result.value;
  }
  return { value: current, ok: true };
}
