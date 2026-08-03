/** SQL schema mirroring the intended PostgreSQL production model. */

export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS imports (
  id TEXT PRIMARY KEY,
  file_name TEXT NOT NULL,
  original_name TEXT NOT NULL,
  mime_type TEXT,
  file_size INTEGER NOT NULL,
  detected_format TEXT,
  status TEXT NOT NULL,
  row_count INTEGER DEFAULT 0,
  column_count INTEGER DEFAULT 0,
  storage_path TEXT NOT NULL,
  profile_json TEXT,
  mappings_json TEXT,
  suggestions_json TEXT,
  validation_json TEXT,
  duplicates_json TEXT,
  plan_json TEXT,
  duplicate_resolution TEXT DEFAULT 'keep_first',
  error_message TEXT,
  processed_rows INTEGER DEFAULT 0,
  valid_rows INTEGER DEFAULT 0,
  rejected_rows INTEGER DEFAULT 0,
  duplicate_rows INTEGER DEFAULT 0,
  warning_rows INTEGER DEFAULT 0,
  customers_created INTEGER DEFAULT 0,
  orders_created INTEGER DEFAULT 0,
  started_at TEXT,
  completed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS source_rows (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  import_id TEXT NOT NULL,
  row_index INTEGER NOT NULL,
  raw_json TEXT NOT NULL,
  UNIQUE(import_id, row_index),
  FOREIGN KEY(import_id) REFERENCES imports(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  import_id TEXT NOT NULL,
  status TEXT NOT NULL,
  total_batches INTEGER DEFAULT 0,
  completed_batches INTEGER DEFAULT 0,
  current_batch INTEGER DEFAULT 0,
  attempts INTEGER DEFAULT 0,
  max_attempts INTEGER DEFAULT 3,
  last_error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  started_at TEXT,
  completed_at TEXT,
  FOREIGN KEY(import_id) REFERENCES imports(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS job_batches (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL,
  import_id TEXT NOT NULL,
  batch_index INTEGER NOT NULL,
  status TEXT NOT NULL,
  start_row INTEGER NOT NULL,
  end_row INTEGER NOT NULL,
  processed INTEGER DEFAULT 0,
  rejected INTEGER DEFAULT 0,
  error_message TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(job_id, batch_index),
  FOREIGN KEY(job_id) REFERENCES jobs(id) ON DELETE CASCADE,
  FOREIGN KEY(import_id) REFERENCES imports(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS rejected_records (
  id TEXT PRIMARY KEY,
  import_id TEXT NOT NULL,
  job_id TEXT,
  row_index INTEGER NOT NULL,
  raw_json TEXT NOT NULL,
  transformed_json TEXT,
  errors_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY(import_id) REFERENCES imports(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  external_id TEXT,
  full_name TEXT NOT NULL,
  email TEXT,
  email_normalized TEXT,
  phone TEXT,
  phone_normalized TEXT,
  company TEXT,
  status TEXT NOT NULL DEFAULT 'unknown',
  lifetime_value REAL NOT NULL DEFAULT 0,
  order_count INTEGER NOT NULL DEFAULT 0,
  last_order_at TEXT,
  import_id TEXT,
  source_row INTEGER,
  fingerprint TEXT,
  metadata_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_customers_email_norm
  ON customers(email_normalized)
  WHERE email_normalized IS NOT NULL AND email_normalized != '';

CREATE UNIQUE INDEX IF NOT EXISTS idx_customers_external
  ON customers(external_id)
  WHERE external_id IS NOT NULL AND external_id != '';

CREATE INDEX IF NOT EXISTS idx_customers_name ON customers(full_name);
CREATE INDEX IF NOT EXISTS idx_customers_status ON customers(status);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  external_id TEXT,
  customer_id TEXT NOT NULL,
  total REAL NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  status TEXT NOT NULL DEFAULT 'unknown',
  ordered_at TEXT,
  import_id TEXT,
  source_row INTEGER,
  fingerprint TEXT,
  metadata_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY(customer_id) REFERENCES customers(id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_fingerprint
  ON orders(fingerprint)
  WHERE fingerprint IS NOT NULL AND fingerprint != '';

CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_external
  ON orders(external_id)
  WHERE external_id IS NOT NULL AND external_id != '';

CREATE INDEX IF NOT EXISTS idx_orders_customer ON orders(customer_id);
CREATE INDEX IF NOT EXISTS idx_orders_ordered_at ON orders(ordered_at);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);

CREATE TABLE IF NOT EXISTS workflows (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  conditions_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_events (
  id TEXT PRIMARY KEY,
  import_id TEXT,
  type TEXT NOT NULL,
  message TEXT NOT NULL,
  meta_json TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_import ON audit_events(import_id);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_events(created_at);
CREATE INDEX IF NOT EXISTS idx_source_rows_import ON source_rows(import_id);
CREATE INDEX IF NOT EXISTS idx_jobs_import ON jobs(import_id);
CREATE INDEX IF NOT EXISTS idx_rejected_import ON rejected_records(import_id);
`;
