import { describe, expect, it, beforeAll } from "vitest";
import fs from "fs";
import path from "path";
import { getDb, forcePersist, resetDbForTests } from "@/lib/db/client";
import { seedDefaultWorkflows, searchCustomers, getAnalytics } from "@/lib/ops/workspace";
import {
  handleUpload,
  generateSuggestions,
  saveMappings,
  runValidation,
  startImport,
} from "@/lib/pipeline/orchestrator";
import { getImport } from "@/lib/pipeline/import-service";
import { sleep } from "@/lib/utils";
import type { FieldMapping } from "@/lib/types";

describe("import integration", () => {
  beforeAll(async () => {
    // Use isolated temp DB for tests
    process.env.DATABASE_PATH = path.join(process.cwd(), "data", "test-datapilot.db");
    process.env.UPLOAD_DIR = path.join(process.cwd(), "data", "test-uploads");
    process.env.IMPORT_BATCH_SIZE = "10";
    await resetDbForTests();
    const dbPath = process.env.DATABASE_PATH;
    if (dbPath && fs.existsSync(dbPath)) fs.unlinkSync(dbPath);
    await getDb();
    await seedDefaultWorkflows();
    await forcePersist();
  });

  it("runs upload → map → validate → import end-to-end", async () => {
    const csv = [
      "cust_id,cust_name,customer_email,purchase_amt,purchase_date,order_id",
      "C-1,Sarah Connor,sarah@example.com,$100.00,2025-01-15,ORD-1",
      "C-2,  JOHN SMITH  ,JOHN@EXAMPLE.COM,$250.50,01/20/2025,ORD-2",
      "C-2,JOHN SMITH,john@example.com,$40.00,2025-02-01,ORD-3",
      "C-3,,bad@@email,$10.00,2025-03-01,ORD-4",
      "C-4,Maria Garcia,maria@example.com,abc,2025-03-02,ORD-5",
    ].join("\n");

    const imp = await handleUpload({
      name: "integration.csv",
      type: "text/csv",
      size: Buffer.byteLength(csv),
      buffer: Buffer.from(csv),
    });

    expect(imp.row_count).toBe(5);
    expect(imp.status).toBe("inspected");

    const { mappings } = await generateSuggestions(imp.id);
    const approved: FieldMapping[] = mappings.map((m) => ({
      ...m,
      approved: Boolean(m.targetField),
    }));

    // Ensure required mappings exist
    const hasName = approved.some((m) => m.targetField === "customer.fullName");
    const hasTotal = approved.some((m) => m.targetField === "order.total");
    expect(hasName && hasTotal).toBe(true);

    await saveMappings(imp.id, approved);
    const validation = await runValidation(imp.id);
    expect(validation.plan.totalRows).toBe(5);
    expect(validation.validation.invalid).toBeGreaterThan(0);

    await startImport(imp.id);

    // Wait for in-process worker
    let final = await getImport(imp.id);
    for (let i = 0; i < 40 && final && !["completed", "failed"].includes(final.status); i++) {
      await sleep(100);
      final = await getImport(imp.id);
    }

    expect(final?.status).toBe("completed");
    expect((final?.customers_created ?? 0) + (final?.orders_created ?? 0)).toBeGreaterThan(0);

    const customers = await searchCustomers({ page: 1, pageSize: 50 });
    expect(customers.total).toBeGreaterThan(0);

    const analytics = await getAnalytics();
    expect(analytics.customers).toBeGreaterThan(0);
    expect(analytics.orders).toBeGreaterThan(0);
  }, 20000);
});
