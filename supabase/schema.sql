-- AXON Web Portal (askme.pk) — Complete Production PostgreSQL / Supabase Migration Schema
-- Replaces all local/ephemeral storage with persistent PostgreSQL tables, B-tree indexes, RLS & storage buckets.

-- 1. wings (The 11 Specialized Directorates)
CREATE TABLE IF NOT EXISTS public.wings (
  id TEXT PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  directorate TEXT NOT NULL,
  code TEXT NOT NULL,
  lead TEXT NOT NULL,
  lead_username TEXT NOT NULL,
  co_lead TEXT NOT NULL,
  co_lead_username TEXT NOT NULL,
  reports_to TEXT NOT NULL,
  reports_to_username TEXT NOT NULL,
  role_summary TEXT NOT NULL,
  tagline TEXT NOT NULL,
  mandate TEXT NOT NULL,
  focus TEXT[] NOT NULL DEFAULT '{}',
  tools TEXT[] NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'Active',
  initiatives_count INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. users (29 Master Charter Members + Inducted Members)
CREATE TABLE IF NOT EXISTS public.users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'PENDING_APPLICANT',
  status TEXT NOT NULL DEFAULT 'pending',
  designation TEXT NOT NULL DEFAULT 'Member',
  category TEXT NOT NULL DEFAULT 'Member',
  wing_id TEXT NOT NULL,
  wing_name TEXT NOT NULL,
  supervised_wings TEXT[] NOT NULL DEFAULT '{}',
  reports_to TEXT,
  portal_responsibilities TEXT,
  reports_to_username TEXT,
  feature_permissions JSONB NOT NULL DEFAULT '{}'::jsonb,
  university_chapter TEXT NOT NULL DEFAULT 'IMAC, UET Lahore',
  roll_number TEXT,
  department TEXT,
  location TEXT DEFAULT 'Lahore, Pakistan',
  axon_member_id TEXT UNIQUE,
  github_username TEXT DEFAULT '',
  avatar_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. wing_assignments (Relational wing-member role assignments)
CREATE TABLE IF NOT EXISTS public.wing_assignments (
  id TEXT PRIMARY KEY,
  wing_id TEXT NOT NULL REFERENCES public.wings(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  username TEXT NOT NULL,
  role_title TEXT NOT NULL,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(wing_id, user_id)
);

-- 4. member_profiles (1-to-1 public portfolio & CV store)
CREATE TABLE IF NOT EXISTS public.member_profiles (
  user_id UUID PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  headline TEXT NOT NULL DEFAULT '',
  bio TEXT NOT NULL DEFAULT '',
  skills JSONB NOT NULL DEFAULT '{"languages":[],"frameworks":[],"systems":[]}',
  experience JSONB NOT NULL DEFAULT '[]',
  education JSONB NOT NULL DEFAULT '[]',
  social_links JSONB NOT NULL DEFAULT '{}',
  resume_url TEXT,
  theme_preference TEXT NOT NULL DEFAULT 'obsidian-cyan',
  graduation_year INTEGER NOT NULL DEFAULT 2027,
  internship_available BOOLEAN NOT NULL DEFAULT TRUE,
  is_public BOOLEAN NOT NULL DEFAULT TRUE,
  portfolio_views INTEGER NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. applications (New candidate inductions routed to SUPER_ADMIN)
CREATE TABLE IF NOT EXISTS public.applications (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  roll_number TEXT,
  department TEXT,
  university TEXT NOT NULL,
  role_type TEXT NOT NULL,
  preferred_wing TEXT NOT NULL,
  whatsapp_number TEXT,
  semester_or_role TEXT,
  experience_level TEXT,
  skill_domains TEXT[] NOT NULL DEFAULT '{}',
  chapter_note TEXT,
  declaration_accepted BOOLEAN NOT NULL DEFAULT TRUE,
  github_username TEXT,
  linkedin TEXT,
  avatar_url TEXT,
  skills_input TEXT,
  statement TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Pending',
  assigned_role TEXT,
  generated_member_id TEXT,
  generated_username TEXT,
  application_code TEXT UNIQUE,
  password_hash TEXT,
  interview_date TEXT,
  interview_start_time TEXT,
  interview_end_time TEXT,
  interview_venue TEXT,
  interviewer_name TEXT,
  interview_notes TEXT,
  interview_invite_sent_at TIMESTAMPTZ,
  submitted_at TEXT NOT NULL,
  reviewed_at TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. events (Core Team proposals -> SUPER_ADMIN approval -> Live Visitor Banner)
CREATE TABLE IF NOT EXISTS public.events (
  id TEXT PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  event_date TEXT NOT NULL,
  event_time TEXT NOT NULL,
  location TEXT NOT NULL,
  is_virtual BOOLEAN NOT NULL DEFAULT TRUE,
  wing_id TEXT NOT NULL,
  capacity INTEGER NOT NULL DEFAULT 200,
  attendee_count INTEGER NOT NULL DEFAULT 0,
  submitted_by TEXT NOT NULL,
  poster_image TEXT,
  gallery_urls TEXT[] NOT NULL DEFAULT '{}',
  external_registration_url TEXT,
  schedule JSONB NOT NULL DEFAULT '[]',
  speaker JSONB NOT NULL DEFAULT '{}',
  description TEXT NOT NULL,
  curriculum TEXT[] NOT NULL DEFAULT '{}',
  registration_url TEXT,
  registration_open BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL DEFAULT 'Pending Approval',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. event_rsvps
CREATE TABLE IF NOT EXISTS public.event_rsvps (
  id TEXT PRIMARY KEY,
  event_slug TEXT NOT NULL REFERENCES public.events(slug) ON DELETE CASCADE,
  event_title TEXT NOT NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  university TEXT NOT NULL,
  member_id TEXT,
  created_at TEXT NOT NULL,
  UNIQUE(event_slug, email)
);

-- 8. projects (All member submissions start Under Review -> SUPER_ADMIN approves)
CREATE TABLE IF NOT EXISTS public.projects (
  id TEXT PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  author JSONB NOT NULL DEFAULT '{}',
  title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  architecture TEXT NOT NULL DEFAULT '',
  tech_stack TEXT[] NOT NULL DEFAULT '{}',
  github_repo_url TEXT NOT NULL,
  live_demo_url TEXT,
  cover_image TEXT,
  github_stars INTEGER NOT NULL DEFAULT 0,
  github_forks INTEGER NOT NULL DEFAULT 0,
  primary_language TEXT,
  last_synced_at TEXT,
  wing_id TEXT NOT NULL,
  approval_status TEXT NOT NULL DEFAULT 'Under Review',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. blogs (Member articles start Pending Review -> SUPER_ADMIN approves)
CREATE TABLE IF NOT EXISTS public.blogs (
  id TEXT PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  author_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  author JSONB NOT NULL DEFAULT '{}',
  wing_id TEXT NOT NULL,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  content_mdx TEXT NOT NULL,
  tags TEXT[] NOT NULL DEFAULT '{}',
  read_time TEXT NOT NULL DEFAULT '5 min read',
  published_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Pending Review',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. certificates (Individual issuance & Technical Wing bulk CSV registry)
CREATE TABLE IF NOT EXISTS public.certificates (
  cert_code TEXT PRIMARY KEY,
  recipient_name TEXT NOT NULL,
  user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  member_id TEXT,
  event_or_role TEXT NOT NULL,
  issuer_authority TEXT NOT NULL DEFAULT 'AXON Executive Council & IMAC Directorate',
  certificate_type TEXT NOT NULL DEFAULT 'Technical Distinction',
  audit_hash TEXT NOT NULL,
  issue_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. endorsements
CREATE TABLE IF NOT EXISTS public.endorsements (
  id TEXT PRIMARY KEY,
  recipient_username TEXT NOT NULL,
  director_name TEXT NOT NULL,
  director_role TEXT NOT NULL,
  wing_id TEXT NOT NULL,
  badge_title TEXT NOT NULL,
  note TEXT NOT NULL,
  awarded_at TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 12. tasks (Trello-style Wing & Reporting Deliverables)
CREATE TABLE IF NOT EXISTS public.tasks (
  id TEXT PRIMARY KEY,
  wing_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  owner_name TEXT NOT NULL,
  owner_role TEXT NOT NULL,
  assigned_by TEXT NOT NULL DEFAULT '',
  assigned_by_name TEXT NOT NULL DEFAULT '',
  assigned_to TEXT NOT NULL DEFAULT '',
  assigned_to_name TEXT NOT NULL DEFAULT '',
  priority TEXT NOT NULL DEFAULT 'Medium',
  status TEXT NOT NULL DEFAULT 'Assigned',
  due_date TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 12b. notifications (In-App Task Assignment, Overdue Reminders & Completion Alerts)
CREATE TABLE IF NOT EXISTS public.notifications (
  id TEXT PRIMARY KEY,
  user_id UUID REFERENCES public.users(id) ON DELETE CASCADE,
  username TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  link TEXT NOT NULL DEFAULT '/dashboard',
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  notification_type TEXT NOT NULL DEFAULT 'general',
  related_task_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 12c. organization_settings & role_history (Dynamic Hierarchy & Tenure Audit)
CREATE TABLE IF NOT EXISTS public.organization_settings (
  id TEXT PRIMARY KEY DEFAULT 'default',
  top_title TEXT NOT NULL DEFAULT 'President',
  role_titles JSONB NOT NULL DEFAULT '{
    "PUBLIC_VISITOR": "Public Visitor",
    "PENDING_APPLICANT": "Pending Applicant",
    "APPROVED_MEMBER": "Member",
    "CO_DIRECTOR": "Wing Co-Director",
    "DIRECTOR": "Wing Director",
    "CORE_LEAD": "Core Team Lead",
    "CORE_AUDITOR": "Core Finance Auditor",
    "ADVISOR": "Faculty Advisor (Patron)",
    "SUPER_ADMIN": "President"
  }'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.role_history (
  id TEXT PRIMARY KEY,
  user_id UUID REFERENCES public.users(id) ON DELETE CASCADE,
  username TEXT NOT NULL,
  member_name TEXT NOT NULL,
  previous_role TEXT,
  new_role TEXT,
  previous_designation TEXT,
  new_designation TEXT,
  previous_wing_id TEXT,
  new_wing_id TEXT,
  previous_reports_to TEXT,
  new_reports_to TEXT,
  changed_by TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE VIEW public.directorates AS
SELECT
  id,
  slug,
  name,
  directorate,
  code,
  lead,
  lead_username,
  co_lead,
  co_lead_username,
  reports_to,
  reports_to_username,
  role_summary,
  tagline,
  mandate,
  focus,
  tools,
  status,
  initiatives_count,
  updated_at
FROM public.wings;

-- 13. finance_records (Independent Audit & Budget Ledger)
CREATE TABLE IF NOT EXISTS public.finance_records (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  wing_id TEXT NOT NULL,
  category TEXT NOT NULL,
  amount_pkr INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'Pending Audit',
  record_date TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 14. audit_logs (Immutable action telemetry)
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id TEXT PRIMARY KEY,
  actor_name TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  target TEXT NOT NULL,
  timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 15. inquiries (Contact Secretariat Submissions -> axon@askme.pk)
CREATE TABLE IF NOT EXISTS public.inquiries (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  organization TEXT NOT NULL,
  email TEXT NOT NULL,
  subject TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at TEXT NOT NULL,
  inserted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 16. Persistent OTP Challenges, Rate Limits & Background Job Queue
CREATE TABLE IF NOT EXISTS public.otp_challenges (
  email TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL,
  expires_at BIGINT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.rate_limits (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 1,
  reset_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS public.background_jobs (
  id TEXT PRIMARY KEY,
  job_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  summary TEXT NOT NULL,
  processed_count INTEGER DEFAULT 0,
  total_count INTEGER DEFAULT 0,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

-- PostgreSQL Performance Indexes
CREATE INDEX IF NOT EXISTS idx_users_email ON public.users (LOWER(email));
CREATE INDEX IF NOT EXISTS idx_users_member_id ON public.users (axon_member_id);
CREATE INDEX IF NOT EXISTS idx_users_username ON public.users (LOWER(username));
CREATE INDEX IF NOT EXISTS idx_users_wing_role ON public.users (wing_id, role);

CREATE INDEX IF NOT EXISTS idx_certificates_member_id ON public.certificates (member_id);
CREATE INDEX IF NOT EXISTS idx_certificates_recipient ON public.certificates (LOWER(recipient_name));
CREATE INDEX IF NOT EXISTS idx_certificates_status ON public.certificates (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_projects_slug ON public.projects (slug);
CREATE INDEX IF NOT EXISTS idx_projects_status_wing ON public.projects (approval_status, wing_id);

CREATE INDEX IF NOT EXISTS idx_blogs_slug ON public.blogs (slug);
CREATE INDEX IF NOT EXISTS idx_blogs_status ON public.blogs (status, published_at DESC);

CREATE INDEX IF NOT EXISTS idx_events_slug ON public.events (slug);
CREATE INDEX IF NOT EXISTS idx_events_status_date ON public.events (status, event_date);

CREATE INDEX IF NOT EXISTS idx_applications_email ON public.applications (LOWER(email));
CREATE INDEX IF NOT EXISTS idx_applications_status_submitted ON public.applications (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_tasks_wing ON public.tasks (wing_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tasks_assigned_to ON public.tasks (LOWER(assigned_to), status, due_date);
CREATE INDEX IF NOT EXISTS idx_tasks_assigned_by ON public.tasks (LOWER(assigned_by), status);
CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON public.notifications (user_id, is_read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_username_read ON public.notifications (LOWER(username), is_read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_role_history_username_ts ON public.role_history (LOWER(username), changed_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_ts ON public.audit_logs (timestamp DESC);

-- Enable Row-Level Security (Service Role bypasses cleanly in server routes; anon reads safe rows only)
ALTER TABLE public.wings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wing_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.member_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blogs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.certificates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.endorsements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.finance_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public wings readable" ON public.wings;
CREATE POLICY "Public wings readable" ON public.wings FOR SELECT USING (TRUE);

DROP POLICY IF EXISTS "Public organization settings readable" ON public.organization_settings;
CREATE POLICY "Public organization settings readable" ON public.organization_settings FOR SELECT USING (TRUE);

DROP POLICY IF EXISTS "Public portfolios readable" ON public.member_profiles;
CREATE POLICY "Public portfolios readable" ON public.member_profiles FOR SELECT USING (is_public = TRUE);

DROP POLICY IF EXISTS "Verified projects readable" ON public.projects;
CREATE POLICY "Verified projects readable" ON public.projects FOR SELECT USING (approval_status = 'Verified & Active');

DROP POLICY IF EXISTS "Published blogs readable" ON public.blogs;
CREATE POLICY "Published blogs readable" ON public.blogs FOR SELECT USING (status = 'Published');

DROP POLICY IF EXISTS "Approved events readable" ON public.events;
CREATE POLICY "Approved events readable" ON public.events FOR SELECT USING (status IN ('Scheduled', 'Registrations Open', 'Completed'));

DROP POLICY IF EXISTS "Certificates verifiable publicly" ON public.certificates;
CREATE POLICY "Certificates verifiable publicly" ON public.certificates FOR SELECT USING (TRUE);

-- Supabase Storage Buckets (safe on Supabase and plain PostgreSQL)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'storage' AND table_name = 'buckets'
  ) THEN
    INSERT INTO storage.buckets (id, name, public) VALUES
      ('avatars', 'avatars', true),
      ('onboarding-avatars', 'onboarding-avatars', true),
      ('project-covers', 'project-covers', true),
      ('event-posters', 'event-posters', true),
      ('event-galleries', 'event-galleries', true),
      ('resumes', 'resumes', true)
    ON CONFLICT (id) DO NOTHING;
  END IF;
END $$;

-- Ensure Supabase PostgREST reloads newly created tables immediately
NOTIFY pgrst, 'reload schema';
