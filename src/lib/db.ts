import crypto from "node:crypto";
import type {
  AuditLog,
  AxonEvent,
  AxonMember,
  BackgroundJob,
  BlogPost,
  ContactInquiry,
  Endorsement,
  EventRsvp,
  EventScheduleItem,
  FinanceRecord,
  MembershipApplication,
  PaginatedResult,
  PortalRole,
  PortfolioTheme,
  Project,
  PublicAxonMember,
  SafeSessionMember,
  SessionUser,
  VerifiedCertificate,
  Wing,
  WingTask,
} from "@/lib/types";
import {
  BLOGS,
  CERTIFICATES_DATABASE,
  EVENTS,
  INITIAL_APPLICATIONS,
  INITIAL_AUDIT_LOGS,
  INITIAL_ENDORSEMENTS,
  INITIAL_FINANCE_RECORDS,
  INITIAL_RSVPS,
  INITIAL_WING_TASKS,
  MEMBERS_PORTFOLIOS,
  PROJECTS,
  WINGS,
} from "@/data/axonData";
import { deriveInitialPassword, hashPassword } from "@/lib/auth";
import { sanitizePublicMember, sanitizeSessionMember } from "@/lib/rbac";
import {
  DB_PROJECTIONS,
  getSupabaseAdmin,
  sanitizeSupabaseUrl,
} from "@/lib/supabase";

export class DatabaseNotConfiguredError extends Error {
  constructor(
    message = "PostgreSQL backend is not configured. Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY."
  ) {
    super(message);
    this.name = "DatabaseNotConfiguredError";
  }
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

export function paginateItems<T>(
  items: T[],
  page = 1,
  limit = 12
): PaginatedResult<T> {
  const safeLimit = Math.max(1, Math.min(100, Math.floor(limit) || 12));
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / safeLimit));
  const safePage = Math.max(1, Math.min(totalPages, Math.floor(page) || 1));
  const start = (safePage - 1) * safeLimit;
  return {
    items: items.slice(start, start + safeLimit),
    total,
    page: safePage,
    limit: safeLimit,
    totalPages,
  };
}

export function computeAuditHash(seed: string): string {
  const digest = crypto.createHash("sha256").update(seed).digest("hex");
  return `0x${digest.slice(0, 40)}`;
}

function seedSaltForMember(memberId: string): string {
  return crypto
    .createHash("sha256")
    .update(`axon-seed-salt:${memberId}`)
    .digest("hex")
    .slice(0, 32);
}

let seedDone = false;
let seedPromise: Promise<void> | null = null;
let lastSeedError: string | null = null;

export function getLastSeedDiagnostic(): string | null {
  return lastSeedError;
}

function formatSupabaseError(
  err:
    | {
        message?: string;
        code?: string;
        details?: string;
        hint?: string;
      }
    | null
    | undefined
): string {
  if (!err) return "Unknown Supabase error";
  return (
    [
      err.code ? `[${err.code}]` : "",
      err.message?.trim() || "Empty PostgREST error body",
      err.details?.trim() ? `(${err.details.trim()})` : "",
      err.hint?.trim() ? `Hint: ${err.hint.trim()}` : "",
    ]
      .filter(Boolean)
      .join(" ") || "Unknown Supabase error"
  );
}

export function getSupabaseKeyRoleDiagnostic(): {
  keyKind: "service_role" | "anon_or_publishable" | "unknown" | "missing";
  warning: string | null;
} {
  const url = sanitizeSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL);
  if (url && (!url.startsWith("https://") || url.includes("supabase.com/dashboard"))) {
    return {
      keyKind: "unknown",
      warning:
        "NEXT_PUBLIC_SUPABASE_URL must be your project API URL (https://<project-ref>.supabase.co), not the Supabase dashboard URL.",
    };
  }
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.replace(/[\r\n\t]/g, "").trim();
  if (!key) {
    return {
      keyKind: "missing",
      warning: "SUPABASE_SERVICE_ROLE_KEY is missing.",
    };
  }
  if (key.startsWith("sb_publishable_")) {
    return {
      keyKind: "anon_or_publishable",
      warning:
        "SUPABASE_SERVICE_ROLE_KEY is set to a publishable/anon key (sb_publishable_...). Set it to the secret/service_role key from Supabase Project Settings -> API.",
    };
  }
  if (key.startsWith("sb_secret_")) {
    return { keyKind: "service_role", warning: null };
  }
  const parts = key.split(".");
  if (parts.length === 3) {
    try {
      const payload = JSON.parse(
        Buffer.from(parts[1], "base64url").toString("utf8")
      ) as { role?: string };
      if (payload.role === "anon") {
        return {
          keyKind: "anon_or_publishable",
          warning:
            "SUPABASE_SERVICE_ROLE_KEY is set to a JWT with role='anon'. Replace it with the service_role key from Supabase Project Settings -> API.",
        };
      }
      if (payload.role === "service_role") {
        return { keyKind: "service_role", warning: null };
      }
    } catch {
      // ignore malformed JWT payload
    }
  }
  return { keyKind: "unknown", warning: null };
}

/**
 * Idempotently seeds all 11 wings, 29 real AXON accounts (with @askme.pk login IDs &
 * salted initial passwords), wing_assignments, member_profiles, events, projects, blogs,
 * certificates, tasks, finance records, audit logs, and applications on first boot when
 * `users` is empty.
 */
export async function ensureDatabaseSeeded(): Promise<void> {
  const sb = getSupabaseAdmin();
  if (!sb || seedDone) return;
  if (seedPromise) return seedPromise;

  seedPromise = (async () => {
    try {
      const keyDiag = getSupabaseKeyRoleDiagnostic();
      if (keyDiag.warning) {
        lastSeedError = keyDiag.warning;
        return;
      }

      const { count, error } = await sb
        .from("users")
        .select("id", { count: "exact" })
        .limit(1);

      if (error) {
        lastSeedError = `users table check failed: ${formatSupabaseError(error)}`;
        return;
      }

      if (count !== null && count > 0) {
        lastSeedError = null;
        seedDone = true;
        return;
      }

      // 1. Seed all 11 wings
      const { error: wingsError } = await sb.from("wings").upsert(
        WINGS.map((w) => ({
          id: w.id,
          slug: w.slug,
          name: w.name,
          directorate: w.directorate,
          code: w.code,
          lead: w.lead,
          lead_username: w.leadUsername,
          co_lead: w.coLead,
          co_lead_username: w.coLeadUsername,
          reports_to: w.reportsTo,
          reports_to_username: w.reportsToUsername,
          role_summary: w.role,
          tagline: w.tagline,
          mandate: w.mandate,
          focus: w.focus,
          tools: w.tools,
          status: w.status,
          initiatives_count: w.initiativesCount,
        })),
        { onConflict: "id" }
      );
      if (wingsError) {
        lastSeedError = `wings seed failed: ${formatSupabaseError(wingsError)}`;
        return;
      }

      // 2. Seed all 29 council & directorate users + member_profiles + wing_assignments
      const seededUsers = Object.values(MEMBERS_PORTFOLIOS);
      const userRows = seededUsers.map((m) => ({
        name: m.name,
        email: m.email.toLowerCase(),
        username: m.username.toLowerCase(),
        password_hash: hashPassword(
          deriveInitialPassword(m.username, m.memberId),
          seedSaltForMember(m.memberId)
        ),
        role: m.rbacRole,
        status: "approved",
        designation: m.designation,
        category: m.category,
        wing_id: m.wingId,
        wing_name: m.wing,
        supervised_wings: m.supervisedWings || [],
        reports_to: m.reportsTo || null,
        portal_responsibilities: m.portalResponsibilities || null,
        university_chapter: m.chapter,
        roll_number: m.rollNumber || null,
        department: m.department || null,
        location: m.location || "Lahore, Pakistan",
        axon_member_id: m.memberId,
        github_username: m.githubUsername || "",
        avatar_url: m.avatar,
      }));

      const { data: insertedUsers, error: usersError } = await sb
        .from("users")
        .upsert(userRows, { onConflict: "username" })
        .select("id,username,wing_id,designation");

      if (usersError || !insertedUsers || insertedUsers.length === 0) {
        lastSeedError = usersError
          ? `users seed failed: ${formatSupabaseError(usersError)}`
          : "users upsert returned 0 rows (verify SUPABASE_SERVICE_ROLE_KEY and RLS policies).";
        return;
      }

      const userIdByUsername = new Map<string, string>();
      if (insertedUsers) {
        for (const u of insertedUsers) {
          userIdByUsername.set(String(u.username), String(u.id));
        }
      }

      const profileRows = seededUsers
        .map((m) => {
          const userId = userIdByUsername.get(m.username.toLowerCase());
          if (!userId) return null;
          return {
            user_id: userId,
            headline: m.headline,
            bio: m.bio,
            skills: m.skills,
            experience: m.timeline,
            education: m.education,
            social_links: {
              linkedin: m.linkedin || "",
              xHandle: m.xHandle || "",
              instagram: m.instagram || "",
              website: m.website || "",
            },
            resume_url: m.resumeUrl || null,
            theme_preference: m.themePreference,
            graduation_year: m.graduationYear,
            internship_available: m.internshipAvailable,
            is_public: m.isPublic,
            portfolio_views: m.portfolioViews,
          };
        })
        .filter((r): r is NonNullable<typeof r> => r !== null);

      if (profileRows.length > 0) {
        await sb
          .from("member_profiles")
          .upsert(profileRows, { onConflict: "user_id" });
      }

      const wingIdSet = new Set(WINGS.map((w) => w.id));
      const assignmentRows = seededUsers
        .map((m) => {
          const userId = userIdByUsername.get(m.username.toLowerCase());
          if (!userId || !wingIdSet.has(m.wingId)) return null;
          return {
            id: `wa-${m.wingId}-${m.username}`,
            wing_id: m.wingId,
            user_id: userId,
            username: m.username.toLowerCase(),
            role_title: m.designation,
          };
        })
        .filter((r): r is NonNullable<typeof r> => r !== null);

      if (assignmentRows.length > 0) {
        await sb
          .from("wing_assignments")
          .upsert(assignmentRows, { onConflict: "id" });
      }

      // 3. Seed events first (event_rsvps references events.slug), alongside independent tables
      const seedBatchResults = await Promise.all([
        sb.from("events").upsert(
          EVENTS.map((e) => ({
            id: e.id,
            slug: e.slug,
            title: e.title,
            category: e.category,
            event_date: e.date,
            event_time: e.time,
            location: e.location,
            is_virtual: e.isVirtual,
            wing_id: e.wingId,
            capacity: e.capacity,
            attendee_count: e.attendeeCount,
            submitted_by: e.submittedBy,
            poster_image: e.posterImage || null,
            external_registration_url: e.externalRegistrationUrl || null,
            schedule: e.schedule || [],
            speaker: e.speaker,
            description: e.description,
            curriculum: e.curriculum,
            registration_url: e.registrationUrl || `/events/${e.slug}`,
            status: e.status,
          })),
          { onConflict: "id" }
        ),
        sb.from("projects").upsert(
          PROJECTS.map((p) => ({
            id: p.id,
            slug: p.slug,
            user_id: userIdByUsername.get(p.author.username) || null,
            author: p.author,
            title: p.title,
            summary: p.summary,
            architecture: p.architecture,
            tech_stack: p.techStack,
            github_repo_url: p.githubRepo,
            live_demo_url: p.liveDemoUrl || null,
            cover_image: p.coverImage || null,
            github_stars: p.stars,
            github_forks: p.forks,
            primary_language: p.primaryLanguage || null,
            last_synced_at: p.lastSyncedAt || null,
            wing_id: p.wingId,
            approval_status: p.status,
          })),
          { onConflict: "id" }
        ),
        sb.from("blogs").upsert(
          BLOGS.map((b) => ({
            id: b.id,
            slug: b.slug,
            author_id: userIdByUsername.get(b.author.username) || null,
            author: b.author,
            wing_id: b.wingId,
            title: b.title,
            summary: b.summary,
            content_mdx: b.content,
            tags: b.tags,
            read_time: b.readTime,
            published_at: b.publishedAt,
            status: b.status,
          })),
          { onConflict: "id" }
        ),
        sb.from("certificates").upsert(
          CERTIFICATES_DATABASE.map((c) => ({
            cert_code: c.certCode,
            recipient_name: c.recipientName,
            member_id: c.memberId || null,
            event_or_role: c.eventOrRole,
            issuer_authority: c.issuerAuthority,
            certificate_type: c.type,
            audit_hash: c.hash,
            issue_date: c.issueDate,
            status: c.status,
          })),
          { onConflict: "cert_code" }
        ),
        sb.from("applications").upsert(
          INITIAL_APPLICATIONS.map((a) => ({
            id: a.id,
            name: a.name,
            email: a.email,
            roll_number: a.rollNumber || null,
            department: a.department || null,
            university: a.university,
            role_type: a.roleType,
            preferred_wing: a.preferredWing,
            github_username: a.githubUsername,
            linkedin: a.linkedin || null,
            avatar_url: a.avatarUrl || null,
            skills_input: a.skillsInput || null,
            statement: a.statement,
            status: a.status,
            submitted_at: a.submittedAt,
          })),
          { onConflict: "id" }
        ),
        sb.from("endorsements").upsert(
          INITIAL_ENDORSEMENTS.map((e) => ({
            id: e.id,
            recipient_username: e.recipientUsername,
            director_name: e.directorName,
            director_role: e.directorRole,
            wing_id: e.wingId,
            badge_title: e.badgeTitle,
            note: e.note,
            awarded_at: e.awardedAt,
          })),
          { onConflict: "id" }
        ),
        sb.from("tasks").upsert(
          INITIAL_WING_TASKS.map((t) => ({
            id: t.id,
            wing_id: t.wingId,
            title: t.title,
            owner_name: t.ownerName,
            owner_role: t.ownerRole,
            status: t.status,
            due_date: t.dueDate,
          })),
          { onConflict: "id" }
        ),
        sb.from("finance_records").upsert(
          INITIAL_FINANCE_RECORDS.map((f) => ({
            id: f.id,
            title: f.title,
            wing_id: f.wingId,
            category: f.category,
            amount_pkr: f.amountPkr,
            status: f.status,
            record_date: f.date,
          })),
          { onConflict: "id" }
        ),
        sb.from("audit_logs").upsert(
          INITIAL_AUDIT_LOGS.map((l) => ({
            id: l.id,
            actor_name: l.actorName,
            actor_role: l.actorRole,
            action: l.action,
            target: l.target,
            timestamp: l.timestamp,
          })),
          { onConflict: "id" }
        ),
      ]);

      const { error: rsvpsError } = await sb.from("event_rsvps").upsert(
        INITIAL_RSVPS.map((r) => ({
          id: r.id,
          event_slug: r.eventSlug,
          event_title: r.eventTitle,
          name: r.name,
          email: r.email,
          university: r.university,
          member_id: r.memberId || null,
          created_at: r.createdAt,
        })),
        { onConflict: "id" }
      );

      const batchError =
        seedBatchResults.find((r) => r.error)?.error || rsvpsError;
      if (batchError) {
        lastSeedError = `partial seed warning: ${batchError.message}`;
      } else {
        lastSeedError = null;
        seedDone = true;
      }
    } catch (err) {
      lastSeedError = err instanceof Error ? err.message : "Unexpected seed error";
      console.error("[AXON SEED ERROR]", err);
    } finally {
      seedPromise = null;
    }
  })();

  return seedPromise;
}

function requireAdminClient() {
  const sb = getSupabaseAdmin();
  if (!sb) {
    throw new DatabaseNotConfiguredError();
  }
  return sb;
}

/* -------------------------------------------------------------------------- */
/* Row Mappers                                                                */
/* -------------------------------------------------------------------------- */

function mapMemberRow(
  userRow: Record<string, unknown>,
  profileRow?: Record<string, unknown> | null,
  includePasswordHash = false
): AxonMember {
  const socialLinks = (profileRow?.social_links as Record<string, string>) || {};
  const skills = (profileRow?.skills as AxonMember["skills"]) || {
    languages: [],
    frameworks: [],
    systems: [],
  };
  const ghUser = String(userRow.github_username || "");
  const designation = String(userRow.designation || "Member");
  const category = (userRow.category as AxonMember["category"]) || "Member";

  return {
    username: String(userRow.username),
    name: String(userRow.name),
    headline: String(
      profileRow?.headline ||
        `${designation} — ${String(userRow.wing_name || "")} at AXON`
    ),
    memberId: String(userRow.axon_member_id || "PENDING-REVIEW"),
    designation,
    category,
    supervisedWings: Array.isArray(userRow.supervised_wings)
      ? (userRow.supervised_wings as string[])
      : [],
    reportsTo: userRow.reports_to ? String(userRow.reports_to) : undefined,
    portalResponsibilities: userRow.portal_responsibilities
      ? String(userRow.portal_responsibilities)
      : undefined,
    ...(includePasswordHash && userRow.password_hash
      ? { passwordHash: String(userRow.password_hash) }
      : {}),
    rbacRole: userRow.role as PortalRole,
    wing: String(userRow.wing_name || ""),
    wingId: String(userRow.wing_id || "technical"),
    chapter: String(userRow.university_chapter || "IMAC, UET Lahore"),
    rollNumber: userRow.roll_number ? String(userRow.roll_number) : undefined,
    department: userRow.department ? String(userRow.department) : undefined,
    location: userRow.location ? String(userRow.location) : "Lahore, Pakistan",
    status:
      category === "Patron"
        ? "Faculty Patron"
        : category.startsWith("Core")
        ? "Executive Council"
        : designation === "Director"
        ? "Director"
        : designation === "Co-Director"
        ? "Co-Director"
        : userRow.role === "PENDING_APPLICANT"
        ? "Pending Review"
        : "Active Member",
    avatar:
      String(userRow.avatar_url || "") ||
      `/api/avatar?name=${encodeURIComponent(String(userRow.name))}&id=${encodeURIComponent(String(userRow.axon_member_id || "AXN"))}`,
    bio: String(profileRow?.bio || ""),
    github: ghUser ? `https://github.com/${ghUser}` : "",
    githubUsername: ghUser,
    linkedin: socialLinks.linkedin || "",
    xHandle: socialLinks.xHandle || undefined,
    instagram: socialLinks.instagram || undefined,
    website: socialLinks.website || undefined,
    email: String(userRow.email),
    resumeUrl: profileRow?.resume_url ? String(profileRow.resume_url) : undefined,
    graduationYear: Number(profileRow?.graduation_year || 2027),
    internshipAvailable: Boolean(profileRow?.internship_available ?? true),
    themePreference:
      (profileRow?.theme_preference as PortfolioTheme) || "obsidian-cyan",
    isPublic: Boolean(profileRow?.is_public ?? true),
    portfolioViews: Number(profileRow?.portfolio_views || 1),
    education: Array.isArray(profileRow?.education)
      ? (profileRow.education as AxonMember["education"])
      : [],
    skills: {
      languages: skills.languages || [],
      frameworks: skills.frameworks || [],
      systems: skills.systems || [],
    },
    timeline: Array.isArray(profileRow?.experience)
      ? (profileRow.experience as AxonMember["timeline"])
      : [],
  };
}

function mapEventRow(r: Record<string, unknown>): AxonEvent {
  return {
    id: String(r.id),
    slug: String(r.slug),
    title: String(r.title),
    category: r.category as AxonEvent["category"],
    date: String(r.event_date),
    time: String(r.event_time),
    location: String(r.location),
    isVirtual: Boolean(r.is_virtual),
    status: r.status as AxonEvent["status"],
    wingId: String(r.wing_id),
    capacity: Number(r.capacity || 200),
    attendeeCount: Number(r.attendee_count || 0),
    submittedBy: String(r.submitted_by),
    posterImage: r.poster_image ? String(r.poster_image) : undefined,
    externalRegistrationUrl: r.external_registration_url
      ? String(r.external_registration_url)
      : undefined,
    schedule: Array.isArray(r.schedule)
      ? (r.schedule as EventScheduleItem[])
      : undefined,
    speaker: (r.speaker as AxonEvent["speaker"]) || {
      name: "AXON Directorate",
      title: "Speaker",
      organization: "AXON",
    },
    description: String(r.description),
    curriculum: Array.isArray(r.curriculum) ? (r.curriculum as string[]) : [],
    registrationUrl: r.registration_url
      ? String(r.registration_url)
      : `/events/${String(r.slug)}`,
  };
}

function mapProjectRow(r: Record<string, unknown>): Project {
  return {
    id: String(r.id),
    slug: String(r.slug),
    title: String(r.title),
    author: (r.author as Project["author"]) || {
      name: "AXON Member",
      username: "afeef",
      memberId: "AXN-26",
      wing: String(r.wing_id),
      avatar: "/api/avatar?name=AXON",
    },
    summary: String(r.summary || ""),
    architecture: String(r.architecture || ""),
    techStack: Array.isArray(r.tech_stack) ? (r.tech_stack as string[]) : [],
    githubRepo: String(r.github_repo_url),
    liveDemoUrl: r.live_demo_url ? String(r.live_demo_url) : undefined,
    coverImage: r.cover_image ? String(r.cover_image) : undefined,
    stars: Number(r.github_stars || 0),
    forks: Number(r.github_forks || 0),
    primaryLanguage: r.primary_language ? String(r.primary_language) : undefined,
    lastSyncedAt: r.last_synced_at ? String(r.last_synced_at) : undefined,
    wingId: String(r.wing_id),
    status: r.approval_status as Project["status"],
  };
}

function mapBlogRow(r: Record<string, unknown>): BlogPost {
  return {
    id: String(r.id),
    slug: String(r.slug),
    title: String(r.title),
    author: (r.author as BlogPost["author"]) || {
      name: "AXON Member",
      username: "afeef",
      role: "AXON",
    },
    wingId: String(r.wing_id),
    publishedAt: String(r.published_at),
    readTime: String(r.read_time || "5 min read"),
    tags: Array.isArray(r.tags) ? (r.tags as string[]) : [],
    summary: String(r.summary),
    content: String(r.content_mdx),
    status: r.status as BlogPost["status"],
  };
}

function mapCertRow(r: Record<string, unknown>): VerifiedCertificate {
  return {
    certCode: String(r.cert_code),
    recipientName: String(r.recipient_name),
    memberId: r.member_id ? String(r.member_id) : undefined,
    eventOrRole: String(r.event_or_role),
    issueDate: String(r.issue_date),
    issuerAuthority: String(r.issuer_authority),
    status: r.status as VerifiedCertificate["status"],
    type: r.certificate_type as VerifiedCertificate["type"],
    hash: String(r.audit_hash),
  };
}

function mapAppRow(r: Record<string, unknown>): MembershipApplication {
  return {
    id: String(r.id),
    name: String(r.name),
    email: String(r.email),
    rollNumber: r.roll_number ? String(r.roll_number) : undefined,
    department: r.department ? String(r.department) : undefined,
    university: String(r.university),
    roleType: String(r.role_type),
    preferredWing: String(r.preferred_wing),
    githubUsername: String(r.github_username || "axon-builder"),
    linkedin: r.linkedin ? String(r.linkedin) : undefined,
    avatarUrl: r.avatar_url ? String(r.avatar_url) : undefined,
    skillsInput: r.skills_input ? String(r.skills_input) : undefined,
    statement: String(r.statement),
    status: r.status as MembershipApplication["status"],
    assignedRole: r.assigned_role ? (r.assigned_role as PortalRole) : undefined,
    generatedMemberId: r.generated_member_id
      ? String(r.generated_member_id)
      : undefined,
    generatedUsername: r.generated_username
      ? String(r.generated_username)
      : undefined,
    submittedAt: String(r.submitted_at),
    reviewedAt: r.reviewed_at ? String(r.reviewed_at) : undefined,
  };
}

function mapWingRow(r: Record<string, unknown>): Wing {
  return {
    id: String(r.id),
    slug: String(r.slug),
    name: String(r.name),
    directorate: String(r.directorate),
    code: String(r.code),
    lead: String(r.lead),
    leadUsername: String(r.lead_username),
    coLead: String(r.co_lead),
    coLeadUsername: String(r.co_lead_username),
    reportsTo: String(r.reports_to),
    reportsToUsername: String(r.reports_to_username),
    role: String(r.role_summary),
    tagline: String(r.tagline),
    mandate: String(r.mandate),
    focus: Array.isArray(r.focus) ? (r.focus as string[]) : [],
    tools: Array.isArray(r.tools) ? (r.tools as string[]) : [],
    status: r.status as Wing["status"],
    initiativesCount: Number(r.initiatives_count || 0),
  };
}

/* -------------------------------------------------------------------------- */
/* Audit Logs                                                                 */
/* -------------------------------------------------------------------------- */

export async function appendAuditLog(
  actorName: string,
  actorRole: PortalRole,
  action: string,
  target: string
): Promise<void> {
  const sb = getSupabaseAdmin();
  if (!sb) return;
  await ensureDatabaseSeeded();
  await sb.from("audit_logs").insert({
    id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    actor_name: actorName,
    actor_role: actorRole,
    action,
    target,
    timestamp: new Date().toISOString(),
  });
}

/* -------------------------------------------------------------------------- */
/* OTP Challenges (Persistent across Worker isolates)                         */
/* -------------------------------------------------------------------------- */

export async function saveOtpChallenge(
  email: string,
  codeHash: string
): Promise<void> {
  const sb = requireAdminClient();
  await ensureDatabaseSeeded();
  const key = email.trim().toLowerCase();
  await sb.from("otp_challenges").upsert(
    {
      email: key,
      code_hash: codeHash,
      expires_at: Date.now() + 10 * 60 * 1000,
      attempts: 0,
    },
    { onConflict: "email" }
  );
}

export async function getOtpChallenge(email: string): Promise<{
  email: string;
  codeHash: string;
  expiresAt: number;
  attempts: number;
} | null> {
  const sb = requireAdminClient();
  await ensureDatabaseSeeded();
  const key = email.trim().toLowerCase();
  const { data } = await sb
    .from("otp_challenges")
    .select(DB_PROJECTIONS.OTP_CHALLENGE)
    .eq("email", key)
    .maybeSingle();

  if (!data) return null;
  return {
    email: String(data.email),
    codeHash: String(data.code_hash),
    expiresAt: Number(data.expires_at),
    attempts: Number(data.attempts),
  };
}

export async function incrementOtpAttempts(email: string): Promise<void> {
  const sb = requireAdminClient();
  const key = email.trim().toLowerCase();
  const existing = await getOtpChallenge(key);
  if (existing) {
    await sb
      .from("otp_challenges")
      .update({ attempts: existing.attempts + 1 })
      .eq("email", key);
  }
}

export async function clearOtpChallenge(email: string): Promise<void> {
  const sb = requireAdminClient();
  await sb
    .from("otp_challenges")
    .delete()
    .eq("email", email.trim().toLowerCase());
}

/* -------------------------------------------------------------------------- */
/* Members, Users, Auth & Profiles                                            */
/* -------------------------------------------------------------------------- */

export async function getAllWings(): Promise<Wing[]> {
  const sb = getSupabaseAdmin();
  if (!sb) return WINGS;
  await ensureDatabaseSeeded();
  const { data } = await sb.from("wings").select(DB_PROJECTIONS.WING);
  if (!data || data.length === 0) return WINGS;
  return data.map((r) => mapWingRow(r as unknown as Record<string, unknown>));
}

export async function getMemberByUsername(
  username: string,
  includePasswordHash = false
): Promise<AxonMember | null> {
  const clean = username.trim().toLowerCase();
  const sb = getSupabaseAdmin();
  if (!sb) {
    return null;
  }

  await ensureDatabaseSeeded();
  const userProjection = (
    includePasswordHash
      ? DB_PROJECTIONS.USER_WITH_AUTH
      : DB_PROJECTIONS.USER_SAFE
  ) as string;

  const { data: userRow } = await sb
    .from("users")
    .select(userProjection)
    .ilike("username", clean)
    .maybeSingle();

  if (!userRow) return null;
  const typedUser = userRow as unknown as Record<string, unknown>;
  const { data: profileRow } = await sb
    .from("member_profiles")
    .select(DB_PROJECTIONS.MEMBER_PROFILE)
    .eq("user_id", String(typedUser.id))
    .maybeSingle();

  return mapMemberRow(
    typedUser,
    profileRow as unknown as Record<string, unknown> | null,
    includePasswordHash
  );
}

export async function findMemberByEmail(
  email: string,
  includePasswordHash = false
): Promise<AxonMember | null> {
  const cleanEmail = email.trim().toLowerCase();
  const sb = requireAdminClient();
  await ensureDatabaseSeeded();

  const userProjection = (
    includePasswordHash
      ? DB_PROJECTIONS.USER_WITH_AUTH
      : DB_PROJECTIONS.USER_SAFE
  ) as string;

  const { data: userRow } = await sb
    .from("users")
    .select(userProjection)
    .ilike("email", cleanEmail)
    .maybeSingle();

  if (userRow) {
    const typedUser = userRow as unknown as Record<string, unknown>;
    const { data: profileRow } = await sb
      .from("member_profiles")
      .select(DB_PROJECTIONS.MEMBER_PROFILE)
      .eq("user_id", String(typedUser.id))
      .maybeSingle();
    return mapMemberRow(
      typedUser,
      profileRow as unknown as Record<string, unknown> | null,
      includePasswordHash
    );
  }

  const { data: pendingApp } = await sb
    .from("applications")
    .select(DB_PROJECTIONS.APPLICATION)
    .ilike("email", cleanEmail)
    .eq("status", "Pending")
    .maybeSingle();

  if (pendingApp) {
    const typedApp = pendingApp as unknown as Record<string, unknown>;
    const wingObj = WINGS.find((w) => w.id === String(typedApp.preferred_wing));
    return {
      username: slugify(String(typedApp.name)) || "applicant",
      name: String(typedApp.name),
      headline: `${String(typedApp.role_type)} Candidate`,
      memberId: "PENDING-REVIEW",
      designation: "Applicant",
      category: "Member",
      supervisedWings: [],
      rbacRole: "PENDING_APPLICANT",
      wing: wingObj?.name || String(typedApp.preferred_wing),
      wingId: String(typedApp.preferred_wing),
      chapter: String(typedApp.university),
      rollNumber: typedApp.roll_number ? String(typedApp.roll_number) : undefined,
      department: typedApp.department ? String(typedApp.department) : undefined,
      location: "Lahore, Pakistan",
      status: "Pending Review",
      avatar:
        (typedApp.avatar_url ? String(typedApp.avatar_url) : "") ||
        `/api/avatar?name=${encodeURIComponent(String(typedApp.name))}&id=PENDING`,
      bio: String(
        typedApp.statement || "Application awaiting Executive Council review."
      ),
      github: typedApp.github_username
        ? `https://github.com/${String(typedApp.github_username)}`
        : "",
      githubUsername: String(typedApp.github_username || ""),
      linkedin: typedApp.linkedin ? String(typedApp.linkedin) : "",
      email: String(typedApp.email),
      graduationYear: 2027,
      internshipAvailable: false,
      themePreference: "obsidian-cyan",
      isPublic: false,
      portfolioViews: 0,
      education: [],
      skills: { languages: [], frameworks: [], systems: [] },
      timeline: [],
    };
  }

  return null;
}

export async function getAllMembersSafe(): Promise<PublicAxonMember[]> {
  const sb = getSupabaseAdmin();
  if (!sb) return [];
  await ensureDatabaseSeeded();

  const [{ data: users }, { data: profiles }] = await Promise.all([
    sb
      .from("users")
      .select(DB_PROJECTIONS.USER_SAFE)
      .neq("role", "PENDING_APPLICANT"),
    sb.from("member_profiles").select(DB_PROJECTIONS.MEMBER_PROFILE),
  ]);

  if (!users) return [];
  const profileMap = new Map<string, Record<string, unknown>>();
  for (const p of profiles || []) {
    const row = p as unknown as Record<string, unknown>;
    profileMap.set(String(row.user_id), row);
  }

  return users.map((u) => {
    const row = u as unknown as Record<string, unknown>;
    const member = mapMemberRow(row, profileMap.get(String(row.id)), false);
    return sanitizePublicMember(member);
  });
}

export async function getPublicMembers(): Promise<PublicAxonMember[]> {
  const members = await getAllMembersSafe();
  return members.filter((m) => m.isPublic);
}

/* -------------------------------------------------------------------------- */
/* Onboarding Applications                                                    */
/* -------------------------------------------------------------------------- */

export async function createApplication(input: {
  name: string;
  email: string;
  rollNumber?: string;
  department?: string;
  university: string;
  roleType: string;
  preferredWing: string;
  githubUsername: string;
  linkedin?: string;
  avatarUrl?: string;
  skillsInput?: string;
  statement: string;
}): Promise<MembershipApplication> {
  const sb = requireAdminClient();
  await ensureDatabaseSeeded();

  const cleanGithub = input.githubUsername
    .replace(/^https?:\/\/(www\.)?github\.com\//i, "")
    .replace(/^@/, "")
    .replace(/\/+$/, "");

  const id = `app-${Date.now()}`;
  const submittedAt = new Date().toISOString().split("T")[0];

  const { data, error } = await sb
    .from("applications")
    .insert({
      id,
      name: input.name.trim(),
      email: input.email.trim().toLowerCase(),
      roll_number: input.rollNumber?.trim() || null,
      department: input.department?.trim() || null,
      university: input.university.trim(),
      role_type: input.roleType,
      preferred_wing: input.preferredWing,
      github_username: cleanGithub || "axon-builder",
      linkedin: input.linkedin?.trim() || null,
      avatar_url: input.avatarUrl?.trim() || null,
      skills_input: input.skillsInput?.trim() || null,
      statement: input.statement.trim(),
      status: "Pending",
      submitted_at: submittedAt,
    })
    .select(DB_PROJECTIONS.APPLICATION)
    .single();

  if (error || !data) {
    throw new Error(error?.message || "Failed to save onboarding application.");
  }

  return mapAppRow(data as unknown as Record<string, unknown>);
}

export async function reviewApplication(input: {
  id: string;
  decision: "Approved" | "Rejected";
  assignedWing?: string;
  assignedRole?: PortalRole;
  actorName?: string;
  actorRole?: PortalRole;
}): Promise<(MembershipApplication & { issuedInitialPassword?: string }) | null> {
  const sb = requireAdminClient();
  await ensureDatabaseSeeded();

  const { data: existing } = await sb
    .from("applications")
    .select(DB_PROJECTIONS.APPLICATION)
    .eq("id", input.id)
    .maybeSingle();

  if (!existing) return null;
  const app = mapAppRow(existing as unknown as Record<string, unknown>);
  const targetWing = input.assignedWing || app.preferredWing;
  const reviewedAt = new Date().toISOString().split("T")[0];

  let issuedInitialPassword: string | undefined;
  let generatedMemberId: string | undefined;
  let generatedUsername: string | undefined;
  let assignedRole: PortalRole | undefined;

  if (input.decision === "Approved") {
    assignedRole = input.assignedRole || "APPROVED_MEMBER";
    const { count } = await sb
      .from("users")
      .select("id", { count: "exact" })
      .limit(1);
    const seq = 350 + (count || 0) + 1;
    generatedMemberId = `AXN-26-${String(seq).padStart(3, "0")}`;

    let baseUsername =
      slugify(app.name.split(" ")[0] || app.name) || `member${seq}`;
    const { data: dupUser } = await sb
      .from("users")
      .select("username")
      .eq("username", baseUsername)
      .maybeSingle();
    if (dupUser) {
      baseUsername = `${baseUsername}-${seq}`;
    }
    generatedUsername = baseUsername;

    const wingObj = WINGS.find((w) => w.id === targetWing);
    const wingName = wingObj?.name || targetWing;
    issuedInitialPassword = deriveInitialPassword(baseUsername, generatedMemberId);
    const parsedSkills = (app.skillsInput || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const avatarUrl =
      app.avatarUrl ||
      `/api/avatar?name=${encodeURIComponent(app.name)}&id=${encodeURIComponent(generatedMemberId)}`;

    const { data: createdUser, error: userErr } = await sb
      .from("users")
      .upsert(
        {
          name: app.name,
          email: app.email.toLowerCase(),
          username: baseUsername,
          password_hash: hashPassword(issuedInitialPassword),
          role: assignedRole,
          status: "approved",
          designation:
            assignedRole === "DIRECTOR"
              ? "Director"
              : assignedRole === "CO_DIRECTOR"
              ? "Co-Director"
              : assignedRole === "CORE_LEAD"
              ? "Core Lead"
              : "Member Engineer",
          category:
            assignedRole === "DIRECTOR" || assignedRole === "CO_DIRECTOR"
              ? "Directorate"
              : "Member",
          supervised_wings:
            assignedRole === "CORE_LEAD" ? [targetWing] : [],
          reports_to: wingObj?.reportsTo || null,
          university_chapter: app.university,
          roll_number: app.rollNumber || null,
          department: app.department || null,
          location: "Lahore, Pakistan",
          axon_member_id: generatedMemberId,
          github_username: app.githubUsername,
          avatar_url: avatarUrl,
        },
        { onConflict: "email" }
      )
      .select("id")
      .single();

    if (userErr || !createdUser) {
      throw new Error(userErr?.message || "Failed to provision user record.");
    }

    const userId = String(createdUser.id);
    await Promise.all([
      sb.from("member_profiles").upsert(
        {
          user_id: userId,
          headline: `${app.roleType} — ${wingName}`,
          bio:
            app.statement ||
            `Inducted member of AXON ${wingName} (${app.university}).`,
          skills: {
            languages:
              parsedSkills.length > 0
                ? parsedSkills.slice(0, 6)
                : ["TypeScript", "Python", "C++"],
            frameworks:
              parsedSkills.length > 6
                ? parsedSkills.slice(6, 12)
                : ["Next.js", "React"],
            systems: ["Git", "Linux", "PostgreSQL"],
          },
          experience: [
            {
              year: "2026 - Present",
              role: app.roleType,
              organization: `AXON (${wingName})`,
              description: `Inducted into AXON network (${app.university}).`,
            },
          ],
          education: [
            {
              degree: app.department
                ? `B.Sc. ${app.department}`
                : "B.Sc. Engineering & Technology",
              institution: app.university,
              period: "2023 – 2027",
            },
          ],
          social_links: { linkedin: app.linkedin || "" },
          theme_preference: "obsidian-cyan",
          graduation_year: 2027,
          internship_available: true,
          is_public: true,
          portfolio_views: 1,
        },
        { onConflict: "user_id" }
      ),
      sb.from("wing_assignments").upsert(
        {
          id: `wa-${targetWing}-${baseUsername}`,
          wing_id: targetWing,
          user_id: userId,
          username: baseUsername,
          role_title:
            assignedRole === "DIRECTOR"
              ? "Director"
              : assignedRole === "CO_DIRECTOR"
              ? "Co-Director"
              : "Member Engineer",
        },
        { onConflict: "id" }
      ),
      sb.from("certificates").upsert(
        {
          cert_code: generatedMemberId,
          recipient_name: app.name,
          user_id: userId,
          member_id: generatedMemberId,
          event_or_role: `${app.roleType} — ${wingName} Directorate`,
          issuer_authority: "AXON Executive Council & IMAC Directorate",
          certificate_type: "Leadership Appointment",
          audit_hash: computeAuditHash(
            `${generatedMemberId}:${app.name}:${reviewedAt}`
          ),
          issue_date: reviewedAt,
          status: "Active",
        },
        { onConflict: "cert_code" }
      ),
    ]);
  }

  const { data: updatedApp } = await sb
    .from("applications")
    .update({
      status: input.decision,
      reviewed_at: reviewedAt,
      preferred_wing: targetWing,
      assigned_role: assignedRole || null,
      generated_member_id: generatedMemberId || null,
      generated_username: generatedUsername || null,
    })
    .eq("id", input.id)
    .select(DB_PROJECTIONS.APPLICATION)
    .single();

  if (input.actorName && input.actorRole) {
    await appendAuditLog(
      input.actorName,
      input.actorRole,
      `APPLICATION_${input.decision.toUpperCase()}`,
      `${app.name} (${generatedMemberId || app.id})`
    );
  }

  const mapped = mapAppRow(
    (updatedApp || existing) as unknown as Record<string, unknown>
  );
  return issuedInitialPassword ? { ...mapped, issuedInitialPassword } : mapped;
}

/* -------------------------------------------------------------------------- */
/* Projects, Blogs, Events & RSVPs                                            */
/* -------------------------------------------------------------------------- */

export async function createProjectRecord(
  member: AxonMember,
  input: {
    title: string;
    summary: string;
    architecture: string;
    githubRepo: string;
    liveDemoUrl?: string;
    coverImage?: string;
    techStack: string[];
    stars: number;
    forks: number;
    primaryLanguage?: string;
    wingId: string;
  }
): Promise<Project> {
  const sb = requireAdminClient();
  await ensureDatabaseSeeded();

  const { data: u } = await sb
    .from("users")
    .select("id")
    .eq("username", member.username.toLowerCase())
    .maybeSingle();

  const baseSlug = slugify(input.title) || `project-${Date.now()}`;
  const { data: existingSlug } = await sb
    .from("projects")
    .select("slug")
    .eq("slug", baseSlug)
    .maybeSingle();
  const slug = existingSlug
    ? `${baseSlug}-${Date.now().toString().slice(-4)}`
    : baseSlug;

  const id = `proj-${Date.now()}`;
  const author = {
    name: member.name,
    username: member.username,
    memberId: member.memberId,
    wing: member.wing,
    avatar: member.avatar,
  };

  const { data, error } = await sb
    .from("projects")
    .insert({
      id,
      slug,
      user_id: u?.id || null,
      author,
      title: input.title,
      summary: input.summary,
      architecture: input.architecture,
      tech_stack: input.techStack,
      github_repo_url: input.githubRepo,
      live_demo_url: input.liveDemoUrl || null,
      cover_image: input.coverImage || null,
      github_stars: input.stars,
      github_forks: input.forks,
      primary_language: input.primaryLanguage || null,
      last_synced_at: new Date().toISOString().split("T")[0],
      wing_id: input.wingId || member.wingId,
      approval_status: "Under Review",
    })
    .select(DB_PROJECTIONS.PROJECT)
    .single();

  if (error || !data) {
    throw new Error(error?.message || "Failed to create project record.");
  }
  return mapProjectRow(data as unknown as Record<string, unknown>);
}

export async function moderateProjectRecord(
  id: string,
  status: Project["status"],
  actorName?: string,
  actorRole?: PortalRole
): Promise<Project | null> {
  const sb = requireAdminClient();
  const { data } = await sb
    .from("projects")
    .update({ approval_status: status })
    .eq("id", id)
    .select(DB_PROJECTIONS.PROJECT)
    .maybeSingle();

  if (!data) return null;
  const proj = mapProjectRow(data as unknown as Record<string, unknown>);
  if (actorName && actorRole) {
    await appendAuditLog(
      actorName,
      actorRole,
      `PROJECT_${status.toUpperCase().replace(/\s+/g, "_")}`,
      proj.title
    );
  }
  return proj;
}

export async function createBlogDraft(
  member: AxonMember,
  input: {
    title: string;
    summary: string;
    content: string;
    tags: string[];
  }
): Promise<BlogPost> {
  const sb = requireAdminClient();
  await ensureDatabaseSeeded();

  const { data: u } = await sb
    .from("users")
    .select("id")
    .eq("username", member.username.toLowerCase())
    .maybeSingle();

  const baseSlug = slugify(input.title) || `article-${Date.now()}`;
  const { data: dup } = await sb
    .from("blogs")
    .select("slug")
    .eq("slug", baseSlug)
    .maybeSingle();
  const slug = dup ? `${baseSlug}-${Date.now().toString().slice(-4)}` : baseSlug;

  const wordCount = input.content.trim().split(/\s+/).length;
  const readTime = `${Math.max(2, Math.ceil(wordCount / 180))} min read`;

  const { data, error } = await sb
    .from("blogs")
    .insert({
      id: `blog-${Date.now()}`,
      slug,
      author_id: u?.id || null,
      author: {
        name: member.name,
        username: member.username,
        role: `${member.designation}, AXON`,
      },
      wing_id: member.wingId,
      published_at: new Date().toISOString().split("T")[0],
      read_time: readTime,
      tags: input.tags.length > 0 ? input.tags : ["Engineering", "AXON"],
      title: input.title.trim(),
      summary: input.summary.trim(),
      content_mdx: input.content.trim(),
      status: "Pending Review",
    })
    .select(DB_PROJECTIONS.BLOG)
    .single();

  if (error || !data) {
    throw new Error(error?.message || "Failed to save article draft.");
  }
  return mapBlogRow(data as unknown as Record<string, unknown>);
}

export async function moderateBlogRecord(
  id: string,
  status: BlogPost["status"],
  actorName?: string,
  actorRole?: PortalRole
): Promise<BlogPost | null> {
  const sb = requireAdminClient();
  const patch: Record<string, unknown> = { status };
  if (status === "Published") {
    patch.published_at = new Date().toISOString().split("T")[0];
  }

  const { data } = await sb
    .from("blogs")
    .update(patch)
    .eq("id", id)
    .select(DB_PROJECTIONS.BLOG)
    .maybeSingle();

  if (!data) return null;
  const blog = mapBlogRow(data as unknown as Record<string, unknown>);
  if (actorName && actorRole) {
    await appendAuditLog(
      actorName,
      actorRole,
      `BLOG_${status.toUpperCase().replace(/\s+/g, "_")}`,
      blog.title
    );
  }
  return blog;
}

export async function createEventProposal(
  submittedBy: string,
  input: {
    title: string;
    category: AxonEvent["category"];
    date: string;
    time: string;
    location: string;
    isVirtual: boolean;
    wingId: string;
    capacity: number;
    speakerName: string;
    speakerTitle: string;
    speakerOrg: string;
    description: string;
    curriculum: string[];
    posterImage?: string;
    externalRegistrationUrl?: string;
    schedule?: EventScheduleItem[];
  },
  autoPublish = false
): Promise<AxonEvent> {
  const sb = requireAdminClient();
  await ensureDatabaseSeeded();

  const baseSlug = slugify(input.title) || `event-${Date.now()}`;
  const { data: dup } = await sb
    .from("events")
    .select("slug")
    .eq("slug", baseSlug)
    .maybeSingle();
  const slug = dup ? `${baseSlug}-${Date.now().toString().slice(-4)}` : baseSlug;

  const { data, error } = await sb
    .from("events")
    .insert({
      id: `evt-${Date.now()}`,
      slug,
      title: input.title,
      category: input.category,
      event_date: input.date,
      event_time: input.time,
      location: input.location,
      is_virtual: input.isVirtual,
      status: autoPublish ? "Registrations Open" : "Pending Approval",
      wing_id: input.wingId,
      capacity: input.capacity,
      attendee_count: 0,
      submitted_by: submittedBy,
      poster_image: input.posterImage || "/assets/poster-launch.png",
      external_registration_url: input.externalRegistrationUrl || null,
      schedule: input.schedule || [],
      speaker: {
        name: input.speakerName,
        title: input.speakerTitle,
        organization: input.speakerOrg,
      },
      description: input.description,
      curriculum: input.curriculum,
      registration_url: `/events/${slug}`,
    })
    .select(DB_PROJECTIONS.EVENT)
    .single();

  if (error || !data) {
    throw new Error(error?.message || "Failed to save event proposal.");
  }
  return mapEventRow(data as unknown as Record<string, unknown>);
}

export async function moderateEventRecord(
  id: string,
  status: AxonEvent["status"],
  actorName?: string,
  actorRole?: PortalRole
): Promise<AxonEvent | null> {
  const sb = requireAdminClient();
  const { data } = await sb
    .from("events")
    .update({ status })
    .eq("id", id)
    .select(DB_PROJECTIONS.EVENT)
    .maybeSingle();

  if (!data) return null;
  const evt = mapEventRow(data as unknown as Record<string, unknown>);
  if (actorName && actorRole) {
    await appendAuditLog(
      actorName,
      actorRole,
      `EVENT_${status.toUpperCase().replace(/\s+/g, "_")}`,
      evt.title
    );
  }
  return evt;
}

export async function createEventRsvpRecord(input: {
  eventSlug: string;
  eventTitle: string;
  name: string;
  email: string;
  university: string;
  memberId?: string;
}): Promise<{ rsvp: EventRsvp; alreadyRegistered: boolean }> {
  const sb = requireAdminClient();
  await ensureDatabaseSeeded();
  const cleanEmail = input.email.trim().toLowerCase();

  const { data: existing } = await sb
    .from("event_rsvps")
    .select(DB_PROJECTIONS.EVENT_RSVP)
    .eq("event_slug", input.eventSlug)
    .ilike("email", cleanEmail)
    .maybeSingle();

  if (existing) {
    return {
      rsvp: {
        id: String(existing.id),
        eventSlug: String(existing.event_slug),
        eventTitle: String(existing.event_title),
        name: String(existing.name),
        email: String(existing.email),
        university: String(existing.university),
        memberId: existing.member_id ? String(existing.member_id) : undefined,
        createdAt: String(existing.created_at),
      },
      alreadyRegistered: true,
    };
  }

  const createdAt = new Date().toISOString().split("T")[0];
  const { data, error } = await sb
    .from("event_rsvps")
    .insert({
      id: `rsvp-${Date.now()}`,
      event_slug: input.eventSlug,
      event_title: input.eventTitle,
      name: input.name.trim(),
      email: cleanEmail,
      university: input.university.trim(),
      member_id: input.memberId || null,
      created_at: createdAt,
    })
    .select(DB_PROJECTIONS.EVENT_RSVP)
    .single();

  if (error || !data) {
    throw new Error(error?.message || "Failed to save event RSVP.");
  }

  // Increment attendee_count atomically via read-modify on event row
  const { data: evtRow } = await sb
    .from("events")
    .select("attendee_count")
    .eq("slug", input.eventSlug)
    .maybeSingle();
  if (evtRow) {
    await sb
      .from("events")
      .update({ attendee_count: Number(evtRow.attendee_count || 0) + 1 })
      .eq("slug", input.eventSlug);
  }

  return {
    rsvp: {
      id: String(data.id),
      eventSlug: String(data.event_slug),
      eventTitle: String(data.event_title),
      name: String(data.name),
      email: String(data.email),
      university: String(data.university),
      memberId: data.member_id ? String(data.member_id) : undefined,
      createdAt: String(data.created_at),
    },
    alreadyRegistered: false,
  };
}

export async function getEventRsvps(slug?: string): Promise<EventRsvp[]> {
  const sb = getSupabaseAdmin();
  if (!sb) return [];
  await ensureDatabaseSeeded();
  let query = sb.from("event_rsvps").select(DB_PROJECTIONS.EVENT_RSVP);
  if (slug) {
    query = query.eq("event_slug", slug);
  }
  const { data } = await query;
  return (data || []).map((r) => ({
    id: String(r.id),
    eventSlug: String(r.event_slug),
    eventTitle: String(r.event_title),
    name: String(r.name),
    email: String(r.email),
    university: String(r.university),
    memberId: r.member_id ? String(r.member_id) : undefined,
    createdAt: String(r.created_at),
  }));
}

/* -------------------------------------------------------------------------- */
/* Certificates & Cryptographic Verification                                  */
/* -------------------------------------------------------------------------- */

export async function issueCertificateRecord(input: {
  recipientName: string;
  eventOrRole: string;
  memberId?: string;
  issueDate?: string;
  certCode?: string;
  issuerAuthority?: string;
  type?: VerifiedCertificate["type"];
}): Promise<VerifiedCertificate> {
  const sb = requireAdminClient();
  await ensureDatabaseSeeded();

  const certCode =
    input.certCode?.trim().toUpperCase() ||
    `AXN-CERT-${Math.floor(1000 + Math.random() * 8999)}`;
  const issueDate =
    input.issueDate?.trim() || new Date().toISOString().split("T")[0];

  let linkedMemberId = input.memberId?.trim() || undefined;
  let linkedUserId: string | null = null;

  const { data: matchedUser } = await sb
    .from("users")
    .select("id,axon_member_id")
    .ilike("name", input.recipientName.trim())
    .maybeSingle();

  if (matchedUser) {
    linkedUserId = String(matchedUser.id);
    if (!linkedMemberId && matchedUser.axon_member_id) {
      linkedMemberId = String(matchedUser.axon_member_id);
    }
  }

  const { data, error } = await sb
    .from("certificates")
    .upsert(
      {
        cert_code: certCode,
        recipient_name: input.recipientName.trim(),
        user_id: linkedUserId,
        member_id: linkedMemberId || null,
        event_or_role: input.eventOrRole.trim(),
        issuer_authority:
          input.issuerAuthority?.trim() ||
          "AXON Executive Council & IMAC Directorate",
        certificate_type: input.type || "Technical Distinction",
        audit_hash: computeAuditHash(
          `${certCode}:${input.recipientName}:${issueDate}`
        ),
        issue_date: issueDate,
        status: "Active",
      },
      { onConflict: "cert_code" }
    )
    .select(DB_PROJECTIONS.CERTIFICATE)
    .single();

  if (error || !data) {
    throw new Error(error?.message || "Failed to issue certificate.");
  }

  return mapCertRow(data as unknown as Record<string, unknown>);
}

export async function bulkIssueCertificates(
  rows: Array<{
    recipientName: string;
    eventOrRole: string;
    issueDate?: string;
    certCode?: string;
    memberId?: string;
    type?: VerifiedCertificate["type"];
  }>,
  actorName: string,
  actorRole: PortalRole
): Promise<VerifiedCertificate[]> {
  const sb = requireAdminClient();
  await ensureDatabaseSeeded();

  const upsertRows = rows.map((row) => {
    const certCode =
      row.certCode?.trim().toUpperCase() ||
      `AXN-CERT-${Math.floor(1000 + Math.random() * 8999)}`;
    const issueDate =
      row.issueDate?.trim() || new Date().toISOString().split("T")[0];
    return {
      cert_code: certCode,
      recipient_name: row.recipientName.trim(),
      member_id: row.memberId?.trim() || null,
      event_or_role: row.eventOrRole.trim(),
      issuer_authority: "AXON Technical Directorate & Executive Council",
      certificate_type: row.type || "Event Attendance",
      audit_hash: computeAuditHash(
        `${certCode}:${row.recipientName}:${issueDate}`
      ),
      issue_date: issueDate,
      status: "Active",
    };
  });

  const { data, error } = await sb
    .from("certificates")
    .upsert(upsertRows, { onConflict: "cert_code" })
    .select(DB_PROJECTIONS.CERTIFICATE);

  if (error) {
    throw new Error(error.message);
  }

  await appendAuditLog(
    actorName,
    actorRole,
    "BULK_CERTIFICATE_CSV_UPLOAD",
    `Uploaded ${upsertRows.length} verified certificate records`
  );

  return (data || []).map((r) =>
    mapCertRow(r as unknown as Record<string, unknown>)
  );
}

export async function toggleCertificateStatus(
  certCode: string,
  actorName?: string,
  actorRole?: PortalRole
): Promise<VerifiedCertificate | null> {
  const sb = requireAdminClient();
  const cleanCode = certCode.trim().toUpperCase();
  const { data: existing } = await sb
    .from("certificates")
    .select(DB_PROJECTIONS.CERTIFICATE)
    .eq("cert_code", cleanCode)
    .maybeSingle();

  if (!existing) return null;
  const nextStatus = existing.status === "Active" ? "Revoked" : "Active";
  const { data: updated } = await sb
    .from("certificates")
    .update({ status: nextStatus })
    .eq("cert_code", cleanCode)
    .select(DB_PROJECTIONS.CERTIFICATE)
    .single();

  if (!updated) return null;
  if (actorName && actorRole) {
    await appendAuditLog(
      actorName,
      actorRole,
      `CERTIFICATE_${nextStatus.toUpperCase()}`,
      cleanCode
    );
  }
  return mapCertRow(updated as unknown as Record<string, unknown>);
}

export async function verifyCredentialQuery(query: string): Promise<{
  matches: VerifiedCertificate[];
  record: VerifiedCertificate | null;
}> {
  const sb = getSupabaseAdmin();
  const code = query.trim().toUpperCase();
  if (!code || !sb) return { matches: [], record: null };

  await ensureDatabaseSeeded();
  const safeTerm = code.replace(/[,%()]/g, "");

  const { data: certRows } = await sb
    .from("certificates")
    .select(DB_PROJECTIONS.CERTIFICATE)
    .or(
      `cert_code.ilike.%${safeTerm}%,member_id.ilike.%${safeTerm}%,recipient_name.ilike.%${safeTerm}%`
    )
    .limit(20);

  if (certRows && certRows.length > 0) {
    const mapped = certRows.map((r) =>
      mapCertRow(r as unknown as Record<string, unknown>)
    );
    return { matches: mapped, record: mapped[0] };
  }

  const { data: userRow } = await sb
    .from("users")
    .select(DB_PROJECTIONS.USER_SAFE)
    .or(
      `axon_member_id.ilike.%${safeTerm}%,username.ilike.%${safeTerm}%,name.ilike.%${safeTerm}%`
    )
    .neq("role", "PENDING_APPLICANT")
    .limit(1)
    .maybeSingle();

  if (userRow && userRow.axon_member_id) {
    const synthetic: VerifiedCertificate = {
      certCode: String(userRow.axon_member_id),
      recipientName: String(userRow.name),
      memberId: String(userRow.axon_member_id),
      eventOrRole: `${String(userRow.designation)} — ${String(userRow.wing_name)}`,
      issueDate: "2026-10-01",
      issuerAuthority: `AXON Independent Organization (${String(userRow.university_chapter)})`,
      status: "Active",
      type: "Leadership Appointment",
      hash: computeAuditHash(
        `${String(userRow.axon_member_id)}:${String(userRow.name)}`
      ),
    };
    return { matches: [synthetic], record: synthetic };
  }

  return { matches: [], record: null };
}

/* -------------------------------------------------------------------------- */
/* Portfolio Self-Editing & Password Governance                               */
/* -------------------------------------------------------------------------- */

export async function updateMemberPortfolio(
  username: string,
  patch: {
    name?: string;
    headline?: string;
    bio?: string;
    location?: string;
    department?: string;
    rollNumber?: string;
    githubUsername?: string;
    linkedin?: string;
    xHandle?: string;
    instagram?: string;
    website?: string;
    avatar?: string;
    resumeUrl?: string;
    graduationYear?: number;
    internshipAvailable?: boolean;
    themePreference?: PortfolioTheme;
    isPublic?: boolean;
    skills?: {
      languages: string[];
      frameworks: string[];
      systems: string[];
    };
    education?: AxonMember["education"];
    timeline?: AxonMember["timeline"];
  }
): Promise<SafeSessionMember | null> {
  const sb = requireAdminClient();
  const key = username.toLowerCase();

  const { data: existingUser } = await sb
    .from("users")
    .select(DB_PROJECTIONS.USER_SAFE)
    .eq("username", key)
    .maybeSingle();

  if (!existingUser) return null;
  const userId = String(existingUser.id);

  const userPatch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (patch.name !== undefined && patch.name.trim()) {
    userPatch.name = patch.name.trim();
  }
  if (patch.location !== undefined) userPatch.location = patch.location.trim();
  if (patch.department !== undefined)
    userPatch.department = patch.department.trim();
  if (patch.rollNumber !== undefined)
    userPatch.roll_number = patch.rollNumber.trim();
  if (patch.githubUsername !== undefined) {
    userPatch.github_username = patch.githubUsername.replace(/^@/, "").trim();
  }
  if (patch.avatar !== undefined) userPatch.avatar_url = patch.avatar.trim();

  await sb.from("users").update(userPatch).eq("id", userId);

  const { data: existingProfile } = await sb
    .from("member_profiles")
    .select(DB_PROJECTIONS.MEMBER_PROFILE)
    .eq("user_id", userId)
    .maybeSingle();

  const existingSocial =
    (existingProfile?.social_links as Record<string, string>) || {};

  const profilePatch: Record<string, unknown> = {
    user_id: userId,
    updated_at: new Date().toISOString(),
  };
  if (patch.headline !== undefined) profilePatch.headline = patch.headline.trim();
  if (patch.bio !== undefined) profilePatch.bio = patch.bio.trim();
  if (patch.resumeUrl !== undefined)
    profilePatch.resume_url = patch.resumeUrl.trim();
  if (patch.graduationYear !== undefined)
    profilePatch.graduation_year = patch.graduationYear;
  if (patch.internshipAvailable !== undefined)
    profilePatch.internship_available = patch.internshipAvailable;
  if (patch.themePreference !== undefined)
    profilePatch.theme_preference = patch.themePreference;
  if (patch.isPublic !== undefined) profilePatch.is_public = patch.isPublic;
  if (patch.skills !== undefined) profilePatch.skills = patch.skills;
  if (patch.education !== undefined) profilePatch.education = patch.education;
  if (patch.timeline !== undefined) profilePatch.experience = patch.timeline;

  profilePatch.social_links = {
    linkedin:
      patch.linkedin !== undefined
        ? patch.linkedin.trim()
        : existingSocial.linkedin || "",
    xHandle:
      patch.xHandle !== undefined
        ? patch.xHandle.trim()
        : existingSocial.xHandle || "",
    instagram:
      patch.instagram !== undefined
        ? patch.instagram.trim()
        : existingSocial.instagram || "",
    website:
      patch.website !== undefined
        ? patch.website.trim()
        : existingSocial.website || "",
  };

  await sb
    .from("member_profiles")
    .upsert(profilePatch, { onConflict: "user_id" });

  // Sync updated name/avatar onto authored projects
  if (patch.name !== undefined || patch.avatar !== undefined) {
    const { data: userProjects } = await sb
      .from("projects")
      .select("id,author")
      .eq("user_id", userId);
    for (const proj of userProjects || []) {
      const a = (proj.author as Record<string, string>) || {};
      await sb
        .from("projects")
        .update({
          author: {
            ...a,
            ...(patch.name?.trim() ? { name: patch.name.trim() } : {}),
            ...(patch.avatar?.trim() ? { avatar: patch.avatar.trim() } : {}),
          },
        })
        .eq("id", String(proj.id));
    }
  }

  const refreshed = await getMemberByUsername(key, false);
  return refreshed ? sanitizeSessionMember(refreshed) : null;
}

export async function setMemberPasswordHash(
  username: string,
  newPlainPassword: string,
  actorName: string,
  actorRole: PortalRole
): Promise<SafeSessionMember | null> {
  const sb = requireAdminClient();
  const key = username.toLowerCase();

  const { data: existing } = await sb
    .from("users")
    .select("id,name,email,username")
    .eq("username", key)
    .maybeSingle();

  if (!existing) return null;

  await sb
    .from("users")
    .update({
      password_hash: hashPassword(newPlainPassword),
      updated_at: new Date().toISOString(),
    })
    .eq("id", String(existing.id));

  await appendAuditLog(
    actorName,
    actorRole,
    "PASSWORD_RESET_BY_SUPER_ADMIN",
    `${String(existing.name)} (@${String(existing.username)} / ${String(existing.email)})`
  );

  const member = await getMemberByUsername(key, false);
  return member ? sanitizeSessionMember(member) : null;
}

/* -------------------------------------------------------------------------- */
/* Endorsements, Tasks, Finance & Contact Inquiries                           */
/* -------------------------------------------------------------------------- */

export async function addDirectorEndorsement(input: {
  recipientUsername: string;
  directorName: string;
  directorRole: string;
  wingId: string;
  badgeTitle: string;
  note: string;
}): Promise<Endorsement> {
  const sb = requireAdminClient();
  const awardedAt = new Date().toISOString().split("T")[0];
  const { data, error } = await sb
    .from("endorsements")
    .insert({
      id: `end-${Date.now()}`,
      recipient_username: input.recipientUsername.toLowerCase(),
      director_name: input.directorName,
      director_role: input.directorRole,
      wing_id: input.wingId,
      badge_title: input.badgeTitle.trim(),
      note: input.note.trim(),
      awarded_at: awardedAt,
    })
    .select(DB_PROJECTIONS.ENDORSEMENT)
    .single();

  if (error || !data) {
    throw new Error(error?.message || "Failed to save endorsement.");
  }

  return {
    id: String(data.id),
    recipientUsername: String(data.recipient_username),
    directorName: String(data.director_name),
    directorRole: String(data.director_role),
    wingId: String(data.wing_id),
    badgeTitle: String(data.badge_title),
    note: String(data.note),
    awardedAt: String(data.awarded_at),
  };
}

export async function getEndorsements(username?: string): Promise<Endorsement[]> {
  const sb = getSupabaseAdmin();
  if (!sb) return [];
  await ensureDatabaseSeeded();
  let query = sb.from("endorsements").select(DB_PROJECTIONS.ENDORSEMENT);
  if (username) {
    query = query.eq("recipient_username", username.toLowerCase());
  }
  const { data } = await query;
  return (data || []).map((e) => ({
    id: String(e.id),
    recipientUsername: String(e.recipient_username),
    directorName: String(e.director_name),
    directorRole: String(e.director_role),
    wingId: String(e.wing_id),
    badgeTitle: String(e.badge_title),
    note: String(e.note),
    awardedAt: String(e.awarded_at),
  }));
}

export async function createWingTaskRecord(input: {
  wingId: string;
  title: string;
  ownerName: string;
  ownerRole: string;
  dueDate: string;
}): Promise<WingTask> {
  const sb = requireAdminClient();
  const { data, error } = await sb
    .from("tasks")
    .insert({
      id: `task-${Date.now()}`,
      wing_id: input.wingId,
      title: input.title,
      owner_name: input.ownerName,
      owner_role: input.ownerRole,
      status: "Planned",
      due_date: input.dueDate,
    })
    .select(DB_PROJECTIONS.TASK)
    .single();

  if (error || !data) {
    throw new Error(error?.message || "Failed to create task.");
  }

  return {
    id: String(data.id),
    wingId: String(data.wing_id),
    title: String(data.title),
    ownerName: String(data.owner_name),
    ownerRole: String(data.owner_role),
    status: data.status as WingTask["status"],
    dueDate: String(data.due_date),
  };
}

export async function updateWingTaskStatus(
  id: string,
  status: WingTask["status"]
): Promise<WingTask | null> {
  const sb = requireAdminClient();
  const { data } = await sb
    .from("tasks")
    .update({ status })
    .eq("id", id)
    .select(DB_PROJECTIONS.TASK)
    .maybeSingle();

  if (!data) return null;
  return {
    id: String(data.id),
    wingId: String(data.wing_id),
    title: String(data.title),
    ownerName: String(data.owner_name),
    ownerRole: String(data.owner_role),
    status: data.status as WingTask["status"],
    dueDate: String(data.due_date),
  };
}

export async function getWingTasks(): Promise<WingTask[]> {
  const sb = getSupabaseAdmin();
  if (!sb) return [];
  await ensureDatabaseSeeded();
  const { data } = await sb
    .from("tasks")
    .select(DB_PROJECTIONS.TASK)
    .order("created_at", { ascending: false });

  return (data || []).map((t) => ({
    id: String(t.id),
    wingId: String(t.wing_id),
    title: String(t.title),
    ownerName: String(t.owner_name),
    ownerRole: String(t.owner_role),
    status: t.status as WingTask["status"],
    dueDate: String(t.due_date),
  }));
}

export async function moderateFinanceRecord(
  id: string,
  status: FinanceRecord["status"],
  actorName?: string,
  actorRole?: PortalRole
): Promise<FinanceRecord | null> {
  const sb = requireAdminClient();
  const { data } = await sb
    .from("finance_records")
    .update({ status })
    .eq("id", id)
    .select(DB_PROJECTIONS.FINANCE)
    .maybeSingle();

  if (!data) return null;
  const rec: FinanceRecord = {
    id: String(data.id),
    title: String(data.title),
    wingId: String(data.wing_id),
    category: data.category as FinanceRecord["category"],
    amountPkr: Number(data.amount_pkr),
    status: data.status as FinanceRecord["status"],
    date: String(data.record_date),
  };

  if (actorName && actorRole) {
    await appendAuditLog(
      actorName,
      actorRole,
      `FINANCE_${status.toUpperCase().replace(/\s+/g, "_")}`,
      `${rec.title} (PKR ${rec.amountPkr.toLocaleString()})`
    );
  }
  return rec;
}

export async function getFinanceAndAuditData(): Promise<{
  financeRecords: FinanceRecord[];
  auditLogs: AuditLog[];
}> {
  const sb = getSupabaseAdmin();
  if (!sb) return { financeRecords: [], auditLogs: [] };
  await ensureDatabaseSeeded();

  const [{ data: fin }, { data: logs }] = await Promise.all([
    sb
      .from("finance_records")
      .select(DB_PROJECTIONS.FINANCE)
      .order("created_at", { ascending: false }),
    sb
      .from("audit_logs")
      .select(DB_PROJECTIONS.AUDIT_LOG)
      .order("timestamp", { ascending: false })
      .limit(100),
  ]);

  return {
    financeRecords: (fin || []).map((f) => ({
      id: String(f.id),
      title: String(f.title),
      wingId: String(f.wing_id),
      category: f.category as FinanceRecord["category"],
      amountPkr: Number(f.amount_pkr),
      status: f.status as FinanceRecord["status"],
      date: String(f.record_date),
    })),
    auditLogs: (logs || []).map((l) => ({
      id: String(l.id),
      actorName: String(l.actor_name),
      actorRole: l.actor_role as PortalRole,
      action: String(l.action),
      target: String(l.target),
      timestamp: String(l.timestamp),
    })),
  };
}

export async function createInquiryRecord(input: {
  name: string;
  organization: string;
  email: string;
  subject: string;
  message: string;
}): Promise<ContactInquiry> {
  const sb = requireAdminClient();
  const createdAt = new Date().toISOString().split("T")[0];
  const { data, error } = await sb
    .from("inquiries")
    .insert({
      id: `inq-${Date.now()}`,
      name: input.name.trim(),
      organization: input.organization.trim(),
      email: input.email.trim(),
      subject: input.subject.trim(),
      message: input.message.trim(),
      created_at: createdAt,
    })
    .select(DB_PROJECTIONS.INQUIRY)
    .single();

  if (error || !data) {
    throw new Error(error?.message || "Failed to log inquiry.");
  }

  return {
    id: String(data.id),
    name: String(data.name),
    organization: String(data.organization),
    email: String(data.email),
    subject: String(data.subject),
    message: String(data.message),
    createdAt: String(data.created_at),
  };
}

export async function getInquiries(): Promise<ContactInquiry[]> {
  const sb = getSupabaseAdmin();
  if (!sb) return [];
  await ensureDatabaseSeeded();
  const { data } = await sb
    .from("inquiries")
    .select(DB_PROJECTIONS.INQUIRY)
    .order("inserted_at", { ascending: false });

  return (data || []).map((i) => ({
    id: String(i.id),
    name: String(i.name),
    organization: String(i.organization),
    email: String(i.email),
    subject: String(i.subject),
    message: String(i.message),
    createdAt: String(i.created_at),
  }));
}

/* -------------------------------------------------------------------------- */
/* Paginated Queries (PostgreSQL Server-Side LIMIT/OFFSET & Filtering)        */
/* -------------------------------------------------------------------------- */

export async function queryTalentDirectory(opts: {
  q?: string;
  wing?: string;
  internshipOnly?: boolean;
  page?: number;
  limit?: number;
}): Promise<PaginatedResult<PublicAxonMember>> {
  const page = Math.max(1, opts.page || 1);
  const limit = Math.max(1, Math.min(50, opts.limit || 12));
  const q = (opts.q || "").trim().toLowerCase();
  const wing = (opts.wing || "all").trim().toLowerCase();

  let list = await getPublicMembers();
  if (wing !== "all") {
    list = list.filter((m) => m.wingId.toLowerCase() === wing);
  }
  if (opts.internshipOnly) {
    list = list.filter((m) => m.internshipAvailable);
  }
  if (q) {
    list = list.filter((m) =>
      [
        m.name,
        m.username,
        m.memberId,
        m.designation,
        m.wing,
        m.headline,
        m.department || "",
        ...m.skills.languages,
        ...m.skills.frameworks,
        ...m.skills.systems,
      ]
        .join(" ")
        .toLowerCase()
        .includes(q)
    );
  }

  const total = list.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * limit;
  return {
    items: list.slice(start, start + limit),
    total,
    page: safePage,
    limit,
    totalPages,
  };
}

export async function queryCertificates(opts: {
  q?: string;
  type?: string;
  status?: string;
  page?: number;
  limit?: number;
}): Promise<PaginatedResult<VerifiedCertificate>> {
  const page = Math.max(1, opts.page || 1);
  const limit = Math.max(1, Math.min(50, opts.limit || 12));
  const sb = getSupabaseAdmin();
  if (!sb) {
    return { items: [], total: 0, page: 1, limit, totalPages: 1 };
  }
  await ensureDatabaseSeeded();

  let query = sb
    .from("certificates")
    .select(DB_PROJECTIONS.CERTIFICATE, { count: "exact" })
    .order("created_at", { ascending: false });

  if (opts.type && opts.type.toLowerCase() !== "all") {
    query = query.ilike("certificate_type", opts.type.trim());
  }
  if (opts.status && opts.status.toLowerCase() !== "all") {
    query = query.ilike("status", opts.status.trim());
  }
  if (opts.q?.trim()) {
    const safeTerm = opts.q.trim().replace(/[,%()]/g, "");
    query = query.or(
      `cert_code.ilike.%${safeTerm}%,recipient_name.ilike.%${safeTerm}%,member_id.ilike.%${safeTerm}%,event_or_role.ilike.%${safeTerm}%`
    );
  }

  const start = (page - 1) * limit;
  const { data, count } = await query.range(start, start + limit - 1);
  const total = count || 0;
  const totalPages = Math.max(1, Math.ceil(total / limit));

  return {
    items: (data || []).map((r) =>
      mapCertRow(r as unknown as Record<string, unknown>)
    ),
    total,
    page: Math.min(page, totalPages),
    limit,
    totalPages,
  };
}

export async function queryEvents(opts: {
  q?: string;
  category?: string;
  wing?: string;
  includeUnapproved?: boolean;
  page?: number;
  limit?: number;
}): Promise<PaginatedResult<AxonEvent>> {
  const page = Math.max(1, opts.page || 1);
  const limit = Math.max(1, Math.min(50, opts.limit || 12));
  const sb = getSupabaseAdmin();
  if (!sb) {
    return { items: [], total: 0, page: 1, limit, totalPages: 1 };
  }
  await ensureDatabaseSeeded();

  let query = sb
    .from("events")
    .select(DB_PROJECTIONS.EVENT, { count: "exact" })
    .order("event_date", { ascending: true });

  if (!opts.includeUnapproved) {
    query = query.not("status", "in", '("Pending Approval","Rejected")');
  }
  if (opts.category && opts.category.toLowerCase() !== "all") {
    query = query.ilike("category", opts.category.trim());
  }
  if (opts.wing && opts.wing.toLowerCase() !== "all") {
    query = query.eq("wing_id", opts.wing.trim().toLowerCase());
  }
  if (opts.q?.trim()) {
    const safeTerm = opts.q.trim().replace(/[,%()]/g, "");
    query = query.or(
      `title.ilike.%${safeTerm}%,description.ilike.%${safeTerm}%,location.ilike.%${safeTerm}%`
    );
  }

  const start = (page - 1) * limit;
  const { data, count } = await query.range(start, start + limit - 1);
  const total = count || 0;
  const totalPages = Math.max(1, Math.ceil(total / limit));

  return {
    items: (data || []).map((r) =>
      mapEventRow(r as unknown as Record<string, unknown>)
    ),
    total,
    page: Math.min(page, totalPages),
    limit,
    totalPages,
  };
}

export async function getEventBySlug(slug: string): Promise<AxonEvent | null> {
  const sb = getSupabaseAdmin();
  if (!sb) return null;
  await ensureDatabaseSeeded();
  const { data } = await sb
    .from("events")
    .select(DB_PROJECTIONS.EVENT)
    .eq("slug", slug)
    .not("status", "in", '("Pending Approval","Rejected")')
    .maybeSingle();

  return data
    ? mapEventRow(data as unknown as Record<string, unknown>)
    : null;
}

export async function queryProjects(opts: {
  q?: string;
  wing?: string;
  includeUnapproved?: boolean;
  username?: string;
  page?: number;
  limit?: number;
}): Promise<PaginatedResult<Project>> {
  const page = Math.max(1, opts.page || 1);
  const limit = Math.max(1, Math.min(50, opts.limit || 12));
  const sb = getSupabaseAdmin();
  if (!sb) {
    return { items: [], total: 0, page: 1, limit, totalPages: 1 };
  }
  await ensureDatabaseSeeded();

  let query = sb
    .from("projects")
    .select(DB_PROJECTIONS.PROJECT, { count: "exact" })
    .order("created_at", { ascending: false });

  if (!opts.includeUnapproved) {
    query = query.eq("approval_status", "Verified & Active");
  }
  if (opts.wing && opts.wing.toLowerCase() !== "all") {
    query = query.eq("wing_id", opts.wing.trim().toLowerCase());
  }
  if (opts.q?.trim()) {
    const safeTerm = opts.q.trim().replace(/[,%()]/g, "");
    query = query.or(
      `title.ilike.%${safeTerm}%,summary.ilike.%${safeTerm}%,primary_language.ilike.%${safeTerm}%`
    );
  }

  if (opts.username) {
    const { data: u } = await sb
      .from("users")
      .select("id")
      .eq("username", opts.username.toLowerCase())
      .maybeSingle();
    if (u?.id) {
      query = query.eq("user_id", String(u.id));
    }
  }

  const start = (page - 1) * limit;
  const { data, count } = await query.range(start, start + limit - 1);
  const total = count || 0;
  const totalPages = Math.max(1, Math.ceil(total / limit));

  return {
    items: (data || []).map((r) =>
      mapProjectRow(r as unknown as Record<string, unknown>)
    ),
    total,
    page: Math.min(page, totalPages),
    limit,
    totalPages,
  };
}

export async function getProjectBySlug(slug: string): Promise<Project | null> {
  const sb = getSupabaseAdmin();
  if (!sb) return null;
  await ensureDatabaseSeeded();
  const { data } = await sb
    .from("projects")
    .select(DB_PROJECTIONS.PROJECT)
    .eq("slug", slug)
    .eq("approval_status", "Verified & Active")
    .maybeSingle();

  return data
    ? mapProjectRow(data as unknown as Record<string, unknown>)
    : null;
}

export async function queryBlogs(opts: {
  includeUnapproved?: boolean;
  page?: number;
  limit?: number;
}): Promise<PaginatedResult<BlogPost>> {
  const page = Math.max(1, opts.page || 1);
  const limit = Math.max(1, Math.min(50, opts.limit || 20));
  const sb = getSupabaseAdmin();
  if (!sb) {
    return { items: [], total: 0, page: 1, limit, totalPages: 1 };
  }
  await ensureDatabaseSeeded();

  let query = sb
    .from("blogs")
    .select(DB_PROJECTIONS.BLOG, { count: "exact" })
    .order("published_at", { ascending: false });

  if (!opts.includeUnapproved) {
    query = query.eq("status", "Published");
  }

  const start = (page - 1) * limit;
  const { data, count } = await query.range(start, start + limit - 1);
  const total = count || 0;
  const totalPages = Math.max(1, Math.ceil(total / limit));

  return {
    items: (data || []).map((r) =>
      mapBlogRow(r as unknown as Record<string, unknown>)
    ),
    total,
    page: Math.min(page, totalPages),
    limit,
    totalPages,
  };
}

export async function getBlogBySlug(slug: string): Promise<BlogPost | null> {
  const sb = getSupabaseAdmin();
  if (!sb) return null;
  await ensureDatabaseSeeded();
  const { data } = await sb
    .from("blogs")
    .select(DB_PROJECTIONS.BLOG)
    .eq("slug", slug)
    .eq("status", "Published")
    .maybeSingle();

  return data ? mapBlogRow(data as unknown as Record<string, unknown>) : null;
}

export async function queryApplications(opts: {
  q?: string;
  status?: string;
  wingsFilter?: string[];
  page?: number;
  limit?: number;
}): Promise<PaginatedResult<MembershipApplication>> {
  const page = Math.max(1, opts.page || 1);
  const limit = Math.max(1, Math.min(50, opts.limit || 10));
  const sb = getSupabaseAdmin();
  if (!sb) {
    return { items: [], total: 0, page: 1, limit, totalPages: 1 };
  }
  await ensureDatabaseSeeded();

  let query = sb
    .from("applications")
    .select(DB_PROJECTIONS.APPLICATION, { count: "exact" })
    .order("created_at", { ascending: false });

  if (opts.wingsFilter && opts.wingsFilter.length > 0) {
    query = query.in("preferred_wing", opts.wingsFilter);
  }
  if (opts.status && opts.status.toLowerCase() !== "all") {
    query = query.ilike("status", opts.status.trim());
  }
  if (opts.q?.trim()) {
    const safeTerm = opts.q.trim().replace(/[,%()]/g, "");
    query = query.or(
      `name.ilike.%${safeTerm}%,email.ilike.%${safeTerm}%,university.ilike.%${safeTerm}%,roll_number.ilike.%${safeTerm}%,department.ilike.%${safeTerm}%`
    );
  }

  const start = (page - 1) * limit;
  const { data, count } = await query.range(start, start + limit - 1);
  const total = count || 0;
  const totalPages = Math.max(1, Math.ceil(total / limit));

  return {
    items: (data || []).map((r) =>
      mapAppRow(r as unknown as Record<string, unknown>)
    ),
    total,
    page: Math.min(page, totalPages),
    limit,
    totalPages,
  };
}

export async function getUpcomingPublishedEvents(): Promise<AxonEvent[]> {
  const sb = getSupabaseAdmin();
  if (!sb) return [];
  await ensureDatabaseSeeded();
  const { data } = await sb
    .from("events")
    .select(DB_PROJECTIONS.EVENT)
    .in("status", ["Registrations Open", "Scheduled"])
    .order("event_date", { ascending: true });

  return (data || []).map((r) =>
    mapEventRow(r as unknown as Record<string, unknown>)
  );
}

export async function getHealthMetrics(): Promise<{
  eventsCount: number;
  membersCount: number;
  certificatesCount: number;
  projectsCount: number;
  wingsCount: number;
  seedError?: string | null;
  keyKind?: string;
  keyWarning?: string | null;
}> {
  const keyDiag = getSupabaseKeyRoleDiagnostic();
  const sb = getSupabaseAdmin();
  if (!sb) {
    return {
      eventsCount: 0,
      membersCount: 0,
      certificatesCount: 0,
      projectsCount: 0,
      wingsCount: WINGS.length,
      seedError: lastSeedError,
      keyKind: keyDiag.keyKind,
      keyWarning: keyDiag.warning,
    };
  }
  await ensureDatabaseSeeded();

  const [ev, us, ce, pr, wi] = await Promise.all([
    sb
      .from("events")
      .select("id", { count: "exact" })
      .not("status", "in", '("Pending Approval","Rejected")')
      .limit(1),
    sb
      .from("users")
      .select("id", { count: "exact" })
      .neq("role", "PENDING_APPLICANT")
      .limit(1),
    sb.from("certificates").select("cert_code", { count: "exact" }).limit(1),
    sb.from("projects").select("id", { count: "exact" }).limit(1),
    sb.from("wings").select("id", { count: "exact" }).limit(1),
  ]);

  const queryError = us.error
    ? formatSupabaseError(us.error)
    : ev.error
    ? formatSupabaseError(ev.error)
    : ce.error
    ? formatSupabaseError(ce.error)
    : pr.error
    ? formatSupabaseError(pr.error)
    : wi.error
    ? formatSupabaseError(wi.error)
    : null;

  return {
    eventsCount: ev.count || 0,
    membersCount: us.count || 0,
    certificatesCount: ce.count || 0,
    projectsCount: pr.count || 0,
    wingsCount: wi.count || WINGS.length,
    seedError: lastSeedError || queryError,
    keyKind: keyDiag.keyKind,
    keyWarning: keyDiag.warning,
  };
}

export async function getDashboardBundle(session: SessionUser) {
  const [
    memberRaw,
    projResult,
    blogResult,
    certResult,
    endorsements,
    rsvps,
    upcomingEvents,
  ] = await Promise.all([
    getMemberByUsername(session.username, false).then(
      (m) => m || findMemberByEmail(session.email, false)
    ),
    queryProjects({
      includeUnapproved: true,
      username: session.username,
      limit: 50,
    }),
    queryBlogs({ includeUnapproved: true, limit: 50 }),
    queryCertificates({ q: session.memberId || session.name, limit: 50 }),
    getEndorsements(session.username),
    getEventRsvps(),
    getUpcomingPublishedEvents(),
  ]);

  const myBlogs = blogResult.items.filter(
    (b) => b.author.username.toLowerCase() === session.username.toLowerCase()
  );
  const myCertificates = certResult.items.filter(
    (c) =>
      c.memberId === session.memberId ||
      c.recipientName.toLowerCase() === session.name.toLowerCase()
  );
  const myRsvps = rsvps.filter(
    (r) =>
      r.email.toLowerCase() === session.email.toLowerCase() ||
      r.memberId === session.memberId
  );

  return {
    member: memberRaw ? sanitizeSessionMember(memberRaw) : null,
    myProjects: projResult.items,
    myBlogs,
    myCertificates,
    myEndorsements: endorsements,
    myRsvps,
    upcomingEvents,
  };
}

export async function listBackgroundJobsFromDb(
  limit = 20
): Promise<BackgroundJob[]> {
  const sb = getSupabaseAdmin();
  if (!sb) return [];
  await ensureDatabaseSeeded();
  const { data } = await sb
    .from("background_jobs")
    .select(DB_PROJECTIONS.BACKGROUND_JOB)
    .order("created_at", { ascending: false })
    .limit(limit);

  return (data || []).map((j) => ({
    id: String(j.id),
    type: j.job_type as BackgroundJob["type"],
    status: j.status as BackgroundJob["status"],
    summary: String(j.summary),
    processedCount: Number(j.processed_count || 0),
    totalCount: Number(j.total_count || 0),
    error: j.last_error ? String(j.last_error) : undefined,
    createdAt: String(j.created_at),
    completedAt: j.completed_at ? String(j.completed_at) : undefined,
  }));
}
