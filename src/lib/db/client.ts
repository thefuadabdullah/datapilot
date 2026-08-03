import initSqlJs, { type Database, type SqlJsStatic } from "sql.js";
import fs from "fs";
import path from "path";
import { SCHEMA_SQL } from "./schema";

let SQL: SqlJsStatic | null = null;
let db: Database | null = null;
let persistTimer: ReturnType<typeof setTimeout> | null = null;
let activeDbPath: string | null = null;

export function getDbPath(): string {
  if (process.env.DATABASE_PATH) return path.resolve(process.env.DATABASE_PATH);
  return path.join(process.cwd(), "data", "datapilot.db");
}

export function getUploadDir(): string {
  if (process.env.UPLOAD_DIR) return path.resolve(process.env.UPLOAD_DIR);
  return path.join(process.cwd(), "data", "uploads");
}

export function ensureDirs(): void {
  const dbPath = getDbPath();
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  fs.mkdirSync(getUploadDir(), { recursive: true });
}

async function loadSqlJs(): Promise<SqlJsStatic> {
  if (SQL) return SQL;
  SQL = await initSqlJs({
    locateFile: (file) => path.join(process.cwd(), "node_modules", "sql.js", "dist", file),
  });
  return SQL;
}

function persist(): void {
  if (!db || !activeDbPath) return;
  const data = db.export();
  const buffer = Buffer.from(data);
  fs.writeFileSync(activeDbPath, buffer);
}

function schedulePersist(): void {
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    try {
      persist();
    } catch (err) {
      console.error("[datapilot] failed to persist database", err);
    }
  }, 50);
}

export async function getDb(): Promise<Database> {
  const dbPath = getDbPath();
  if (db && activeDbPath === dbPath) return db;

  if (db) {
    db.close();
    db = null;
  }

  ensureDirs();
  const sql = await loadSqlJs();
  activeDbPath = dbPath;

  if (fs.existsSync(dbPath)) {
    const fileBuffer = fs.readFileSync(dbPath);
    db = new sql.Database(fileBuffer);
  } else {
    db = new sql.Database();
  }

  db.run("PRAGMA foreign_keys = ON;");
  db.exec(SCHEMA_SQL);
  persist();
  return db;
}

export type SqlParam = string | number | null | Uint8Array;

export async function run(sql: string, params: SqlParam[] = []): Promise<void> {
  const database = await getDb();
  database.run(sql, params);
  schedulePersist();
}

export async function get<T = Record<string, unknown>>(
  sql: string,
  params: SqlParam[] = [],
): Promise<T | null> {
  const database = await getDb();
  const stmt = database.prepare(sql);
  stmt.bind(params);
  const row = stmt.step() ? (stmt.getAsObject() as T) : null;
  stmt.free();
  return row;
}

export async function all<T = Record<string, unknown>>(
  sql: string,
  params: SqlParam[] = [],
): Promise<T[]> {
  const database = await getDb();
  const stmt = database.prepare(sql);
  stmt.bind(params);
  const rows: T[] = [];
  while (stmt.step()) {
    rows.push(stmt.getAsObject() as T);
  }
  stmt.free();
  return rows;
}

/** Run multiple statements in a single atomic transaction. */
export async function withTransaction<T>(fn: (tx: TransactionApi) => Promise<T> | T): Promise<T> {
  const database = await getDb();
  database.run("BEGIN IMMEDIATE;");
  const tx: TransactionApi = {
    run(sql: string, params: SqlParam[] = []) {
      database.run(sql, params);
    },
    get<R = Record<string, unknown>>(sql: string, params: SqlParam[] = []) {
      const stmt = database.prepare(sql);
      stmt.bind(params);
      const row = stmt.step() ? (stmt.getAsObject() as R) : null;
      stmt.free();
      return row;
    },
    all<R = Record<string, unknown>>(sql: string, params: SqlParam[] = []) {
      const stmt = database.prepare(sql);
      stmt.bind(params);
      const rows: R[] = [];
      while (stmt.step()) {
        rows.push(stmt.getAsObject() as R);
      }
      stmt.free();
      return rows;
    },
  };

  try {
    const result = await fn(tx);
    database.run("COMMIT;");
    schedulePersist();
    return result;
  } catch (err) {
    try {
      database.run("ROLLBACK;");
    } catch {
      // ignore rollback errors
    }
    throw err;
  }
}

export interface TransactionApi {
  run(sql: string, params?: SqlParam[]): void;
  get<T = Record<string, unknown>>(sql: string, params?: SqlParam[]): T | null;
  all<T = Record<string, unknown>>(sql: string, params?: SqlParam[]): T[];
}

/** Reset singleton — used by tests when pointing at an isolated DB file. */
export async function resetDbForTests(): Promise<void> {
  if (db) {
    db.close();
    db = null;
  }
  activeDbPath = null;
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
}

export async function forcePersist(): Promise<void> {
  await getDb();
  persist();
}
