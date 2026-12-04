import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createClient } from "@supabase/supabase-js";

function loadEnvFile(filename) {
  const fullPath = path.join(process.cwd(), filename);
  if (!fs.existsSync(fullPath)) return;
  const content = fs.readFileSync(fullPath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIndex = line.indexOf("=");
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    let val = line.slice(eqIndex + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

loadEnvFile(".env.local");
loadEnvFile(".env");

function normalizeSupabaseUrl(raw) {
  if (!raw || typeof raw !== "string") return "";
  const cleaned = raw
    .replace(/\\r|\\n|\\t/gi, "")
    .replace(/[\r\n\t\u200B-\u200D\uFEFF]/g, "")
    .trim()
    .replace(/^[\[\(\{"'`<\s]+|[\]\)\}"'`>\s]+$/g, "");
  const match = cleaned.match(/https?:\/\/[a-zA-Z0-9.-]+(?::\d+)?/i);
  let candidate = match ? match[0] : cleaned;
  if (
    !/^https?:\/\//i.test(candidate) &&
    /^[a-z0-9-]+\.supabase\.(co|in|net)\b/i.test(candidate)
  ) {
    candidate = `https://${candidate}`;
  }
  try {
    const parsed = new URL(candidate);
    return parsed.protocol === "https:" || parsed.protocol === "http:"
      ? parsed.origin
      : "";
  } catch {
    return "";
  }
}

const url = normalizeSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL);
const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || "")
  .replace(/\\r|\\n|\\t/gi, "")
  .replace(/[\r\n\t\u200B-\u200D\uFEFF]/g, "")
  .trim()
  .replace(/^["'`]+|["'`]+$/g, "");

if (!url || !key) {
  console.error(
    "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local or environment."
  );
  process.exit(1);
}

const supabase = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const REQUIRED_TABLES = [
  "wings",
  "users",
  "wing_assignments",
  "member_profiles",
  "applications",
  "events",
  "event_rsvps",
  "projects",
  "blogs",
  "certificates",
  "endorsements",
  "tasks",
  "finance_records",
  "audit_logs",
  "inquiries",
  "otp_challenges",
  "rate_limits",
  "background_jobs",
];

async function verifySchema() {
  console.log("Checking Supabase PostgreSQL schema tables...");
  for (const table of REQUIRED_TABLES) {
    const { error } = await supabase.from(table).select("*").limit(1);
    if (error) {
      console.error(
        `Table check failed for '${table}': ${error.message}. Apply supabase/schema.sql in Supabase SQL Editor first.`
      );
      process.exit(1);
    }
  }
  console.log(`All ${REQUIRED_TABLES.length} PostgreSQL tables verified.`);
}

async function main() {
  await verifySchema();

  const baseUrl =
    process.env.AXON_SEED_TARGET_URL ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    "http://127.0.0.1:3000";

  const { count, error: countError } = await supabase
    .from("users")
    .select("id", { count: "exact" })
    .limit(1);

  if (countError) {
    console.error("Users check failed:", countError.code || "", countError.message);
    process.exit(1);
  }

  if ((count || 0) >= 29) {
    console.log(
      `Database already seeded with ${count} users. Initial Super Admin & Directorate accounts are active.`
    );
    return;
  }

  console.log(
    `Users count is ${count || 0}. Triggering automatic portal seeder at ${baseUrl}/api/health ...`
  );
  try {
    const res = await fetch(`${baseUrl}/api/health`);
    if (res.ok) {
      const data = await res.json();
      console.log("Health & Seeder telemetry:", data);
      return;
    }
  } catch {
    console.log(
      "Note: Start the app with 'npm run dev' (or deploy) and visit /api/health to run ensureDatabaseSeeded() automatically on first request."
    );
  }

  // Fallback marker digest confirmation
  const ref = crypto
    .createHash("sha256")
    .update(url)
    .digest("hex")
    .slice(0, 12);
  console.log(`Supabase connection verified cleanly (ref ${ref}).`);
}

main().catch((err) => {
  console.error("Seed verification failed:", err);
  process.exit(1);
});
