# DataPilot

**Messy Data → Operational Application**

DataPilot turns inconsistent CSV, Excel, and JSON exports into validated, deduplicated, searchable operational datasets.

It is a Forward Deployed Engineering–oriented portfolio project: given a customer's messy file and an operational target model, build a reliable path from raw rows to a usable workspace—not a one-shot CSV importer.

---

## The Problem

Customer data rarely arrives clean. Field names vary, values are malformed, and identity is ambiguous:

```text
customer_email  →  customer.email
cust_name       →  customer.fullName
purchase_amt    →  order.total
```

Typical files also contain:

- inconsistent schemas and naming conventions
- malformed emails, dates, and amounts
- mixed currencies and number formats
- duplicate customers and transactions
- missing required fields
- unreliable external identifiers

Parsing a file is not enough. Operators need profiling, mapping, transformation, validation, deduplication, controlled import, and an operational view of what landed.

---

## What DataPilot Does

DataPilot runs the full onboarding lifecycle:

```text
Upload → Profile → Infer → Map → Transform → Validate → Deduplicate → Import → Operate
```

```mermaid
flowchart LR
    A[Upload] --> B[Parse]
    B --> C[Profile]
    C --> D[Infer]
    D --> E[Map]
    E --> F[Transform]
    F --> G[Validate]
    G --> H[Deduplicate]
    H --> I[Batch Import]
    I --> J[Operational Workspace]
```

After import, records are searchable customers and orders with analytics and lightweight workflow segments—not a dump of transformed CSV.

---

## Demo Workflow

```text
Upload messy dataset
→ Inspect inferred schema
→ Review / approve mappings
→ Preview transformations
→ Validate rows
→ Resolve duplicates
→ Confirm import plan
→ Watch batched processing
→ Explore customers, orders, analytics, workflows
```

Synthetic demo datasets are included under `demo-data/` (small ~40 rows for inspection; medium ~2,500 rows for batch progress). You can also load them from **New Import** in the UI.

---

## Key Features

| Area | Capabilities |
|------|----------------|
| Ingestion | CSV / XLSX / JSON, content sniffing, size and parseability checks |
| Profiling | Types, null %, uniqueness, samples, semantic hints |
| Mapping | Visual source→canonical mapping, transform pipelines, preview |
| Suggestions | Deterministic Smart Mapping Suggestions behind `MappingSuggestionProvider` |
| Quality | Validation with row-level context, duplicate groups and resolutions |
| Import | Import plan, in-process batched jobs, progress, audit events |
| Reliability | Customer upserts, order fingerprints, rejected-row export |
| Workspace | Customers, orders, search/filters, analytics, workflow segments |

Suggestions never silently write operational data. Human approval is required before import.

---

## Architecture

```text
Next.js App Router (UI + API)
        │
        ▼
Pipeline modules
  parse → profile → map → transform → validate → dedupe → import
        │
        ▼
In-process job queue (batched transactional writes)
        │
        ▼
Local SQLite via sql.js  +  filesystem uploads
        │
        ▼
Operational workspace (customers, orders, analytics, workflows)
```

**Persistence:** the schema is relational and production-oriented (imports, jobs, batches, customers, orders, audit, workflows, unique indexes). The portfolio build uses **sql.js** so the app runs after `npm install` with no hosted database or native SQLite toolchain. This is not a claim that PostgreSQL is running locally.

**Jobs:** imports are queued and processed in batches in-process so progress is observable without Redis.

**Mapping AI boundary:** `MappingSuggestionProvider` returns structured suggestions. The default implementation is a local heuristic engine. A future LLM provider can implement the same interface without coupling the pipeline to a vendor.

---

## Data Pipeline

1. **Parse** — detect format from name, MIME, and content; reject empty/malformed inputs with useful errors  
2. **Profile / infer** — column statistics and semantic hints  
3. **Map** — source fields → canonical `customer.*` / `order.*` with explicit transforms  
4. **Transform** — ordered primitives (`trim`, `normalize_email`, `currency_to_decimal`, `parse_date`, …)  
5. **Validate** — required fields, formats, ranges; aggregate ready / warning / invalid counts  
6. **Deduplicate** — email, external ID, phone, name+phone; keep first / latest / skip / merge  
7. **Import** — batched writes with job state (`QUEUED` → `PROCESSING` → `COMPLETED` / `FAILED`)  
8. **Operate** — explore and segment imported data  

---

## Smart Mapping

No external AI API is required.

DataPilot generates **Smart Mapping Suggestions** with deterministic heuristics (aliases, type compatibility, name similarity). Results use the same structured contract a future LLM provider would return (`source`, `target`, `confidence`, `reason`, optional transform).

The UI labels these as local heuristic suggestions. Operators review and approve mappings before validation and import.

---

## Reliability

- **Batching** — bounded work units, visible progress, smaller failure domains  
- **Idempotency** — order fingerprints and external ID uniqueness; customer upsert on normalized email / external ID  
- **Validation before persistence** — invalid rows become rejected records with context  
- **Observable jobs** — batch status, audit events, import detail and rejected-row export  

---

## Operational Workspace

ETL alone is not the product. After a successful import:

- **Customers** — search, status / LTV / email filters, detail with related orders and provenance  
- **Orders** — search/filter with navigation to customers  
- **Analytics** — counts, revenue, status mix, orders over time, quality rates from real imports  
- **Workflows** — saved segments (e.g. high value, recent buyers, missing email)  

---

## Tech Stack

| Layer | Choice |
|-------|--------|
| App | Next.js 15 (App Router), React 19, TypeScript |
| UI | Tailwind CSS, Recharts, Lucide |
| Parsing | Papa Parse, SheetJS (`xlsx`) |
| Validation | Zod |
| Persistence | sql.js (SQLite WASM) |
| Tests | Vitest |

---

## Project Structure

```text
datapilot/
├── demo-data/              # Synthetic messy CSV/JSON demos
├── scripts/                # DB setup + demo generators
├── src/
│   ├── app/                # Routes + API handlers
│   ├── components/         # Shell, tables, import stepper, UI
│   └── lib/
│       ├── ai/             # MappingSuggestionProvider (heuristic)
│       ├── db/             # sql.js client + schema
│       ├── ops/            # Customers, orders, analytics, workflows
│       └── pipeline/       # Parse → import + job queue
└── tests/                  # Unit + integration coverage
```

---

## Getting Started

```bash
npm install
npm run demo:generate
npm run db:setup
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

No external services or API keys are required. Optional overrides are documented in `.env.example`.

| Script | Purpose |
|--------|---------|
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build and serve |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript (`tsc --noEmit`) |
| `npm test` | Vitest |
| `npm run db:setup` | Initialize local database + default workflows |
| `npm run demo:generate` | Regenerate demo datasets |

---

## Demo

1. **New Import** → **Small messy CSV**  
2. Inspect column profiles  
3. Open mapping → review heuristic suggestions → approve  
4. Validate → resolve duplicates → confirm import  
5. Watch batches complete  
6. Browse **Customers**, **Orders**, **Dashboard**, **Workflows**  

Use the **medium** demo when you want longer batch progress (~2,500 rows).

---

## Testing

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

Coverage focuses on parse failure modes, profiling, heuristic suggestions, transforms, validation, fingerprints, duplicate resolution, and an upload→map→validate→import integration path.

---

## Engineering Decisions

### Local-first infrastructure

The portfolio build must clone-and-run. sql.js and an in-process queue preserve relational modeling and batch semantics without Docker, cloud accounts, or native compile steps.

### Deterministic mapping suggestions

Heuristics keep demos reliable and offline. The provider interface keeps a clean path to LLM-backed suggestions later, without making the pipeline depend on a vendor.

### Batch processing

Large imports should not hinge on a single open HTTP request. Batches give progress, bounded transactions, and clearer failure units.

### Idempotency

Retries and re-imports should not blindly duplicate orders. Fingerprints and unique constraints encode that intent.

### Operationalization after ETL

A credible FDE deliverable ends in something operators can search and act on—not only a transformed file.

---

## Production Evolution

| Local today | Production direction |
|-------------|----------------------|
| sql.js SQLite file | PostgreSQL |
| In-process queue | Redis / BullMQ (or managed queue) + workers |
| `data/uploads` | Object storage (S3-compatible) |
| Heuristic `MappingSuggestionProvider` | Optional LLM provider behind the same interface |
| Single process | Independently scalable API and workers |

These are adaptation paths, not current dependencies.

---

## Known Limitations

- Single-process job worker (not distributed)  
- sql.js is intended for local / demo usage, not high-concurrency multi-writer production  
- Ambiguous DMY/MDY dates prefer MDY when both day and month are ≤ 12  
- No authentication (intentionally out of scope)  
- Excel imports use the first worksheet only  
- Soft cap of 50,000 parsed rows per upload  

---

## License

MIT © thefuadabdullah
