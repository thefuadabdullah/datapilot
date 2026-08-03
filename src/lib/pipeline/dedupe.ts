import { createId } from "../id";
import type { DuplicateGroup, DuplicateResolution, TransformedRow } from "../types";

function normEmail(email?: string | null): string | null {
  if (!email) return null;
  const v = email.trim().toLowerCase();
  return v || null;
}

function normPhone(phone?: string | null): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  return digits.length >= 7 ? digits : null;
}

function normName(name?: string | null): string | null {
  if (!name) return null;
  return name.trim().toLowerCase().replace(/\s+/g, " ") || null;
}

/**
 * Detect probable duplicate customers within an import batch.
 * Groups by email, external ID, phone, or name+phone composite.
 */
export function detectDuplicates(
  rows: TransformedRow[],
  defaultResolution: DuplicateResolution = "keep_first",
): DuplicateGroup[] {
  const validRows = rows.filter((r) => !r.issues.some((i) => i.severity === "error"));
  const groups: DuplicateGroup[] = [];
  const claimed = new Set<number>();

  type Bucket = Map<string, TransformedRow[]>;

  function collect(bucket: Bucket, key: string | null, row: TransformedRow) {
    if (!key) return;
    const list = bucket.get(key) ?? [];
    list.push(row);
    bucket.set(key, list);
  }

  const byEmail: Bucket = new Map();
  const byExternal: Bucket = new Map();
  const byPhone: Bucket = new Map();
  const byComposite: Bucket = new Map();

  for (const row of validRows) {
    collect(byEmail, normEmail(row.customer.email), row);
    collect(byExternal, row.customer.externalId?.trim() || null, row);
    collect(byPhone, normPhone(row.customer.phone), row);
    const name = normName(row.customer.fullName);
    const phone = normPhone(row.customer.phone);
    if (name && phone) collect(byComposite, `${name}|${phone}`, row);
  }

  function addGroups(
    bucket: Bucket,
    reason: string,
    confidence: number,
  ) {
    for (const [, members] of bucket) {
      // Unique customers by identity within the signal
      const uniqueIndexes = Array.from(new Set(members.map((m) => m.rowIndex)));
      if (uniqueIndexes.length < 2) continue;

      // Skip if all already claimed into a higher-confidence group
      if (uniqueIndexes.every((i) => claimed.has(i))) continue;

      const selected = members.filter((m) => !claimed.has(m.rowIndex) || uniqueIndexes.includes(m.rowIndex));
      const deduped = Array.from(
        new Map(selected.map((m) => [m.rowIndex, m])).values(),
      );
      if (deduped.length < 2) continue;

      for (const m of deduped) claimed.add(m.rowIndex);

      groups.push({
        id: createId("dup"),
        reason,
        confidence,
        resolution: defaultResolution,
        members: deduped.map((m) => ({
          rowIndex: m.rowIndex,
          fullName: m.customer.fullName,
          email: m.customer.email,
          phone: m.customer.phone,
          externalId: m.customer.externalId,
          orderedAt: m.order.orderedAt,
        })),
      });
    }
  }

  addGroups(byEmail, "Normalized email match", 0.97);
  addGroups(byExternal, "External ID match", 0.95);
  addGroups(byPhone, "Normalized phone match", 0.85);
  addGroups(byComposite, "Name + phone composite match", 0.8);

  return groups;
}

/** Decide which row indexes should be skipped as duplicate customers. */
export function resolveDuplicateSkips(groups: DuplicateGroup[]): Set<number> {
  const skip = new Set<number>();

  for (const group of groups) {
    const members = [...group.members].sort((a, b) => a.rowIndex - b.rowIndex);
    if (members.length < 2) continue;

    if (group.resolution === "skip") {
      for (const m of members) skip.add(m.rowIndex);
      continue;
    }

    if (group.resolution === "keep_latest") {
      const sorted = [...members].sort((a, b) => {
        const da = a.orderedAt ? Date.parse(a.orderedAt) : 0;
        const db = b.orderedAt ? Date.parse(b.orderedAt) : 0;
        return db - da || b.rowIndex - a.rowIndex;
      });
      for (const m of sorted.slice(1)) skip.add(m.rowIndex);
      continue;
    }

    // keep_first and merge (merge treated as keep first identity, still import orders)
    for (const m of members.slice(1)) skip.add(m.rowIndex);
  }

  return skip;
}
