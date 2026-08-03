import type { CanonicalField } from "./types";

/** Canonical operational schema targets for mapping. */
export const CANONICAL_FIELDS: CanonicalField[] = [
  {
    key: "customer.externalId",
    entity: "customer",
    label: "External ID",
    type: "string",
    required: false,
    description: "Customer identifier from the source system",
  },
  {
    key: "customer.fullName",
    entity: "customer",
    label: "Full Name",
    type: "string",
    required: true,
    description: "Customer display name",
  },
  {
    key: "customer.email",
    entity: "customer",
    label: "Email",
    type: "email",
    required: false,
    description: "Primary email address",
  },
  {
    key: "customer.phone",
    entity: "customer",
    label: "Phone",
    type: "phone",
    required: false,
    description: "Phone number",
  },
  {
    key: "customer.company",
    entity: "customer",
    label: "Company",
    type: "string",
    required: false,
    description: "Company or organization",
  },
  {
    key: "customer.status",
    entity: "customer",
    label: "Status",
    type: "string",
    required: false,
    description: "Lifecycle status",
  },
  {
    key: "order.externalId",
    entity: "order",
    label: "Order External ID",
    type: "string",
    required: false,
    description: "Order identifier from the source system",
  },
  {
    key: "order.total",
    entity: "order",
    label: "Order Total",
    type: "currency",
    required: true,
    description: "Order monetary total",
  },
  {
    key: "order.currency",
    entity: "order",
    label: "Currency",
    type: "string",
    required: false,
    description: "ISO currency code when available",
  },
  {
    key: "order.status",
    entity: "order",
    label: "Order Status",
    type: "string",
    required: false,
    description: "Order fulfillment status",
  },
  {
    key: "order.orderedAt",
    entity: "order",
    label: "Ordered At",
    type: "date",
    required: false,
    description: "Order timestamp",
  },
];

export const CANONICAL_FIELD_MAP = Object.fromEntries(
  CANONICAL_FIELDS.map((f) => [f.key, f]),
);

export const DEFAULT_TRANSFORMS: Record<string, import("./types").TransformOp[]> = {
  "customer.fullName": ["trim", "normalize_whitespace"],
  "customer.email": ["trim", "normalize_email"],
  "customer.phone": ["normalize_phone"],
  "customer.company": ["trim", "normalize_whitespace", "empty_to_null"],
  "customer.status": ["trim", "lowercase", "normalize_status"],
  "customer.externalId": ["trim", "empty_to_null"],
  "order.externalId": ["trim", "empty_to_null"],
  "order.total": ["currency_to_decimal"],
  "order.currency": ["trim", "uppercase"],
  "order.status": ["trim", "lowercase", "normalize_status"],
  "order.orderedAt": ["parse_date"],
};
