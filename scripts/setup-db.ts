#!/usr/bin/env tsx
import { forcePersist, getDb, ensureDirs } from "../src/lib/db/client";
import { seedDefaultWorkflows } from "../src/lib/ops/workspace";

async function main() {
  ensureDirs();
  await getDb();
  await seedDefaultWorkflows();
  await forcePersist();
  console.log("DataPilot database ready.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
