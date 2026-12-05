import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { tryGetCloudflareContext } from "@/lib/cloudflare";

const DEFAULT_SUPABASE_URL = "https://eoetncvrgtihlylattno.supabase.co";

function readRuntimeEnv(key: string): string | undefined {
  const fromProcess = process.env[key];
  if (fromProcess && fromProcess.trim()) {
    return fromProcess;
  }
  const cf = tryGetCloudflareContext();
  const cfEnv = cf?.env as Record<string, unknown> | undefined;
  const fromCf = cfEnv?.[key];
  return typeof fromCf === "string" && fromCf.trim() ? fromCf : fromProcess;
}

function stripWrappingNoise(raw: string): string {
  return raw
    .replace(/\\r|\\n|\\t/gi, "")
    .replace(/[\r\n\t\u200B-\u200D\uFEFF]/g, "")
    .trim()
    .replace(
      /^[\[\(\{"'`<\u201C\u201D\u2018\u2019\s]+|[\]\)\}"'`>\u201C\u201D\u2018\u2019\s]+$/g,
      ""
    );
}

export function sanitizeSupabaseUrl(raw?: string): string {
  if (!raw) return "";
  const cleaned = stripWrappingNoise(raw).replace(
    /^NEXT_PUBLIC_SUPABASE_URL\s*=\s*/i,
    ""
  );
  if (!cleaned) return "";

  // Extract first explicit HTTP(S) origin even from markdown links like [url](url) or wrapped text
  const urlMatch = cleaned.match(
    /https?:\/\/[a-zA-Z0-9.-]+(?::\d+)?(?:\/[^\s\]\)>"'`\\]*)?/i
  );
  let candidate = urlMatch ? urlMatch[0] : cleaned;

  // Support bare *.supabase.co hosts missing https:// prefix
  if (
    !/^https?:\/\//i.test(candidate) &&
    /^[a-z0-9-]+\.supabase\.(co|in|net)\b/i.test(candidate)
  ) {
    candidate = `https://${candidate}`;
  }

  candidate = candidate.replace(/\/+$/, "");

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return "";
    }
    if (!parsed.hostname || !parsed.hostname.includes(".")) {
      return "";
    }
    // Reject dashboard URLs mistakenly supplied as the API URL
    if (parsed.hostname === "supabase.com") {
      return "";
    }
    return parsed.origin;
  } catch {
    return "";
  }
}

export function sanitizeEnvSecret(raw?: string): string {
  if (!raw) return "";
  return stripWrappingNoise(raw);
}

function deriveSupabaseUrlFromJwt(key: string): string {
  const parts = key.split(".");
  if (parts.length !== 3) return "";
  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    const json =
      typeof atob === "function"
        ? atob(padded)
        : Buffer.from(padded, "base64").toString("utf8");
    const payload = JSON.parse(json) as { ref?: string };
    if (
      typeof payload.ref === "string" &&
      /^[a-z0-9]{10,40}$/i.test(payload.ref)
    ) {
      return `https://${payload.ref}.supabase.co`;
    }
  } catch {
    // ignore malformed JWT payload
  }
  return "";
}

export function resolveSupabaseUrl(explicitKey?: string): string {
  const rawUrl = readRuntimeEnv("NEXT_PUBLIC_SUPABASE_URL");
  const normalized = sanitizeSupabaseUrl(rawUrl);
  if (normalized) return normalized;

  const key =
    sanitizeEnvSecret(explicitKey) ||
    sanitizeEnvSecret(readRuntimeEnv("SUPABASE_SERVICE_ROLE_KEY")) ||
    sanitizeEnvSecret(readRuntimeEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY"));

  if (!key) return "";

  const derived = deriveSupabaseUrlFromJwt(key);
  if (derived) return derived;

  // Fallback to canonical project URL only when a key or non-empty malformed URL is set at runtime
  if ((rawUrl && rawUrl.trim().length > 0) || key.length > 0) {
    return sanitizeSupabaseUrl(DEFAULT_SUPABASE_URL);
  }

  return "";
}

export function isSupabaseConfigured(): boolean {
  const serviceKey = sanitizeEnvSecret(
    readRuntimeEnv("SUPABASE_SERVICE_ROLE_KEY")
  );
  if (!serviceKey) return false;
  return Boolean(resolveSupabaseUrl(serviceKey));
}

/**
 * Explicit SQL column projections across all 14+ tables (zero `SELECT *`).
 */
export const DB_PROJECTIONS = {
  USER_WITH_AUTH:
    "id,name,email,username,password_hash,role,status,designation,category,wing_id,wing_name,supervised_wings,reports_to,reports_to_username,portal_responsibilities,feature_permissions,university_chapter,roll_number,department,location,axon_member_id,github_username,avatar_url",
  USER_SAFE:
    "id,name,email,username,role,status,designation,category,wing_id,wing_name,supervised_wings,reports_to,reports_to_username,portal_responsibilities,feature_permissions,university_chapter,roll_number,department,location,axon_member_id,github_username,avatar_url",
  MEMBER_PROFILE:
    "user_id,headline,bio,skills,experience,education,social_links,resume_url,theme_preference,graduation_year,internship_available,is_public,portfolio_views",
  WING:
    "id,slug,name,directorate,code,lead,lead_username,co_lead,co_lead_username,reports_to,reports_to_username,role_summary,tagline,mandate,focus,tools,status,initiatives_count",
  WING_ASSIGNMENT: "id,wing_id,user_id,username,role_title,assigned_at",
  CERTIFICATE:
    "cert_code,recipient_name,member_id,event_or_role,issuer_authority,certificate_type,audit_hash,issue_date,status",
  PROJECT:
    "id,slug,user_id,author,title,summary,architecture,tech_stack,github_repo_url,live_demo_url,cover_image,github_stars,github_forks,primary_language,last_synced_at,wing_id,approval_status",
  BLOG:
    "id,slug,author_id,author,wing_id,title,summary,content_mdx,tags,read_time,published_at,status",
  EVENT:
    "id,slug,title,category,event_date,event_time,location,is_virtual,wing_id,capacity,attendee_count,submitted_by,poster_image,gallery_urls,external_registration_url,schedule,speaker,description,curriculum,registration_url,registration_open,status",
  EVENT_BASE:
    "id,slug,title,category,event_date,event_time,location,is_virtual,wing_id,capacity,attendee_count,submitted_by,poster_image,gallery_urls,external_registration_url,schedule,speaker,description,curriculum,registration_url,status",
  EVENT_RSVP:
    "id,event_slug,event_title,name,email,university,member_id,created_at",
  APPLICATION:
    "id,application_code,name,email,roll_number,whatsapp_number,department,semester_or_role,experience_level,skill_domains,chapter_note,declaration_accepted,university,role_type,preferred_wing,github_username,linkedin,avatar_url,skills_input,statement,status,assigned_role,generated_member_id,generated_username,interview_date,interview_start_time,interview_end_time,interview_venue,interviewer_name,interview_notes,interview_invite_sent_at,submitted_at,created_at,reviewed_at",
  APPLICATION_BASE:
    "id,application_code,name,email,roll_number,department,university,role_type,preferred_wing,github_username,linkedin,avatar_url,skills_input,statement,status,assigned_role,generated_member_id,generated_username,interview_date,interview_start_time,interview_end_time,interview_venue,interviewer_name,interview_notes,interview_invite_sent_at,submitted_at,reviewed_at",
  APPLICATION_WITH_AUTH:
    "id,application_code,password_hash,name,email,roll_number,whatsapp_number,department,semester_or_role,experience_level,skill_domains,chapter_note,declaration_accepted,university,role_type,preferred_wing,github_username,linkedin,avatar_url,skills_input,statement,status,assigned_role,generated_member_id,generated_username,interview_date,interview_start_time,interview_end_time,interview_venue,interviewer_name,interview_notes,interview_invite_sent_at,submitted_at,created_at,reviewed_at",
  APPLICATION_WITH_AUTH_BASE:
    "id,application_code,password_hash,name,email,roll_number,department,university,role_type,preferred_wing,github_username,linkedin,avatar_url,skills_input,statement,status,assigned_role,generated_member_id,generated_username,interview_date,interview_start_time,interview_end_time,interview_venue,interviewer_name,interview_notes,interview_invite_sent_at,submitted_at,reviewed_at",
  ENDORSEMENT:
    "id,recipient_username,director_name,director_role,wing_id,badge_title,note,awarded_at",
  TASK:
    "id,wing_id,title,description,owner_name,owner_role,assigned_by,assigned_by_name,assigned_to,assigned_to_name,status,due_date,created_at,updated_at",
  NOTIFICATION:
    "id,user_id,username,title,message,link,is_read,notification_type,related_task_id,created_at",
  ORG_SETTINGS: "id,top_title,role_titles,updated_at",
  ROLE_HISTORY:
    "id,user_id,username,member_name,previous_role,new_role,previous_designation,new_designation,previous_wing_id,new_wing_id,previous_reports_to,new_reports_to,changed_by,note,changed_at",
  FINANCE: "id,title,wing_id,category,amount_pkr,status,record_date",
  AUDIT_LOG: "id,actor_name,actor_role,action,target,timestamp",
  INQUIRY: "id,name,organization,email,subject,message,created_at",
  OTP_CHALLENGE: "email,code_hash,expires_at,attempts",
  BACKGROUND_JOB:
    "id,job_type,status,summary,processed_count,total_count,last_error,created_at,completed_at",
} as const;

let cachedAdminClient: SupabaseClient | null = null;
let cachedAdminSignature = "";
let cachedAnonClient: SupabaseClient | null = null;
let cachedAnonSignature = "";

/**
 * Reuses pooled HTTP / PostgREST connections across serverless/Worker invocations.
 * Never passes an unvalidated or malformed URL to `createClient`.
 */
export function getSupabaseAdmin(): SupabaseClient | null {
  const serviceKey = sanitizeEnvSecret(
    readRuntimeEnv("SUPABASE_SERVICE_ROLE_KEY")
  );
  if (!serviceKey) return null;

  const url = resolveSupabaseUrl(serviceKey);
  if (!url) return null;

  const sig = `${url}|${serviceKey.slice(-8)}`;
  if (!cachedAdminClient || cachedAdminSignature !== sig) {
    try {
      cachedAdminClient = createClient(url, serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false },
        db: { schema: "public" },
        global: {
          fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }),
          headers: { "x-application-name": "axon-askme-cloudflare" },
        },
      });
      cachedAdminSignature = sig;
    } catch (err) {
      console.error("[AXON SUPABASE INIT ERROR]", err);
      return null;
    }
  }
  return cachedAdminClient;
}

export function getSupabaseAnon(): SupabaseClient | null {
  const anonKey = sanitizeEnvSecret(
    readRuntimeEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY")
  );
  if (!anonKey) return null;

  const url = resolveSupabaseUrl(anonKey);
  if (!url) return null;

  const sig = `${url}|${anonKey.slice(-8)}`;
  if (!cachedAnonClient || cachedAnonSignature !== sig) {
    try {
      cachedAnonClient = createClient(url, anonKey, {
        auth: { persistSession: false },
        db: { schema: "public" },
        global: {
          fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }),
        },
      });
      cachedAnonSignature = sig;
    } catch (err) {
      console.error("[AXON SUPABASE ANON INIT ERROR]", err);
      return null;
    }
  }
  return cachedAnonClient;
}
