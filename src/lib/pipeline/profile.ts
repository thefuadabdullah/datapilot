import type { PrimitiveType, SemanticHint, SourceColumnProfile, DatasetProfile } from "../types";
import type { ParseResult } from "./parse";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/i;
const PHONE_RE = /^[\d\s()+.-]{7,}$/;
const CURRENCY_RE = /^[$€£¥]?\s*-?[\d,. ]+\s*[A-Z]{0,3}$/;
const NUMBER_RE = /^-?[\d,. ]+$/;
const DATE_HINTS = [
  /^\d{4}-\d{2}-\d{2}/,
  /^\d{1,2}\/\d{1,2}\/\d{2,4}/,
  /^\d{1,2}-\d{1,2}-\d{2,4}/,
  /^[A-Za-z]{3,9}\s+\d{1,2},?\s+\d{4}/,
  /^\d{4}\/\d{1,2}\/\d{1,2}/,
];

const ALIAS_MAP: Array<{ hint: SemanticHint; patterns: RegExp[] }> = [
  {
    hint: "customer.email",
    patterns: [/email/, /e_mail/, /mail_addr/, /cust.*mail/],
  },
  {
    hint: "customer.fullName",
    patterns: [/cust.*name/, /full.?name/, /customer.?name/, /^name$/, /client.?name/, /contact.?name/],
  },
  {
    hint: "customer.phone",
    patterns: [/phone/, /mobile/, /cell/, /tel/],
  },
  {
    hint: "customer.company",
    patterns: [/company/, /org/, /organization/, /business/],
  },
  {
    hint: "customer.externalId",
    patterns: [/cust.*id/, /customer.?id/, /client.?id/, /external.?id/, /^id$/],
  },
  {
    hint: "customer.status",
    patterns: [/cust.*status/, /customer.?status/, /account.?status/],
  },
  {
    hint: "order.total",
    patterns: [/purchase.?amt/, /purchase.?amount/, /order.?total/, /order.?value/, /amount/, /total.?paid/, /total/, /price/],
  },
  {
    hint: "order.orderedAt",
    patterns: [/purchase.?date/, /order.?date/, /bought.?at/, /ordered.?at/, /order.?time/, /^date$/],
  },
  {
    hint: "order.externalId",
    patterns: [/order.?id/, /order.?num/, /txn.?id/, /transaction.?id/, /invoice/],
  },
  {
    hint: "order.currency",
    patterns: [/currency/, /curr/, /ccy/],
  },
  {
    hint: "order.status",
    patterns: [/order.?status/, /fulfillment/, /payment.?status/],
  },
];

function normalizeName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
}

function isBlank(value: unknown): boolean {
  return value === null || value === undefined || String(value).trim() === "";
}

function inferValueType(value: unknown): PrimitiveType {
  if (isBlank(value)) return "unknown";
  const s = String(value).trim();

  if (EMAIL_RE.test(s)) return "email";
  if (DATE_HINTS.some((re) => re.test(s)) && !NUMBER_RE.test(s.replace(/[$,]/g, ""))) {
    // Prefer date over loose number when format matches
    const looksNumericOnly = /^-?\d+(\.\d+)?$/.test(s);
    if (!looksNumericOnly) return "date";
  }
  if (CURRENCY_RE.test(s) && /[$€£¥]|,\d{2}$|\.\d{2}$/.test(s)) return "currency";
  if (PHONE_RE.test(s) && (s.match(/\d/g) ?? []).length >= 7 && /[+()\-]/.test(s)) return "phone";
  if (NUMBER_RE.test(s) || CURRENCY_RE.test(s)) return "number";
  if (s.toLowerCase() === "true" || s.toLowerCase() === "false") return "boolean";
  if (DATE_HINTS.some((re) => re.test(s))) return "date";
  return "string";
}

function majorityType(types: PrimitiveType[]): PrimitiveType {
  const counts = new Map<PrimitiveType, number>();
  for (const t of types) {
    if (t === "unknown") continue;
    counts.set(t, (counts.get(t) ?? 0) + 1);
  }
  let best: PrimitiveType = "string";
  let bestCount = 0;
  for (const [t, c] of counts) {
    if (c > bestCount) {
      best = t;
      bestCount = c;
    }
  }
  return bestCount === 0 ? "string" : best;
}

function inferSemantic(name: string, type: PrimitiveType, samples: string[]): SemanticHint {
  const norm = normalizeName(name);
  for (const entry of ALIAS_MAP) {
    if (entry.patterns.some((re) => re.test(norm))) {
      return entry.hint;
    }
  }

  if (type === "email" || samples.some((s) => EMAIL_RE.test(s))) return "customer.email";
  if (type === "phone") return "customer.phone";
  if (type === "currency" || type === "number") {
    if (/amt|amount|total|price|paid|value/.test(norm)) return "order.total";
  }
  if (type === "date") return "order.orderedAt";
  return "unknown";
}

function countMalformed(values: unknown[], type: PrimitiveType): number {
  let count = 0;
  for (const v of values) {
    if (isBlank(v)) continue;
    const s = String(v).trim();
    if (type === "email" && !EMAIL_RE.test(s)) count += 1;
    else if (type === "number" || type === "currency") {
      const cleaned = s.replace(/[$€£¥,\s]/g, "").replace(",", ".");
      if (Number.isNaN(Number(cleaned))) count += 1;
    } else if (type === "date") {
      if (!DATE_HINTS.some((re) => re.test(s)) && Number.isNaN(Date.parse(s))) count += 1;
    } else if (type === "phone") {
      if ((s.match(/\d/g) ?? []).length < 7) count += 1;
    }
  }
  return count;
}

export function profileDataset(parsed: ParseResult): DatasetProfile {
  const { headers, rows, emptyRowCount, format } = parsed;
  const columns: SourceColumnProfile[] = headers.map((name) => {
    const values = rows.map((r) => r[name]);
    const nonNull = values.filter((v) => !isBlank(v));
    const nullCount = values.length - nonNull.length;
    const types = nonNull.slice(0, 200).map(inferValueType);
    const inferredType = majorityType(types);
    const unique = new Set(nonNull.map((v) => String(v).trim().toLowerCase()));
    const sampleValues = Array.from(
      new Set(nonNull.map((v) => String(v).trim()).filter(Boolean)),
    ).slice(0, 5);
    const semanticHint = inferSemantic(name, inferredType, sampleValues);
    const malformedCount = countMalformed(nonNull, inferredType);

    return {
      name,
      inferredType,
      semanticHint,
      nullCount,
      nullPercent: values.length === 0 ? 0 : nullCount / values.length,
      uniqueCount: unique.size,
      sampleValues,
      malformedCount,
      totalCount: values.length,
    };
  });

  return {
    rowCount: rows.length,
    columnCount: headers.length,
    columns,
    emptyRowCount,
    detectedFormat: format,
  };
}

export { normalizeName, inferValueType, EMAIL_RE };
