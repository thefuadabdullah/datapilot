import { PageHeader, Panel } from "@/components/ui/primitives";

export default function SettingsPage() {
  return (
    <div>
      <PageHeader
        title="Settings"
        description="Local runtime configuration. No external services are required."
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Persistence">
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-ink-faint">Database</dt>
              <dd className="font-mono text-xs">SQLite via sql.js (./data/datapilot.db)</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-ink-faint">Uploads</dt>
              <dd className="font-mono text-xs">./data/uploads</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-ink-faint">Batch size</dt>
              <dd className="font-mono text-xs">{process.env.IMPORT_BATCH_SIZE ?? "100"}</dd>
            </div>
          </dl>
        </Panel>

        <Panel title="Smart mapping">
          <p className="text-sm text-ink-muted">
            Mapping suggestions use a deterministic heuristic provider. The same structured
            contract can later be fulfilled by an LLM provider without changing the pipeline.
          </p>
          <p className="mt-2 text-sm text-ink-muted">
            Active provider: <span className="font-mono text-ink">heuristic</span>
          </p>
        </Panel>

        <Panel title="Production evolution" className="lg:col-span-2">
          <ul className="list-disc space-y-1 pl-5 text-sm text-ink-muted">
            <li>Replace sql.js with PostgreSQL for concurrent multi-user production workloads.</li>
            <li>Move the in-process job queue to Redis/BullMQ or a similar worker system.</li>
            <li>Store uploads in object storage (S3-compatible) instead of local disk.</li>
            <li>Optionally add an LLM MappingSuggestionProvider behind the existing interface.</li>
          </ul>
        </Panel>
      </div>
    </div>
  );
}
