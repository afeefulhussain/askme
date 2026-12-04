import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export function sanitizeSupabaseUrl(raw?: string): string {
  if (!raw) return "";
  return raw
    .replace(/[\r\n\t]/g, "")
    .trim()
    .replace(/^[\["'`<\s]+|[\]"'`>\s]+$/g, "")
    .replace(/\/+$/, "");
}

function sanitizeEnvSecret(raw?: string): string {
  if (!raw) return "";
  return raw
    .replace(/[\r\n\t]/g, "")
    .trim()
    .replace(/^["'`]+|["'`]+$/g, "");
}

export function isSupabaseConfigured(): boolean {
  return Boolean(
    sanitizeSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL) &&
      sanitizeEnvSecret(process.env.SUPABASE_SERVICE_ROLE_KEY)
  );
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
    "id,slug,title,category,event_date,event_time,location,is_virtual,wing_id,capacity,attendee_count,submitted_by,poster_image,gallery_urls,external_registration_url,schedule,speaker,description,curriculum,registration_url,status",
  EVENT_RSVP:
    "id,event_slug,event_title,name,email,university,member_id,created_at",
  APPLICATION:
    "id,name,email,roll_number,department,university,role_type,preferred_wing,github_username,linkedin,avatar_url,skills_input,statement,status,assigned_role,generated_member_id,generated_username,submitted_at,reviewed_at",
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
let cachedAnonClient: SupabaseClient | null = null;

/**
 * Reuses pooled HTTP / PostgREST connections across serverless/Worker invocations.
 */
export function getSupabaseAdmin(): SupabaseClient | null {
  const url = sanitizeSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const serviceKey = sanitizeEnvSecret(process.env.SUPABASE_SERVICE_ROLE_KEY);
  if (!url || !serviceKey) return null;

  if (!cachedAdminClient) {
    cachedAdminClient = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      db: { schema: "public" },
      global: {
        fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }),
        headers: { "x-application-name": "axon-askme-cloudflare" },
      },
    });
  }
  return cachedAdminClient;
}

export function getSupabaseAnon(): SupabaseClient | null {
  const url = sanitizeSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const anonKey = sanitizeEnvSecret(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  if (!url || !anonKey) return null;

  if (!cachedAnonClient) {
    cachedAnonClient = createClient(url, anonKey, {
      auth: { persistSession: false },
      db: { schema: "public" },
      global: {
        fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }),
      },
    });
  }
  return cachedAnonClient;
}
