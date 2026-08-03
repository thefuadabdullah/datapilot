import { createHash } from "crypto";
import { CANONICAL_FIELD_MAP } from "../canonical";
import type {
  CanonicalCustomerInput,
  CanonicalOrderInput,
  CustomerStatus,
  FieldMapping,
  OrderStatus,
  TransformedRow,
  ValidationIssue,
} from "../types";
import { applyTransformPipeline } from "./transform";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/i;

function isBlank(value: unknown): boolean {
  return value === null || value === undefined || String(value).trim() === "";
}

export function fingerprintRow(customer: CanonicalCustomerInput, order: CanonicalOrderInput): string {
  const basis = [
    (customer.email ?? "").toLowerCase().trim(),
    (customer.externalId ?? "").trim(),
    (customer.phone ?? "").replace(/\D/g, ""),
    (order.externalId ?? "").trim(),
    order.total ?? "",
    order.orderedAt ?? "",
  ].join("|");
  return createHash("sha256").update(basis).digest("hex").slice(0, 24);
}

export function transformRow(
  rowIndex: number,
  raw: Record<string, unknown>,
  mappings: FieldMapping[],
): TransformedRow {
  const issues: ValidationIssue[] = [];
  const customer: CanonicalCustomerInput = {};
  const order: CanonicalOrderInput = {};

  const active = mappings.filter((m) => m.targetField && m.approved !== false);
  // During preview before approval, still apply mappings that have targets
  const effective = mappings.filter((m) => m.targetField);

  for (const mapping of effective.length ? effective : active) {
    if (!mapping.targetField) continue;
    const sourceValue = raw[mapping.sourceField];
    const result = applyTransformPipeline(sourceValue, mapping.transforms);

    if (!result.ok) {
      issues.push({
        rowIndex,
        field: mapping.targetField,
        value: sourceValue,
        code: "TRANSFORM_FAILED",
        message: result.error ?? "Transformation failed",
        severity: "error",
      });
      continue;
    }

    const field = CANONICAL_FIELD_MAP[mapping.targetField];
    assignValue(customer, order, mapping.targetField, result.value);

    if (field?.required && isBlank(result.value)) {
      issues.push({
        rowIndex,
        field: mapping.targetField,
        value: result.value,
        code: "REQUIRED",
        message: `${field.label} is required`,
        severity: "error",
      });
    }

    if (mapping.targetField === "customer.email" && !isBlank(result.value)) {
      if (!EMAIL_RE.test(String(result.value))) {
        issues.push({
          rowIndex,
          field: mapping.targetField,
          value: result.value,
          code: "INVALID_EMAIL",
          message: "Invalid email address",
          severity: "error",
        });
      }
    }

    if (mapping.targetField === "order.total" && result.value !== null && result.value !== undefined) {
      const num = Number(result.value);
      if (Number.isNaN(num)) {
        issues.push({
          rowIndex,
          field: mapping.targetField,
          value: result.value,
          code: "INVALID_NUMBER",
          message: "Order total is not a valid number",
          severity: "error",
        });
      } else if (num < 0) {
        issues.push({
          rowIndex,
          field: mapping.targetField,
          value: result.value,
          code: "NEGATIVE_AMOUNT",
          message: "Order total cannot be negative",
          severity: "error",
        });
      }
    }
  }

  // Required fields overall
  if (isBlank(customer.fullName)) {
    issues.push({
      rowIndex,
      field: "customer.fullName",
      value: customer.fullName ?? null,
      code: "REQUIRED",
      message: "Full Name is required",
      severity: "error",
    });
  }

  if (order.total === null || order.total === undefined || Number.isNaN(Number(order.total))) {
    // Only require order total if any order field was mapped
    const hasOrderMapping = mappings.some((m) => m.targetField?.startsWith("order."));
    if (hasOrderMapping) {
      issues.push({
        rowIndex,
        field: "order.total",
        value: order.total ?? null,
        code: "REQUIRED",
        message: "Order Total is required",
        severity: "error",
      });
    }
  }

  if (!customer.status) customer.status = "unknown";
  if (!order.status) order.status = "unknown";
  if (!order.currency) order.currency = "USD";

  return {
    rowIndex,
    raw,
    customer,
    order,
    issues,
    fingerprint: fingerprintRow(customer, order),
  };
}

function assignValue(
  customer: CanonicalCustomerInput,
  order: CanonicalOrderInput,
  target: string,
  value: unknown,
): void {
  switch (target) {
    case "customer.externalId":
      customer.externalId = value == null ? null : String(value);
      break;
    case "customer.fullName":
      customer.fullName = value == null ? null : String(value);
      break;
    case "customer.email":
      customer.email = value == null ? null : String(value);
      break;
    case "customer.phone":
      customer.phone = value == null ? null : String(value);
      break;
    case "customer.company":
      customer.company = value == null ? null : String(value);
      break;
    case "customer.status":
      customer.status = (value == null ? "unknown" : String(value)) as CustomerStatus;
      break;
    case "order.externalId":
      order.externalId = value == null ? null : String(value);
      break;
    case "order.total":
      order.total = value == null || value === "" ? null : Number(value);
      break;
    case "order.currency":
      order.currency = value == null ? "USD" : String(value);
      break;
    case "order.status":
      order.status = (value == null ? "unknown" : String(value)) as OrderStatus;
      break;
    case "order.orderedAt":
      order.orderedAt = value == null ? null : String(value);
      break;
  }
}

export interface ValidationSummary {
  totalRows: number;
  valid: number;
  warnings: number;
  invalid: number;
  issues: ValidationIssue[];
  rows: TransformedRow[];
}

export function validateDataset(
  rows: Record<string, unknown>[],
  mappings: FieldMapping[],
): ValidationSummary {
  const transformed = rows.map((raw, idx) => transformRow(idx, raw, mappings));
  const issues = transformed.flatMap((r) => r.issues);
  let valid = 0;
  let warnings = 0;
  let invalid = 0;

  for (const row of transformed) {
    const errors = row.issues.filter((i) => i.severity === "error");
    const warns = row.issues.filter((i) => i.severity === "warning");
    if (errors.length > 0) invalid += 1;
    else if (warns.length > 0) {
      warnings += 1;
      valid += 1;
    } else valid += 1;
  }

  return {
    totalRows: rows.length,
    valid,
    warnings,
    invalid,
    issues: issues.slice(0, 500),
    rows: transformed,
  };
}
