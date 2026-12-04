-- Incremental Non-Destructive Supabase Migration (2026-12-05)
-- Safe for existing production databases: preserves all existing records untouched.

-- 1. Applications: Interview ID (AXN-INT-XXXX), Candidate Password Hash & Interview Scheduling Slots
ALTER TABLE public.applications
  ADD COLUMN IF NOT EXISTS application_code TEXT,
  ADD COLUMN IF NOT EXISTS password_hash TEXT,
  ADD COLUMN IF NOT EXISTS interview_date TEXT,
  ADD COLUMN IF NOT EXISTS interview_start_time TEXT,
  ADD COLUMN IF NOT EXISTS interview_end_time TEXT,
  ADD COLUMN IF NOT EXISTS interview_venue TEXT,
  ADD COLUMN IF NOT EXISTS interviewer_name TEXT,
  ADD COLUMN IF NOT EXISTS interview_notes TEXT,
  ADD COLUMN IF NOT EXISTS interview_invite_sent_at TIMESTAMPTZ;

-- Non-destructive backfill for existing application rows missing an Interview ID
UPDATE public.applications
SET application_code = 'AXN-INT-' || UPPER(SUBSTRING(MD5(id), 1, 4))
WHERE application_code IS NULL OR application_code = '';

CREATE UNIQUE INDEX IF NOT EXISTS idx_applications_code_unique
  ON public.applications (UPPER(application_code));

-- 2. Storage Bucket for Event Photo Galleries
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'storage' AND table_name = 'buckets'
  ) THEN
    INSERT INTO storage.buckets (id, name, public)
    VALUES ('event-galleries', 'event-galleries', true)
    ON CONFLICT (id) DO NOTHING;
  END IF;
END $$;

-- 3. Tasks: Priority metadata for Trello cards & assignment/reminder emails
ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS priority TEXT NOT NULL DEFAULT 'Medium';

NOTIFY pgrst, 'reload schema';
