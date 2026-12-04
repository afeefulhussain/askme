-- Incremental Non-Destructive Supabase Migration (2026-12-04)
-- Safe for existing production databases: uses ADD COLUMN IF NOT EXISTS & CREATE TABLE IF NOT EXISTS.
-- Preserves all existing wings, users, member_profiles, tasks, events, projects, blogs, certificates, and finance records.

-- 1. Events: Photo gallery support (idempotent)
ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS gallery_urls TEXT[] NOT NULL DEFAULT '{}';

-- 2. Users: Per-user granular feature toggles + normalized reporting manager username
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS feature_permissions JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS reports_to_username TEXT;

-- 3. Tasks: Trello workflow columns, descriptions, assigner/assignee usernames & timestamps
ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS assigned_by TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS assigned_by_name TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS assigned_to TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS assigned_to_name TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE public.tasks
  ALTER COLUMN status SET DEFAULT 'Assigned';

-- Non-destructive status & assignee alignment on existing tasks
UPDATE public.tasks
SET status = 'Assigned'
WHERE status = 'Planned';

CREATE INDEX IF NOT EXISTS idx_tasks_assigned_to ON public.tasks (LOWER(assigned_to), status, due_date);
CREATE INDEX IF NOT EXISTS idx_tasks_assigned_by ON public.tasks (LOWER(assigned_by), status);

-- 4. Notifications: In-app notifications for task assignment, overdue/pending reminders, and completion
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

CREATE INDEX IF NOT EXISTS idx_notifications_user_read
  ON public.notifications (user_id, is_read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_username_read
  ON public.notifications (LOWER(username), is_read, created_at DESC);

-- 5. Organization Settings: Dynamic customizable position & top titles without hardcoding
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

INSERT INTO public.organization_settings (id)
VALUES ('default')
ON CONFLICT (id) DO NOTHING;

-- 6. Immutable Tenure & Role History Log (never lose member tenure on moves/demotions/promotions)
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

CREATE INDEX IF NOT EXISTS idx_role_history_username_ts
  ON public.role_history (LOWER(username), changed_at DESC);

-- 7. Compatibility Updatable View `public.directorates` backed by `public.wings`
-- Keeps existing 11 seeded wings & wing_assignments foreign keys completely intact with zero drift.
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

-- 8. Row-Level Security on new tables
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public organization settings readable" ON public.organization_settings;
CREATE POLICY "Public organization settings readable"
  ON public.organization_settings
  FOR SELECT
  USING (TRUE);

-- Refresh Supabase PostgREST schema cache
NOTIFY pgrst, 'reload schema';
