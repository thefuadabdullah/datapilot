/** Shared domain types for DataPilot */

export type PrimitiveType =
  | "string"
  | "number"
  | "boolean"
  | "date"
  | "email"
  | "phone"
  | "currency"
  | "unknown";

export type SemanticHint =
  | "customer.fullName"
  | "customer.email"
  | "customer.phone"
  | "customer.company"
  | "customer.externalId"
  | "customer.status"
  | "order.externalId"
  | "order.total"
  | "order.currency"
  | "order.status"
  | "order.orderedAt"
  | "unknown";

export type ImportStatus =
  | "uploaded"
  | "parsed"
  | "inspected"
  | "mapped"
  | "validated"
  | "ready"
  | "queued"
  | "processing"
  | "completed"
  | "failed"
  | "cancelled";

export type JobStatus =
  | "PENDING"
  | "QUEUED"
  | "PROCESSING"
  | "COMPLETED"
  | "FAILED"
  | "CANCELLED";

export type CustomerStatus = "active" | "inactive" | "prospect" | "churned" | "unknown";
export type OrderStatus = "pending" | "completed" | "cancelled" | "refunded" | "unknown";

export type DuplicateResolution = "keep_first" | "keep_latest" | "skip" | "merge";

export type TransformOp =
  | "trim"
  | "lowercase"
  | "uppercase"
  | "normalize_whitespace"
  | "empty_to_null"
  | "normalize_email"
  | "normalize_phone"
  | "currency_to_decimal"
  | "parse_date"
  | "normalize_status";

export interface CanonicalField {
  key: string;
  entity: "customer" | "order";
  label: string;
  type: PrimitiveType;
  required: boolean;
  description: string;
}

export interface SourceColumnProfile {
  name: string;
  inferredType: PrimitiveType;
  semanticHint: SemanticHint;
  nullCount: number;
  nullPercent: number;
  uniqueCount: number;
  sampleValues: string[];
  malformedCount: number;
  totalCount: number;
}

export interface DatasetProfile {
  rowCount: number;
  columnCount: number;
  columns: SourceColumnProfile[];
  emptyRowCount: number;
  detectedFormat: "csv" | "xlsx" | "json";
}

export interface FieldMapping {
  sourceField: string;
  targetField: string | null;
  transforms: TransformOp[];
  approved: boolean;
}

export interface MappingSuggestion {
  source: string;
  target: string;
  confidence: number;
  reason: string;
  transformation?: TransformOp;
  provider: "heuristic" | "llm";
}

export interface ValidationIssue {
  rowIndex: number;
  field: string;
  value: unknown;
  code: string;
  message: string;
  severity: "error" | "warning";
}

export interface TransformedRow {
  rowIndex: number;
  raw: Record<string, unknown>;
  customer: Partial<CanonicalCustomerInput>;
  order: Partial<CanonicalOrderInput>;
  issues: ValidationIssue[];
  fingerprint: string;
}

export interface CanonicalCustomerInput {
  externalId?: string | null;
  fullName?: string | null;
  email?: string | null;
  phone?: string | null;
  company?: string | null;
  status?: CustomerStatus;
}

export interface CanonicalOrderInput {
  externalId?: string | null;
  total?: number | null;
  currency?: string | null;
  status?: OrderStatus;
  orderedAt?: string | null;
}

export interface DuplicateMember {
  rowIndex: number;
  fullName?: string | null;
  email?: string | null;
  phone?: string | null;
  externalId?: string | null;
  orderedAt?: string | null;
}

export interface DuplicateGroup {
  id: string;
  reason: string;
  confidence: number;
  members: DuplicateMember[];
  resolution: DuplicateResolution;
}

export interface ImportPlanSummary {
  fileName: string;
  totalRows: number;
  ready: number;
  warnings: number;
  rejected: number;
  duplicates: number;
  estimatedCustomers: number;
  estimatedOrders: number;
}

export interface WorkflowCondition {
  field:
    | "lifetimeValue"
    | "orderCount"
    | "lastOrderAt"
    | "status"
    | "email"
    | "missingEmail";
  operator: "gt" | "gte" | "lt" | "lte" | "eq" | "neq" | "exists" | "missing" | "within_days";
  value?: string | number | boolean;
}

export interface WorkflowDefinition {
  id: string;
  name: string;
  description: string;
  conditions: WorkflowCondition[];
  createdAt: string;
  updatedAt: string;
}

export interface AuditEvent {
  id: string;
  importId?: string | null;
  type: string;
  message: string;
  meta?: Record<string, unknown>;
  createdAt: string;
}
