-- Incremental Non-Destructive Supabase Migration (2026-12-05 Part 2)
-- Safe for existing production databases: preserves all existing rows untouched.

-- 1. Applications: Step-by-step intake fields (WhatsApp, Semester/Role, Experience, Skill Domains, Chapter Note, Declaration)
ALTER TABLE public.applications
  ADD COLUMN IF NOT EXISTS whatsapp_number TEXT,
  ADD COLUMN IF NOT EXISTS semester_or_role TEXT,
  ADD COLUMN IF NOT EXISTS experience_level TEXT,
  ADD COLUMN IF NOT EXISTS skill_domains TEXT[] DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS chapter_note TEXT,
  ADD COLUMN IF NOT EXISTS declaration_accepted BOOLEAN NOT NULL DEFAULT TRUE;

-- 2. Events: Explicit Registration Open / Closed control
ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS registration_open BOOLEAN NOT NULL DEFAULT TRUE;

NOTIFY pgrst, 'reload schema';
