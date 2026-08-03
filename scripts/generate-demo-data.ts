#!/usr/bin/env tsx
/**
 * Generates intentionally messy demo CSV datasets for DataPilot demos.
 */
import fs from "fs";
import path from "path";

const DIR = path.join(process.cwd(), "demo-data");
fs.mkdirSync(DIR, { recursive: true });

const FIRST = [
  "Sarah",
  "John",
  "Maria",
  "James",
  "Aisha",
  "Chen",
  "Omar",
  "Elena",
  "Noah",
  "Priya",
  "Lucas",
  "Fatima",
  "David",
  "Yuki",
  "Sofia",
];
const LAST = [
  "Connor",
  "Smith",
  "Garcia",
  "Johnson",
  "Patel",
  "Wei",
  "Hassan",
  "Rossi",
  "Kim",
  "Nguyen",
  "Brown",
  "Ali",
  "Lee",
  "Martinez",
  "Silva",
];
const COMPANIES = [
  "Cyberdyne",
  "Acme Corp",
  "Northwind",
  "Initech",
  "Globex",
  "Umbrella",
  "Stark Industries",
  "Hooli",
  "",
  "  Contoso  ",
];
const STATUSES = ["active", "ACTIVE", "Inactive", "prospect", "churned", "", "Active "];
const ORDER_STATUSES = ["completed", "COMPLETED", "pending", "cancelled", "refunded", "done", ""];
const CURRENCIES = ["USD", "usd", "EUR", "$", "GBP", ""];

function pick<T>(arr: T[], i: number): T {
  return arr[i % arr.length];
}

function maybe<T>(value: T, blankChance: number, i: number): T | string {
  return (i * 17 + 3) % 100 < blankChance * 100 ? "" : value;
}

function messyEmail(first: string, last: string, i: number): string {
  const base = `${first}.${last}`.toLowerCase();
  const variants = [
    `${base}@example.com`,
    `  ${base.toUpperCase()}@Example.COM `,
    `${base}@@example.com`,
    `${first.toLowerCase()}${i}@example.com`,
    `${base}@`,
    "",
    `${base}@example.com`,
  ];
  return variants[i % variants.length];
}

function messyAmount(i: number): string {
  const base = 25 + ((i * 37) % 2400) + (i % 100) / 100;
  const variants = [
    `$${base.toFixed(2)}`,
    `${base.toFixed(2)}`,
    `$1,${String(100 + (i % 800)).padStart(3, "0")}.${String(i % 100).padStart(2, "0")}`,
    `${(base * 0.9).toFixed(2)} EUR`,
    `${Math.floor(base)}.${String(i % 100).padStart(2, "0")} USD`,
    "abc",
    `-$${((i % 50) + 1).toFixed(2)}`,
    `${Math.floor(base)} ${String(i % 100).padStart(2, "0")}`.replace(" ", ","),
  ];
  // European-ish
  if (i % 11 === 0) return `${Math.floor(base)}.${String(100 + (i % 900))},${String(i % 100).padStart(2, "0")}`;
  return variants[i % variants.length];
}

function messyDate(i: number): string {
  const year = 2024 + (i % 3);
  const month = 1 + (i % 12);
  const day = 1 + (i % 28);
  const variants = [
    `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
    `${String(month).padStart(2, "0")}/${String(day).padStart(2, "0")}/${year}`,
    `${String(day).padStart(2, "0")}-${String(month).padStart(2, "0")}-${year}`,
    `${["January","February","March","April","May","June","July","August","September","October","November","December"][month - 1]} ${day}, ${year}`,
    `${year}/${month}/${day}`,
    "not-a-date",
    `${month}/${day}/${String(year).slice(2)}`,
  ];
  return variants[i % variants.length];
}

function messyPhone(i: number): string {
  const n = 5550000000 + i;
  const s = String(n);
  const variants = [
    `+1 ${s.slice(0, 3)} ${s.slice(3, 6)} ${s.slice(6)}`,
    `(${s.slice(0, 3)}) ${s.slice(3, 6)}-${s.slice(6)}`,
    s,
    `+1${s}`,
    "123",
    "",
  ];
  return variants[i % variants.length];
}

function csvEscape(value: string): string {
  if (/[",\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

function generate(count: number, duplicateEvery: number): string {
  const headers = [
    "cust_id",
    "cust_name",
    "customer_email",
    "phone_number",
    "company",
    "cust_status",
    "order_id",
    "purchase_amt",
    "currency",
    "order_status",
    "purchase_date",
  ];

  const lines = [headers.join(",")];

  for (let i = 0; i < count; i++) {
    const first = pick(FIRST, i);
    const last = pick(LAST, i * 3);
    const isDupe = i > 0 && i % duplicateEvery === 0;
    const sourceIndex = isDupe ? i - duplicateEvery : i;
    const f = pick(FIRST, sourceIndex);
    const l = pick(LAST, sourceIndex * 3);

    const name = isDupe
      ? `  ${f.toUpperCase()} ${l.toUpperCase()} `
      : maybe(`${first} ${last}`, 0.02, i);

    const email = isDupe
      ? messyEmail(f, l, sourceIndex)
      : messyEmail(first, last, i);

    const row = [
      maybe(`C-${1000 + (isDupe ? sourceIndex : i)}`, 0.05, i),
      String(name),
      email,
      messyPhone(isDupe ? sourceIndex : i),
      pick(COMPANIES, i),
      pick(STATUSES, i),
      maybe(`ORD-${5000 + i}`, 0.03, i),
      messyAmount(i),
      pick(CURRENCIES, i),
      pick(ORDER_STATUSES, i),
      messyDate(i),
    ].map((v) => csvEscape(String(v)));

    lines.push(row.join(","));
  }

  // Extra blank-ish trailing noise row intentionally omitted (parser skips empties)
  return lines.join("\n") + "\n";
}

const small = generate(40, 7);
const medium = generate(2500, 41);

fs.writeFileSync(path.join(DIR, "messy-customers-small.csv"), small);
fs.writeFileSync(path.join(DIR, "messy-customers-medium.csv"), medium);

// Also a small JSON demo
const jsonRows = small
  .trim()
  .split("\n")
  .slice(1, 16)
  .map((line) => {
    const cols = line.split(",");
    return {
      cust_id: cols[0],
      cust_name: cols[1]?.replace(/^"|"$/g, ""),
      customer_email: cols[2]?.trim(),
      phone_number: cols[3],
      company: cols[4],
      cust_status: cols[5],
      order_id: cols[6],
      purchase_amt: cols[7],
      currency: cols[8],
      order_status: cols[9],
      purchase_date: cols[10],
    };
  });
fs.writeFileSync(path.join(DIR, "messy-customers-small.json"), JSON.stringify(jsonRows, null, 2));

console.log("Demo datasets written to demo-data/");
console.log("- messy-customers-small.csv (40 rows)");
console.log("- messy-customers-medium.csv (2500 rows)");
console.log("- messy-customers-small.json");
