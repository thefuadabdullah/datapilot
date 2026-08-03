import { describe, expect, it } from "vitest";
import { parseDataset } from "@/lib/pipeline/parse";
import { profileDataset } from "@/lib/pipeline/profile";
import {
  applyTransformPipeline,
  currencyToDecimal,
  normalizeEmail,
  normalizePhone,
  parseDate,
} from "@/lib/pipeline/transform";
import { HeuristicMappingProvider } from "@/lib/ai/mapping-provider";
import { detectDuplicates, resolveDuplicateSkips } from "@/lib/pipeline/dedupe";
import { fingerprintRow, transformRow, validateDataset } from "@/lib/pipeline/validate";
import type { FieldMapping, TransformedRow } from "@/lib/types";

describe("parseDataset", () => {
  it("parses CSV with headers", () => {
    const csv = "cust_name,customer_email\nSarah Connor,sarah@example.com\n";
    const result = parseDataset("demo.csv", Buffer.from(csv), "text/csv");
    expect(result.format).toBe("csv");
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].cust_name).toBe("Sarah Connor");
  });

  it("rejects empty files", () => {
    expect(() => parseDataset("empty.csv", Buffer.from(""), "text/csv")).toThrow(/empty/i);
  });

  it("parses JSON arrays", () => {
    const json = JSON.stringify([{ cust_name: "A", purchase_amt: "$10" }]);
    const result = parseDataset("demo.json", Buffer.from(json), "application/json");
    expect(result.format).toBe("json");
    expect(result.rows[0].cust_name).toBe("A");
  });

  it("rejects malformed JSON", () => {
    expect(() => parseDataset("bad.json", Buffer.from("{nope"), "application/json")).toThrow(
      /malformed json/i,
    );
  });

  it("rejects unsupported formats", () => {
    expect(() => parseDataset("notes.txt", Buffer.from("hello"), "text/plain")).toThrow(
      /unsupported/i,
    );
  });
});

describe("profileDataset", () => {
  it("infers email and currency semantics", () => {
    const parsed = parseDataset(
      "x.csv",
      Buffer.from(
        "cust_name,customer_email,purchase_amt\nSarah,sarah@example.com,$12.50\nJohn,john@example.com,$20\n",
      ),
    );
    const profile = profileDataset(parsed);
    const email = profile.columns.find((c) => c.name === "customer_email");
    const amt = profile.columns.find((c) => c.name === "purchase_amt");
    expect(email?.semanticHint).toBe("customer.email");
    expect(amt?.semanticHint).toBe("order.total");
  });
});

describe("transforms", () => {
  it("normalizes emails", () => {
    expect(normalizeEmail("  JOHN@EXAMPLE.COM ").value).toBe("john@example.com");
    expect(normalizeEmail("john@@example").ok).toBe(false);
  });

  it("parses currency variants", () => {
    expect(currencyToDecimal("$1,249.50").value).toBe(1249.5);
    expect(currencyToDecimal("abc").ok).toBe(false);
  });

  it("normalizes phones", () => {
    expect(normalizePhone("(555) 111-2222").value).toBe("+15551112222");
  });

  it("parses common dates", () => {
    expect(parseDate("2025-03-04").ok).toBe(true);
    expect(parseDate("March 4, 2025").ok).toBe(true);
    expect(parseDate("not-a-date").ok).toBe(false);
  });

  it("composes transform pipelines", () => {
    const result = applyTransformPipeline("  JOHN@EXAMPLE.COM ", [
      "trim",
      "normalize_email",
    ]);
    expect(result.value).toBe("john@example.com");
  });
});

describe("mapping suggestions", () => {
  it("suggests mappings for messy aliases", async () => {
    const parsed = parseDataset(
      "x.csv",
      Buffer.from(
        "cust_name,customer_email,purchase_amt,purchase_date\nA,a@example.com,$10,2025-01-01\n",
      ),
    );
    const profile = profileDataset(parsed);
    const suggestions = await new HeuristicMappingProvider().suggest(profile);
    const targets = suggestions.map((s) => s.target);
    expect(targets).toContain("customer.fullName");
    expect(targets).toContain("customer.email");
    expect(targets).toContain("order.total");
    expect(suggestions.every((s) => s.provider === "heuristic")).toBe(true);
  });
});

describe("validation and fingerprints", () => {
  const mappings: FieldMapping[] = [
    {
      sourceField: "cust_name",
      targetField: "customer.fullName",
      transforms: ["trim", "normalize_whitespace"],
      approved: true,
    },
    {
      sourceField: "customer_email",
      targetField: "customer.email",
      transforms: ["normalize_email"],
      approved: true,
    },
    {
      sourceField: "purchase_amt",
      targetField: "order.total",
      transforms: ["currency_to_decimal"],
      approved: true,
    },
  ];

  it("flags invalid emails and missing names", () => {
    const result = validateDataset(
      [
        { cust_name: "", customer_email: "bad@@mail", purchase_amt: "$10" },
        { cust_name: "Ok", customer_email: "ok@example.com", purchase_amt: "$10" },
      ],
      mappings,
    );
    expect(result.invalid).toBeGreaterThan(0);
    expect(result.valid).toBe(1);
  });

  it("produces stable fingerprints", () => {
    const a = fingerprintRow(
      { email: "a@example.com", fullName: "A" },
      { total: 10, orderedAt: "2025-01-01T00:00:00.000Z" },
    );
    const b = fingerprintRow(
      { email: "a@example.com", fullName: "A" },
      { total: 10, orderedAt: "2025-01-01T00:00:00.000Z" },
    );
    expect(a).toBe(b);
  });

  it("transforms row values", () => {
    const row = transformRow(
      0,
      { cust_name: "  Jane  ", customer_email: "JANE@EXAMPLE.COM", purchase_amt: "$1,200.00" },
      mappings,
    );
    expect(row.customer.fullName).toBe("Jane");
    expect(row.customer.email).toBe("jane@example.com");
    expect(row.order.total).toBe(1200);
  });
});

describe("duplicate detection", () => {
  function row(
    index: number,
    email: string,
    name: string,
    phone?: string,
  ): TransformedRow {
    return {
      rowIndex: index,
      raw: {},
      customer: { email, fullName: name, phone },
      order: { total: 10 },
      issues: [],
      fingerprint: `fp${index}`,
    };
  }

  it("groups by normalized email", () => {
    const groups = detectDuplicates([
      row(0, "john@example.com", "John Smith"),
      row(1, "JOHN@EXAMPLE.COM", "JOHN SMITH"),
      row(2, "other@example.com", "Other"),
    ]);
    expect(groups.length).toBeGreaterThan(0);
    expect(groups[0].members.length).toBe(2);
  });

  it("resolves keep_first skips", () => {
    const groups = detectDuplicates([
      row(0, "a@example.com", "A"),
      row(1, "a@example.com", "A"),
    ]);
    const skips = resolveDuplicateSkips(groups);
    expect(skips.has(1)).toBe(true);
    expect(skips.has(0)).toBe(false);
  });
});
