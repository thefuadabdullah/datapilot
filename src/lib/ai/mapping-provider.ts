import { CANONICAL_FIELDS, DEFAULT_TRANSFORMS } from "../canonical";
import type { DatasetProfile, FieldMapping, MappingSuggestion, TransformOp } from "../types";
import { normalizeName } from "../pipeline/profile";

export interface MappingSuggestionProvider {
  readonly name: string;
  suggest(profile: DatasetProfile): Promise<MappingSuggestion[]>;
}

const TARGET_ALIASES: Record<string, string[]> = {
  "customer.email": ["email", "customer_email", "cust_email", "email_address", "e_mail", "mail"],
  "customer.fullName": [
    "name",
    "full_name",
    "cust_name",
    "customer_name",
    "client_name",
    "contact_name",
  ],
  "customer.phone": ["phone", "mobile", "cell", "telephone", "phone_number", "cust_phone"],
  "customer.company": ["company", "organization", "org", "business", "company_name"],
  "customer.externalId": [
    "customer_id",
    "cust_id",
    "client_id",
    "external_id",
    "id",
    "customerid",
  ],
  "customer.status": ["status", "customer_status", "account_status", "cust_status"],
  "order.total": [
    "purchase_amt",
    "purchase_amount",
    "amount",
    "total",
    "order_total",
    "order_value",
    "total_paid",
    "price",
  ],
  "order.orderedAt": [
    "purchase_date",
    "order_date",
    "bought_at",
    "ordered_at",
    "date",
    "order_time",
  ],
  "order.externalId": [
    "order_id",
    "order_num",
    "order_number",
    "txn_id",
    "transaction_id",
    "invoice_id",
  ],
  "order.currency": ["currency", "curr", "ccy"],
  "order.status": ["order_status", "payment_status", "fulfillment_status"],
};

function diceCoefficient(a: string, b: string): number {
  if (!a.length || !b.length) return 0;
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return a === b ? 1 : 0;
  const bigrams = new Map<string, number>();
  for (let i = 0; i < a.length - 1; i++) {
    const bg = a.slice(i, i + 2);
    bigrams.set(bg, (bigrams.get(bg) ?? 0) + 1);
  }
  let intersection = 0;
  for (let i = 0; i < b.length - 1; i++) {
    const bg = b.slice(i, i + 2);
    const count = bigrams.get(bg) ?? 0;
    if (count > 0) {
      intersection += 1;
      bigrams.set(bg, count - 1);
    }
  }
  return (2 * intersection) / (a.length - 1 + (b.length - 1));
}

function scoreSourceToTarget(
  sourceName: string,
  target: string,
  inferredType: string,
  semanticHint: string,
): { score: number; reason: string; transformation?: TransformOp } {
  const norm = normalizeName(sourceName);
  const aliases = TARGET_ALIASES[target] ?? [];
  let score = 0;
  const reasons: string[] = [];

  if (semanticHint === target) {
    profileBoost(0.45, `Semantic profile suggests ${target}`);
  }

  function profileBoost(amount: number, reason: string) {
    score += amount;
    reasons.push(reason);
  }

  if (aliases.includes(norm)) {
    profileBoost(0.5, `Field name "${sourceName}" matches known alias for ${target}`);
  } else {
    let bestAlias = 0;
    for (const alias of aliases) {
      bestAlias = Math.max(bestAlias, diceCoefficient(norm, alias));
    }
    const targetTail = target.split(".")[1] ?? target;
    bestAlias = Math.max(bestAlias, diceCoefficient(norm, normalizeName(targetTail)));
    if (bestAlias >= 0.55) {
      profileBoost(bestAlias * 0.4, `Field name similarity to ${target}`);
    }
  }

  const field = CANONICAL_FIELDS.find((f) => f.key === target);
  if (field) {
    if (
      (field.type === "email" && inferredType === "email") ||
      (field.type === "currency" && (inferredType === "currency" || inferredType === "number")) ||
      (field.type === "date" && inferredType === "date") ||
      (field.type === "phone" && inferredType === "phone") ||
      (field.type === "string" && inferredType === "string")
    ) {
      profileBoost(0.2, `Inferred type "${inferredType}" is compatible with ${field.type}`);
    }
  }

  const transforms = DEFAULT_TRANSFORMS[target];
  const transformation = transforms?.[transforms.length - 1];

  score = Math.min(0.99, score);
  return {
    score,
    reason: reasons.join("; ") || "Low-confidence heuristic match",
    transformation,
  };
}

/** Deterministic local suggestion engine — no external LLM required. */
export class HeuristicMappingProvider implements MappingSuggestionProvider {
  readonly name = "heuristic";

  async suggest(profile: DatasetProfile): Promise<MappingSuggestion[]> {
    const usedTargets = new Set<string>();
    const suggestions: MappingSuggestion[] = [];

    const candidates: Array<{
      source: string;
      target: string;
      confidence: number;
      reason: string;
      transformation?: TransformOp;
    }> = [];

    for (const col of profile.columns) {
      for (const field of CANONICAL_FIELDS) {
        const { score, reason, transformation } = scoreSourceToTarget(
          col.name,
          field.key,
          col.inferredType,
          col.semanticHint,
        );
        if (score >= 0.35) {
          candidates.push({
            source: col.name,
            target: field.key,
            confidence: Number(score.toFixed(2)),
            reason,
            transformation,
          });
        }
      }
    }

    candidates.sort((a, b) => b.confidence - a.confidence);

    const usedSources = new Set<string>();
    for (const c of candidates) {
      if (usedSources.has(c.source) || usedTargets.has(c.target)) continue;
      usedSources.add(c.source);
      usedTargets.add(c.target);
      suggestions.push({
        source: c.source,
        target: c.target,
        confidence: c.confidence,
        reason: c.reason,
        transformation: c.transformation,
        provider: "heuristic",
      });
    }

    return suggestions;
  }
}

let activeProvider: MappingSuggestionProvider = new HeuristicMappingProvider();

export function getMappingSuggestionProvider(): MappingSuggestionProvider {
  return activeProvider;
}

export function setMappingSuggestionProvider(provider: MappingSuggestionProvider): void {
  activeProvider = provider;
}

export function suggestionsToMappings(suggestions: MappingSuggestion[]): FieldMapping[] {
  return suggestions.map((s) => ({
    sourceField: s.source,
    targetField: s.target,
    transforms: DEFAULT_TRANSFORMS[s.target] ?? (s.transformation ? [s.transformation] : ["trim"]),
    approved: false,
  }));
}

export function buildInitialMappings(
  profile: DatasetProfile,
  suggestions: MappingSuggestion[],
): FieldMapping[] {
  const bySource = new Map(suggestions.map((s) => [s.source, s]));
  return profile.columns.map((col) => {
    const suggestion = bySource.get(col.name);
    if (suggestion) {
      return {
        sourceField: col.name,
        targetField: suggestion.target,
        transforms:
          DEFAULT_TRANSFORMS[suggestion.target] ??
          (suggestion.transformation ? [suggestion.transformation] : ["trim"]),
        approved: false,
      };
    }
    return {
      sourceField: col.name,
      targetField: null,
      transforms: ["trim", "empty_to_null"],
      approved: false,
    };
  });
}
