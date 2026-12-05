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
  NotificationItem,
  OrganizationSettings,
  PaginatedResult,
  PortalRole,
  PortfolioTheme,
  Project,
  PublicAxonMember,
  RoleHistoryEntry,
  SafeSessionMember,
  SessionUser,
  TaskPriority,
  UserFeaturePermissionOverrides,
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
import {
  DEFAULT_ORGANIZATION_SETTINGS,
  DEFAULT_ROLE_TITLES,
  canOpenInterviewDesk,
  normalizeTaskStatus,
  resolveFeaturePermissions,
  sanitizePublicMember,
  sanitizeSessionMember,
} from "@/lib/rbac";
import {
  DB_PROJECTIONS,
  getSupabaseAdmin,
  resolveSupabaseUrl,
  sanitizeEnvSecret,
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
  const key = sanitizeEnvSecret(process.env.SUPABASE_SERVICE_ROLE_KEY);
  const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const sanitized = sanitizeSupabaseUrl(rawUrl);
  const url = resolveSupabaseUrl(key);
  if (rawUrl && !sanitized && !url) {
    return {
      keyKind: "unknown",
      warning:
        "NEXT_PUBLIC_SUPABASE_URL must be your project API URL (https://<project-ref>.supabase.co), not a malformed or dashboard URL.",
    };
  }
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
      const usernameByDisplayName = new Map<string, string>(
        seededUsers.map((u) => [u.name.toLowerCase(), u.username.toLowerCase()])
      );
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
        reports_to_username: m.reportsTo
          ? usernameByDisplayName.get(m.reportsTo.toLowerCase()) || null
          : null,
        portal_responsibilities: m.portalResponsibilities || null,
        feature_permissions: {},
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
            gallery_urls: e.galleryUrls || [],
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
            application_code: a.applicationCode,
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
            description: t.description || "",
            owner_name: t.ownerName,
            owner_role: t.ownerRole,
            assigned_by: t.assignedBy || "",
            assigned_by_name: t.assignedByName || "",
            assigned_to: t.assignedTo || "",
            assigned_to_name: t.assignedToName || t.ownerName,
            status: t.status,
            due_date: t.dueDate,
          })),
          { onConflict: "id" }
        ),
        sb.from("organization_settings").upsert(
          {
            id: "default",
            top_title: DEFAULT_ORGANIZATION_SETTINGS.topTitle,
            role_titles: DEFAULT_ORGANIZATION_SETTINGS.roleTitles,
          },
          { onConflict: "id", ignoreDuplicates: true }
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
  const rbacRole = userRow.role as PortalRole;
  const wingId = String(userRow.wing_id || "technical");
  const featurePermissions =
    userRow.feature_permissions &&
    typeof userRow.feature_permissions === "object"
      ? (userRow.feature_permissions as UserFeaturePermissionOverrides)
      : undefined;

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
    reportsToUsername: userRow.reports_to_username
      ? String(userRow.reports_to_username)
      : undefined,
    portalResponsibilities: userRow.portal_responsibilities
      ? String(userRow.portal_responsibilities)
      : undefined,
    featurePermissions,
    resolvedPermissions: resolveFeaturePermissions(
      rbacRole,
      wingId,
      featurePermissions
    ),
    accountStatus:
      userRow.status === "removed" || userRow.status === "pending"
        ? (userRow.status as "removed" | "pending")
        : "approved",
    ...(includePasswordHash && userRow.password_hash
      ? { passwordHash: String(userRow.password_hash) }
      : {}),
    rbacRole,
    wing: String(userRow.wing_name || ""),
    wingId,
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
    galleryUrls: Array.isArray(r.gallery_urls)
      ? (r.gallery_urls as string[])
      : [],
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
    registrationOpen:
      r.registration_open !== undefined ? Boolean(r.registration_open) : true,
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
  const idStr = String(r.id);
  const domains = Array.isArray(r.skill_domains)
    ? (r.skill_domains as string[])
    : [];
  const rawSkillsInput = r.skills_input ? String(r.skills_input) : "";
  return {
    id: idStr,
    applicationCode: r.application_code
      ? String(r.application_code)
      : `AXN-INT-${idStr.slice(-4).toUpperCase()}`,
    name: String(r.name),
    email: String(r.email),
    rollNumber: r.roll_number ? String(r.roll_number) : undefined,
    whatsappNumber: r.whatsapp_number ? String(r.whatsapp_number) : undefined,
    department: r.department ? String(r.department) : undefined,
    semesterOrRole: r.semester_or_role ? String(r.semester_or_role) : undefined,
    experienceLevel: r.experience_level
      ? String(r.experience_level)
      : undefined,
    skillDomains: domains,
    chapterNote: r.chapter_note ? String(r.chapter_note) : undefined,
    declarationAccepted:
      r.declaration_accepted !== undefined
        ? Boolean(r.declaration_accepted)
        : true,
    university: String(r.university),
    roleType: String(r.role_type),
    preferredWing: String(r.preferred_wing),
    githubUsername: r.github_username ? String(r.github_username) : "",
    linkedin: r.linkedin ? String(r.linkedin) : undefined,
    avatarUrl: r.avatar_url ? String(r.avatar_url) : undefined,
    skillsInput: rawSkillsInput || domains.join(", ") || undefined,
    statement: String(r.statement),
    status: r.status as MembershipApplication["status"],
    assignedRole: r.assigned_role ? (r.assigned_role as PortalRole) : undefined,
    generatedMemberId: r.generated_member_id
      ? String(r.generated_member_id)
      : undefined,
    generatedUsername: r.generated_username
      ? String(r.generated_username)
      : undefined,
    interviewDate: r.interview_date ? String(r.interview_date) : undefined,
    interviewStartTime: r.interview_start_time
      ? String(r.interview_start_time)
      : undefined,
    interviewEndTime: r.interview_end_time
      ? String(r.interview_end_time)
      : undefined,
    interviewVenue: r.interview_venue ? String(r.interview_venue) : undefined,
    interviewerName: r.interviewer_name
      ? String(r.interviewer_name)
      : undefined,
    interviewNotes: r.interview_notes ? String(r.interview_notes) : undefined,
    interviewInviteSentAt: r.interview_invite_sent_at
      ? String(r.interview_invite_sent_at)
      : undefined,
    submittedAt: String(r.submitted_at),
    createdAt: r.created_at ? String(r.created_at) : undefined,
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

export async function getAllWings(includeArchived = false): Promise<Wing[]> {
  const sb = getSupabaseAdmin();
  if (!sb) {
    return includeArchived
      ? WINGS
      : WINGS.filter((w) => w.status !== "Archived");
  }
  await ensureDatabaseSeeded();
  const { data } = await sb.from("wings").select(DB_PROJECTIONS.WING);
  if (!data || data.length === 0) {
    return includeArchived
      ? WINGS
      : WINGS.filter((w) => w.status !== "Archived");
  }
  const list = data.map((r) => mapWingRow(r as unknown as Record<string, unknown>));
  return includeArchived
    ? list
    : list.filter((w) => w.status !== "Archived");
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
  emailOrUsername: string,
  includePasswordHash = false
): Promise<AxonMember | null> {
  const cleanIdentifier = emailOrUsername.trim().toLowerCase().replace(/^@/, "");
  if (!cleanIdentifier) return null;
  const sb = requireAdminClient();
  await ensureDatabaseSeeded();

  const userProjection = (
    includePasswordHash
      ? DB_PROJECTIONS.USER_WITH_AUTH
      : DB_PROJECTIONS.USER_SAFE
  ) as string;

  const isEmailLookup = cleanIdentifier.includes("@");
  const { data: userRow } = await sb
    .from("users")
    .select(userProjection)
    .ilike(isEmailLookup ? "email" : "username", cleanIdentifier)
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

  if (!isEmailLookup) return null;

  const { data: pendingApp } = await sb
    .from("applications")
    .select(DB_PROJECTIONS.APPLICATION)
    .ilike("email", cleanIdentifier)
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
  return members.filter((m) => m.isPublic && m.accountStatus !== "removed");
}

export async function getAllSessionMembers(): Promise<SafeSessionMember[]> {
  const sb = getSupabaseAdmin();
  if (!sb) {
    return Object.values(MEMBERS_PORTFOLIOS).map((m) => ({
      ...sanitizeSessionMember(m),
      resolvedPermissions: resolveFeaturePermissions(
        m.rbacRole,
        m.wingId,
        m.featurePermissions
      ),
      accountStatus: "approved",
    }));
  }
  await ensureDatabaseSeeded();

  const [{ data: users }, { data: profiles }] = await Promise.all([
    sb.from("users").select(DB_PROJECTIONS.USER_SAFE),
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
    return sanitizeSessionMember(member);
  });
}

/* -------------------------------------------------------------------------- */
/* Onboarding Applications                                                    */
/* -------------------------------------------------------------------------- */

const APP_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function buildCandidateApplicationCode(): string {
  let code = "";
  for (let i = 0; i < 4; i++) {
    code += APP_CODE_ALPHABET[crypto.randomInt(0, APP_CODE_ALPHABET.length)];
  }
  return `AXN-INT-${code}`;
}

export async function createApplication(input: {
  name: string;
  email: string;
  password?: string;
  rollNumber?: string;
  whatsappNumber?: string;
  department?: string;
  semesterOrRole?: string;
  experienceLevel?: string;
  skillDomains?: string[];
  chapterNote?: string;
  declarationAccepted?: boolean;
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

  let applicationCode = buildCandidateApplicationCode();
  for (let attempt = 0; attempt < 5; attempt++) {
    const { data: existingCode } = await sb
      .from("applications")
      .select("id")
      .eq("application_code", applicationCode)
      .maybeSingle();
    if (!existingCode) break;
    applicationCode = buildCandidateApplicationCode();
  }

  const domains = (input.skillDomains || []).map((s) => s.trim()).filter(Boolean);
  const combinedSkills =
    input.skillsInput?.trim() || domains.join(", ") || null;

  const basePayload = {
    id,
    application_code: applicationCode,
    name: input.name.trim(),
    email: input.email.trim().toLowerCase(),
    password_hash: input.password ? hashPassword(input.password) : null,
    roll_number: input.rollNumber?.trim() || null,
    department:
      input.department?.trim() || input.semesterOrRole?.trim() || null,
    university: input.university.trim(),
    role_type: input.roleType,
    preferred_wing: input.preferredWing,
    github_username: cleanGithub || null,
    linkedin: input.linkedin?.trim() || null,
    avatar_url: input.avatarUrl?.trim() || null,
    skills_input: combinedSkills,
    statement: input.statement.trim(),
    status: "Pending",
    submitted_at: submittedAt,
  };

  let { data, error } = await sb
    .from("applications")
    .insert({
      ...basePayload,
      whatsapp_number: input.whatsappNumber?.trim() || null,
      semester_or_role: input.semesterOrRole?.trim() || null,
      experience_level: input.experienceLevel?.trim() || null,
      skill_domains: domains,
      chapter_note: input.chapterNote?.trim() || null,
      declaration_accepted: input.declarationAccepted ?? true,
    })
    .select(DB_PROJECTIONS.APPLICATION)
    .single();

  if (
    error &&
    /whatsapp_number|semester_or_role|experience_level|skill_domains|chapter_note|declaration_accepted/i.test(
      error.message || ""
    )
  ) {
    const fallbackRes = await sb
      .from("applications")
      .insert(basePayload)
      .select(DB_PROJECTIONS.APPLICATION_BASE)
      .single();
    data = fallbackRes.data
      ? ({
          ...(fallbackRes.data as unknown as Record<string, unknown>),
          whatsapp_number: input.whatsappNumber?.trim() || null,
          semester_or_role: input.semesterOrRole?.trim() || null,
          experience_level: input.experienceLevel?.trim() || null,
          skill_domains: domains,
          chapter_note: input.chapterNote?.trim() || null,
          declaration_accepted: input.declarationAccepted ?? true,
        } as unknown as typeof data)
      : null;
    error = fallbackRes.error;
  }

  if (error || !data) {
    throw new Error(error?.message || "Failed to save onboarding application.");
  }

  return mapAppRow(data as unknown as Record<string, unknown>);
}

async function allocateNextAxon26Code(
  sb: ReturnType<typeof requireAdminClient>,
  minSeed = 351
): Promise<string> {
  const [userCodes, certCodes] = await Promise.all([
    sb
      .from("users")
      .select("axon_member_id")
      .ilike("axon_member_id", "AXN-26-%"),
    sb
      .from("certificates")
      .select("cert_code")
      .ilike("cert_code", "AXN-26-%"),
  ]);

  let maxNum = minSeed - 1;
  const used = new Set<string>();
  for (const r of [...(userCodes.data || []), ...(certCodes.data || [])]) {
    const raw = String(
      (r as { axon_member_id?: string; cert_code?: string }).axon_member_id ||
        (r as { cert_code?: string }).cert_code ||
        ""
    ).toUpperCase();
    if (!raw) continue;
    used.add(raw);
    const m = raw.match(/^AXN-26-(\d+)$/);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }

  let seq = maxNum + 1;
  let candidate = `AXN-26-${String(seq).padStart(3, "0")}`;
  while (used.has(candidate)) {
    seq += 1;
    candidate = `AXN-26-${String(seq).padStart(3, "0")}`;
  }
  return candidate;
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

  let { data: existing, error: fetchErr } = await sb
    .from("applications")
    .select(DB_PROJECTIONS.APPLICATION_WITH_AUTH)
    .eq("id", input.id)
    .maybeSingle();

  if (
    fetchErr &&
    /whatsapp_number|semester_or_role|experience_level|skill_domains|chapter_note|declaration_accepted/i.test(
      fetchErr.message || ""
    )
  ) {
    const fb = await sb
      .from("applications")
      .select(DB_PROJECTIONS.APPLICATION_WITH_AUTH_BASE)
      .eq("id", input.id)
      .maybeSingle();
    existing = fb.data as unknown as typeof existing;
  }

  if (!existing) return null;
  const typedExisting = existing as unknown as Record<string, unknown>;
  const app = mapAppRow(typedExisting);
  const storedApplicantPasswordHash = typedExisting.password_hash
    ? String(typedExisting.password_hash)
    : undefined;
  const targetWing = input.assignedWing || app.preferredWing;
  const reviewedAt = new Date().toISOString().split("T")[0];

  if (input.decision === "Rejected") {
    const { error: delErr } = await sb
      .from("applications")
      .delete()
      .eq("id", input.id);
    if (delErr) {
      throw new Error(delErr.message || "Failed to delete rejected application.");
    }
    if (input.actorName && input.actorRole) {
      await appendAuditLog(
        input.actorName,
        input.actorRole,
        "APPLICATION_REJECTED_DELETED",
        `${app.name} (${app.applicationCode || app.id})`
      );
    }
    return {
      ...app,
      status: "Rejected",
      reviewedAt,
    };
  }

  let issuedInitialPassword: string | undefined;
  let generatedMemberId: string | undefined;
  let generatedUsername: string | undefined;
  let assignedRole: PortalRole | undefined;

  if (input.decision === "Approved") {
    assignedRole = input.assignedRole || "APPROVED_MEMBER";
    generatedMemberId = await allocateNextAxon26Code(sb, 351);
    const seqNum = Number(generatedMemberId.replace(/\D/g, "").slice(-3)) || 351;

    let baseUsername =
      slugify(app.name.split(" ")[0] || app.name) || `member${seqNum}`;
    const { data: dupUser } = await sb
      .from("users")
      .select("username")
      .eq("username", baseUsername)
      .maybeSingle();
    if (dupUser) {
      baseUsername = `${baseUsername}-${seqNum}`;
    }
    generatedUsername = baseUsername;

    const allWings = await getAllWings(true);
    const wingObj = allWings.find((w) => w.id === targetWing);
    const wingName = wingObj?.name || targetWing;
    const isDirectorTier =
      assignedRole === "DIRECTOR" || assignedRole === "CO_DIRECTOR";
    const defaultReportsToName = isDirectorTier
      ? wingObj?.reportsTo || null
      : wingObj?.lead || null;
    const defaultReportsToUsername = isDirectorTier
      ? wingObj?.reportsToUsername || null
      : wingObj?.leadUsername || null;
    const fallbackPlain = deriveInitialPassword(baseUsername, generatedMemberId);
    issuedInitialPassword = storedApplicantPasswordHash ? undefined : fallbackPlain;
    const finalPasswordHash =
      storedApplicantPasswordHash || hashPassword(fallbackPlain);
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
          password_hash: finalPasswordHash,
          role: assignedRole,
          status: "approved",
          designation:
            assignedRole === "DIRECTOR"
              ? "Director"
              : assignedRole === "CO_DIRECTOR"
              ? "Co-Director"
              : assignedRole === "CORE_LEAD"
              ? "Core Lead"
              : "Member",
          category:
            assignedRole === "DIRECTOR" || assignedRole === "CO_DIRECTOR"
              ? "Directorate"
              : assignedRole === "CORE_LEAD"
              ? "Core"
              : "Member",
          wing_id: targetWing,
          wing_name: wingName,
          supervised_wings:
            assignedRole === "CORE_LEAD" ||
            assignedRole === "DIRECTOR" ||
            assignedRole === "CO_DIRECTOR"
              ? [targetWing]
              : [],
          reports_to: defaultReportsToName,
          reports_to_username: defaultReportsToUsername,
          feature_permissions: {},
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

  let { data: updatedApp, error: updErr } = await sb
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

  if (
    updErr &&
    /whatsapp_number|semester_or_role|experience_level|skill_domains|chapter_note|declaration_accepted/i.test(
      updErr.message || ""
    )
  ) {
    const fb = await sb
      .from("applications")
      .select(DB_PROJECTIONS.APPLICATION_BASE)
      .eq("id", input.id)
      .single();
    updatedApp = fb.data as unknown as typeof updatedApp;
  }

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

export async function cleanupRejectedApplications(
  actorName: string,
  actorRole: PortalRole
): Promise<number> {
  const sb = requireAdminClient();
  const { data: rejectedRows } = await sb
    .from("applications")
    .select("id")
    .ilike("status", "Rejected");

  const count = (rejectedRows || []).length;
  if (count === 0) return 0;

  const { error } = await sb
    .from("applications")
    .delete()
    .ilike("status", "Rejected");

  if (error) {
    throw new Error(error.message || "Failed to clean up rejected applications.");
  }

  await appendAuditLog(
    actorName,
    actorRole,
    "APPLICATIONS_REJECTED_CLEANUP",
    `Purged ${count} rejected application record(s)`
  );
  return count;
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
    galleryUrls?: string[];
    externalRegistrationUrl?: string;
    registrationOpen?: boolean;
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

  const baseInsert = {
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
    gallery_urls: (input.galleryUrls || []).filter(Boolean),
    external_registration_url: input.externalRegistrationUrl || null,
    schedule: input.schedule || [],
    speaker: {
      name: input.speakerName,
      title: input.speakerTitle,
      organization: input.speakerOrg,
    },
    description: input.description,
    curriculum: input.curriculum,
    registration_url: input.externalRegistrationUrl || `/events/${slug}`,
  };

  let { data, error } = await sb
    .from("events")
    .insert({
      ...baseInsert,
      registration_open: input.registrationOpen ?? true,
    })
    .select(DB_PROJECTIONS.EVENT)
    .single();

  if (error && /registration_open/i.test(error.message || "")) {
    const fb = await sb
      .from("events")
      .insert(baseInsert)
      .select(DB_PROJECTIONS.EVENT_BASE)
      .single();
    data = fb.data as unknown as typeof data;
    error = fb.error;
  }

  if (error || !data) {
    throw new Error(error?.message || "Failed to save event proposal.");
  }
  return mapEventRow(data as unknown as Record<string, unknown>);
}

export async function moderateEventRecord(
  id: string,
  updates:
    | AxonEvent["status"]
    | {
        status?: AxonEvent["status"];
        registrationOpen?: boolean;
      },
  actorName?: string,
  actorRole?: PortalRole
): Promise<AxonEvent | null> {
  const sb = requireAdminClient();
  const patch: Record<string, unknown> = {};
  if (typeof updates === "string") {
    patch.status = updates;
    if (updates === "Cancelled" || updates === "Archived" || updates === "Completed") {
      patch.registration_open = false;
    } else if (updates === "Registrations Open") {
      patch.registration_open = true;
    }
  } else {
    if (updates.status !== undefined) {
      patch.status = updates.status;
      if (
        updates.status === "Cancelled" ||
        updates.status === "Archived" ||
        updates.status === "Completed"
      ) {
        patch.registration_open = false;
      } else if (updates.status === "Registrations Open" && updates.registrationOpen === undefined) {
        patch.registration_open = true;
      }
    }
    if (updates.registrationOpen !== undefined) {
      patch.registration_open = updates.registrationOpen;
    }
  }

  if (Object.keys(patch).length === 0) return null;

  let { data, error } = await sb
    .from("events")
    .update(patch)
    .eq("id", id)
    .select(DB_PROJECTIONS.EVENT)
    .maybeSingle();

  if (error && /registration_open/i.test(error.message || "")) {
    const safePatch: Record<string, unknown> = { ...patch };
    delete safePatch.registration_open;
    if (Object.keys(safePatch).length === 0) {
      safePatch.status =
        patch.registration_open === false ? "Completed" : "Registrations Open";
    }
    const fb = await sb
      .from("events")
      .update(safePatch)
      .eq("id", id)
      .select(DB_PROJECTIONS.EVENT_BASE)
      .maybeSingle();
    data = fb.data as unknown as typeof data;
  }

  if (!data) return null;
  const evt = mapEventRow(data as unknown as Record<string, unknown>);
  if (actorName && actorRole) {
    const actionName =
      typeof updates === "string"
        ? `EVENT_${updates.toUpperCase().replace(/\s+/g, "_")}`
        : updates.registrationOpen !== undefined && !updates.status
        ? updates.registrationOpen
          ? "EVENT_REGISTRATION_OPENED"
          : "EVENT_REGISTRATION_CLOSED"
        : `EVENT_${(evt.status || "UPDATED").toUpperCase().replace(/\s+/g, "_")}`;
    await appendAuditLog(actorName, actorRole, actionName, evt.title);
  }
  return evt;
}

export async function deleteEventRecord(
  id: string,
  actorName: string,
  actorRole: PortalRole
): Promise<boolean> {
  const sb = requireAdminClient();
  const { data: existing } = await sb
    .from("events")
    .select("id,title")
    .eq("id", id)
    .maybeSingle();
  if (!existing) return false;
  const { error } = await sb.from("events").delete().eq("id", id);
  if (error) {
    throw new Error(error.message);
  }
  await appendAuditLog(
    actorName,
    actorRole,
    "EVENT_HARD_DELETED",
    `${String(existing.title)} (${id})`
  );
  return true;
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

export async function findCertificateRecipientEmail(
  memberId?: string,
  recipientName?: string
): Promise<string | null> {
  const sb = getSupabaseAdmin();
  if (!sb) return null;

  if (memberId?.trim()) {
    const { data } = await sb
      .from("users")
      .select("email,status")
      .ilike("axon_member_id", memberId.trim())
      .maybeSingle();
    if (data?.email && data.status !== "removed") {
      return String(data.email);
    }
  }

  if (recipientName?.trim()) {
    const { data } = await sb
      .from("users")
      .select("email,status")
      .ilike("name", recipientName.trim())
      .maybeSingle();
    if (data?.email && data.status !== "removed") {
      return String(data.email);
    }
  }

  return null;
}

export async function issueCertificateRecord(input: {
  recipientName: string;
  recipientEmail?: string;
  eventOrRole: string;
  memberId?: string;
  issueDate?: string;
  certCode?: string;
  codePrefix?: "AXN-CERT" | "AXN-26";
  issuerAuthority?: string;
  type?: VerifiedCertificate["type"];
}): Promise<VerifiedCertificate> {
  const sb = requireAdminClient();
  await ensureDatabaseSeeded();

  let certCode = input.certCode?.trim().toUpperCase() || "";
  if (!certCode) {
    if (
      input.codePrefix === "AXN-26" ||
      input.type === "Leadership Appointment"
    ) {
      certCode = await allocateNextAxon26Code(sb, 400);
    } else {
      for (let attempt = 0; attempt < 6; attempt += 1) {
        const candidate = `AXN-CERT-${Math.floor(1000 + Math.random() * 8999)}`;
        const { data: dup } = await sb
          .from("certificates")
          .select("cert_code")
          .eq("cert_code", candidate)
          .maybeSingle();
        if (!dup) {
          certCode = candidate;
          break;
        }
      }
      if (!certCode) {
        certCode = `AXN-CERT-${String(Date.now()).slice(-6)}`;
      }
    }
  }

  const issueDate =
    input.issueDate?.trim() || new Date().toISOString().split("T")[0];

  let linkedMemberId = input.memberId?.trim() || undefined;
  let linkedUserId: string | null = null;

  let matchedUser: { id?: string; axon_member_id?: string | null } | null = null;
  if (linkedMemberId) {
    const res = await sb
      .from("users")
      .select("id,axon_member_id")
      .ilike("axon_member_id", linkedMemberId)
      .maybeSingle();
    matchedUser = res.data;
  }
  if (!matchedUser && input.recipientEmail?.trim()) {
    const res = await sb
      .from("users")
      .select("id,axon_member_id")
      .ilike("email", input.recipientEmail.trim())
      .maybeSingle();
    matchedUser = res.data;
  }
  if (!matchedUser) {
    const res = await sb
      .from("users")
      .select("id,axon_member_id")
      .ilike("name", input.recipientName.trim())
      .maybeSingle();
    matchedUser = res.data;
  }

  if (matchedUser?.id) {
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

export async function updateCertificateRecord(
  input: {
    certCode: string;
    recipientName?: string;
    eventOrRole?: string;
    memberId?: string;
    issueDate?: string;
    type?: VerifiedCertificate["type"];
    status?: VerifiedCertificate["status"];
  },
  actorName?: string,
  actorRole?: PortalRole
): Promise<VerifiedCertificate | null> {
  const sb = requireAdminClient();
  const cleanCode = input.certCode.trim().toUpperCase();
  const { data: existing } = await sb
    .from("certificates")
    .select(DB_PROJECTIONS.CERTIFICATE)
    .eq("cert_code", cleanCode)
    .maybeSingle();

  if (!existing) return null;

  const recipientName =
    input.recipientName?.trim() || String(existing.recipient_name);
  const eventOrRole =
    input.eventOrRole?.trim() || String(existing.event_or_role);
  const issueDate = input.issueDate?.trim() || String(existing.issue_date);

  const patch: Record<string, unknown> = {
    recipient_name: recipientName,
    event_or_role: eventOrRole,
    issue_date: issueDate,
    audit_hash: computeAuditHash(`${cleanCode}:${recipientName}:${issueDate}`),
  };
  if (input.memberId !== undefined) {
    patch.member_id = input.memberId.trim() || null;
  }
  if (input.type !== undefined) {
    patch.certificate_type = input.type;
  }
  if (input.status !== undefined) {
    patch.status = input.status;
  }

  const { data: updated, error } = await sb
    .from("certificates")
    .update(patch)
    .eq("cert_code", cleanCode)
    .select(DB_PROJECTIONS.CERTIFICATE)
    .single();

  if (error || !updated) {
    throw new Error(error?.message || "Failed to update certificate metadata.");
  }

  if (actorName && actorRole) {
    await appendAuditLog(
      actorName,
      actorRole,
      "CERTIFICATE_UPDATED",
      `${cleanCode} -> ${recipientName}`
    );
  }
  return mapCertRow(updated as unknown as Record<string, unknown>);
}

export async function verifyCredentialQuery(query: string): Promise<{
  matches: VerifiedCertificate[];
  record: VerifiedCertificate | null;
}> {
  const code = query.trim().toUpperCase();
  if (!code) return { matches: [], record: null };

  const sb = getSupabaseAdmin();
  if (!sb) {
    const certMatches = CERTIFICATES_DATABASE.filter(
      (c) =>
        c.certCode.toUpperCase().includes(code) ||
        (c.memberId || "").toUpperCase().includes(code) ||
        c.recipientName.toUpperCase().includes(code)
    );
    if (certMatches.length > 0) {
      certMatches.sort((a, b) =>
        a.certCode.toUpperCase() === code
          ? -1
          : b.certCode.toUpperCase() === code
          ? 1
          : 0
      );
      return { matches: certMatches, record: certMatches[0] };
    }
    const staticMember = Object.values(MEMBERS_PORTFOLIOS).find(
      (m) =>
        m.rbacRole !== "PENDING_APPLICANT" &&
        m.accountStatus !== "removed" &&
        (m.memberId.toUpperCase().includes(code) ||
          m.username.toUpperCase().includes(code) ||
          m.name.toUpperCase().includes(code))
    );
    if (staticMember) {
      const synthetic: VerifiedCertificate = {
        certCode: staticMember.memberId,
        recipientName: staticMember.name,
        memberId: staticMember.memberId,
        eventOrRole: `${staticMember.designation} — ${staticMember.wing}`,
        issueDate: "2026-10-01",
        issuerAuthority: `AXON Independent Organization (${staticMember.chapter})`,
        status: "Active",
        type: "Leadership Appointment",
        hash: computeAuditHash(`${staticMember.memberId}:${staticMember.name}`),
      };
      return { matches: [synthetic], record: synthetic };
    }
    return { matches: [], record: null };
  }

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
    const mapped = certRows
      .map((r) => mapCertRow(r as unknown as Record<string, unknown>))
      .sort((a, b) =>
        a.certCode.toUpperCase() === code
          ? -1
          : b.certCode.toUpperCase() === code
          ? 1
          : 0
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
    .neq("status", "removed")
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

function normalizeTaskPriority(p?: unknown): TaskPriority {
  if (p === "Low" || p === "High" || p === "Urgent") return p;
  return "Medium";
}

function mapTaskRow(t: Record<string, unknown>): WingTask {
  return {
    id: String(t.id),
    wingId: String(t.wing_id),
    title: String(t.title),
    description: t.description ? String(t.description) : "",
    priority: normalizeTaskPriority(t.priority),
    ownerName: String(t.owner_name || t.assigned_to_name || ""),
    ownerRole: String(t.owner_role || "Member"),
    assignedBy: t.assigned_by ? String(t.assigned_by) : undefined,
    assignedByName: t.assigned_by_name ? String(t.assigned_by_name) : undefined,
    assignedTo: t.assigned_to ? String(t.assigned_to) : undefined,
    assignedToName: t.assigned_to_name
      ? String(t.assigned_to_name)
      : t.owner_name
      ? String(t.owner_name)
      : undefined,
    status: normalizeTaskStatus(String(t.status || "Assigned")),
    dueDate: String(t.due_date),
    createdAt: t.created_at ? String(t.created_at) : undefined,
    updatedAt: t.updated_at ? String(t.updated_at) : undefined,
  };
}

export async function createWingTaskRecord(input: {
  wingId: string;
  title: string;
  description?: string;
  priority?: TaskPriority;
  ownerName: string;
  ownerRole: string;
  assignedBy?: string;
  assignedByName?: string;
  assignedTo?: string;
  assignedToName?: string;
  dueDate: string;
}): Promise<WingTask> {
  const sb = requireAdminClient();
  const nowIso = new Date().toISOString();
  const requestedPriority = normalizeTaskPriority(input.priority);
  const baseInsert = {
    id: `task-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    wing_id: input.wingId,
    title: input.title,
    description: input.description || "",
    owner_name: input.assignedToName || input.ownerName,
    owner_role: input.ownerRole,
    assigned_by: (input.assignedBy || "").toLowerCase(),
    assigned_by_name: input.assignedByName || "",
    assigned_to: (input.assignedTo || "").toLowerCase(),
    assigned_to_name: input.assignedToName || input.ownerName,
    status: "Assigned",
    due_date: input.dueDate,
    created_at: nowIso,
    updated_at: nowIso,
  };

  let { data, error } = await sb
    .from("tasks")
    .insert({ ...baseInsert, priority: requestedPriority })
    .select(`${DB_PROJECTIONS.TASK},priority`)
    .single();

  if (error && /priority/i.test(error.message || "")) {
    const fallbackRes = await sb
      .from("tasks")
      .insert(baseInsert)
      .select(DB_PROJECTIONS.TASK)
      .single();
    data = fallbackRes.data
      ? ({
          ...(fallbackRes.data as unknown as Record<string, unknown>),
          priority: requestedPriority,
        } as unknown as typeof data)
      : null;
    error = fallbackRes.error;
  }

  if (error || !data) {
    throw new Error(error?.message || "Failed to create task.");
  }

  return mapTaskRow(data as unknown as Record<string, unknown>);
}

export async function updateWingTaskStatus(
  id: string,
  status?: WingTask["status"],
  description?: string
): Promise<WingTask | null> {
  const sb = requireAdminClient();
  const patch: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };
  if (status) patch.status = normalizeTaskStatus(status);
  if (description !== undefined) patch.description = description;

  let { data, error } = await sb
    .from("tasks")
    .update(patch)
    .eq("id", id)
    .select(`${DB_PROJECTIONS.TASK},priority`)
    .maybeSingle();

  if (error && /priority/i.test(error.message || "")) {
    const fallbackRes = await sb
      .from("tasks")
      .update(patch)
      .eq("id", id)
      .select(DB_PROJECTIONS.TASK)
      .maybeSingle();
    data = fallbackRes.data
      ? ({
          ...(fallbackRes.data as unknown as Record<string, unknown>),
          priority: "Medium",
        } as unknown as typeof data)
      : null;
  }

  if (!data) return null;
  return mapTaskRow(data as unknown as Record<string, unknown>);
}

export async function getWingTasks(): Promise<WingTask[]> {
  const sb = getSupabaseAdmin();
  if (!sb) return INITIAL_WING_TASKS;
  await ensureDatabaseSeeded();
  let { data, error } = await sb
    .from("tasks")
    .select(`${DB_PROJECTIONS.TASK},priority`)
    .order("created_at", { ascending: false });

  if (error && /priority/i.test(error.message || "")) {
    const fallbackRes = await sb
      .from("tasks")
      .select(DB_PROJECTIONS.TASK)
      .order("created_at", { ascending: false });
    data = (fallbackRes.data || []).map((row) => ({
      ...(row as unknown as Record<string, unknown>),
      priority: "Medium",
    })) as unknown as typeof data;
  }

  return (data || []).map((t) =>
    mapTaskRow(t as unknown as Record<string, unknown>)
  );
}

/* -------------------------------------------------------------------------- */
/* Notifications & Overdue Task Reminders                                     */
/* -------------------------------------------------------------------------- */

function mapNotificationRow(n: Record<string, unknown>): NotificationItem {
  return {
    id: String(n.id),
    userId: n.user_id ? String(n.user_id) : undefined,
    username: String(n.username || ""),
    title: String(n.title),
    message: String(n.message),
    link: String(n.link || "/dashboard"),
    isRead: Boolean(n.is_read),
    type: (n.notification_type as NotificationItem["type"]) || "general",
    relatedTaskId: n.related_task_id ? String(n.related_task_id) : undefined,
    createdAt: String(n.created_at || new Date().toISOString()),
  };
}

export async function createNotificationRecord(input: {
  username: string;
  userId?: string;
  title: string;
  message: string;
  link?: string;
  type?: NotificationItem["type"];
  relatedTaskId?: string;
  idOverride?: string;
  ignoreDuplicates?: boolean;
}): Promise<NotificationItem | null> {
  const sb = getSupabaseAdmin();
  if (!sb) return null;
  const cleanUsername = input.username.trim().toLowerCase();
  if (!cleanUsername) return null;

  let resolvedUserId = input.userId;
  if (!resolvedUserId) {
    const { data: u } = await sb
      .from("users")
      .select("id")
      .ilike("username", cleanUsername)
      .maybeSingle();
    if (u?.id) resolvedUserId = String(u.id);
  }

  const id =
    input.idOverride ||
    `notif-${Date.now()}-${Math.floor(Math.random() * 10000)}`;

  const payload = {
    id,
    user_id: resolvedUserId || null,
    username: cleanUsername,
    title: input.title,
    message: input.message,
    link: input.link || "/dashboard?tab=tasks",
    is_read: false,
    notification_type: input.type || "general",
    related_task_id: input.relatedTaskId || null,
  };

  if (input.idOverride) {
    const { data } = await sb
      .from("notifications")
      .upsert(payload, {
        onConflict: "id",
        ignoreDuplicates: input.ignoreDuplicates ?? true,
      })
      .select(DB_PROJECTIONS.NOTIFICATION)
      .maybeSingle();
    return data
      ? mapNotificationRow(data as unknown as Record<string, unknown>)
      : null;
  }

  const { data } = await sb
    .from("notifications")
    .insert(payload)
    .select(DB_PROJECTIONS.NOTIFICATION)
    .maybeSingle();
  return data
    ? mapNotificationRow(data as unknown as Record<string, unknown>)
    : null;
}

export async function syncOverdueTaskReminders(
  username: string,
  tasks: WingTask[]
): Promise<void> {
  const sb = getSupabaseAdmin();
  if (!sb || !username) return;
  const today = new Date().toISOString().split("T")[0];
  const cleanUser = username.trim().toLowerCase();

  const dueTasks = tasks.filter(
    (t) =>
      (t.assignedTo || "").toLowerCase() === cleanUser &&
      t.status !== "Completed" &&
      /^\d{4}-\d{2}-\d{2}$/.test(t.dueDate) &&
      t.dueDate <= today
  );

  if (dueTasks.length === 0) return;
  const { data: u } = await sb
    .from("users")
    .select("id")
    .ilike("username", cleanUser)
    .maybeSingle();
  const userId = u?.id ? String(u.id) : undefined;

  await Promise.all(
    dueTasks.slice(0, 8).map((t) =>
      createNotificationRecord({
        idOverride: `notif-overdue-${t.id}-${today}`,
        ignoreDuplicates: true,
        username: cleanUser,
        userId,
        title:
          t.dueDate < today
            ? "Overdue Task Reminder"
            : "Task Due Today",
        message: `"${t.title}" (${t.status}) was due ${t.dueDate}.`,
        link: "/dashboard?tab=tasks",
        type: "task_overdue",
        relatedTaskId: t.id,
      }).catch(() => null)
    )
  );
}

export async function getUserNotifications(
  username: string,
  limit = 40
): Promise<NotificationItem[]> {
  const sb = getSupabaseAdmin();
  if (!sb) return [];
  const cleanUser = username.trim().toLowerCase();
  const { data } = await sb
    .from("notifications")
    .select(DB_PROJECTIONS.NOTIFICATION)
    .ilike("username", cleanUser)
    .order("created_at", { ascending: false })
    .limit(limit);

  return (data || []).map((n) =>
    mapNotificationRow(n as unknown as Record<string, unknown>)
  );
}

export async function markNotificationsRead(
  username: string,
  opts: { id?: string; markAllRead?: boolean }
): Promise<void> {
  const sb = requireAdminClient();
  const cleanUser = username.trim().toLowerCase();
  if (opts.markAllRead) {
    await sb
      .from("notifications")
      .update({ is_read: true })
      .ilike("username", cleanUser)
      .eq("is_read", false);
    return;
  }
  if (opts.id) {
    await sb
      .from("notifications")
      .update({ is_read: true })
      .eq("id", opts.id)
      .ilike("username", cleanUser);
  }
}

/* -------------------------------------------------------------------------- */
/* Dynamic Governance, Directorates CRUD, Titles & Tenure History             */
/* -------------------------------------------------------------------------- */

export async function getOrganizationSettings(): Promise<OrganizationSettings> {
  const sb = getSupabaseAdmin();
  if (!sb) return DEFAULT_ORGANIZATION_SETTINGS;
  await ensureDatabaseSeeded();
  const { data } = await sb
    .from("organization_settings")
    .select(DB_PROJECTIONS.ORG_SETTINGS)
    .eq("id", "default")
    .maybeSingle();

  if (!data) return DEFAULT_ORGANIZATION_SETTINGS;
  const rawTitles =
    data.role_titles && typeof data.role_titles === "object"
      ? (data.role_titles as Record<string, string>)
      : {};
  return {
    topTitle: String(data.top_title || DEFAULT_ORGANIZATION_SETTINGS.topTitle),
    roleTitles: {
      ...DEFAULT_ROLE_TITLES,
      ...rawTitles,
      SUPER_ADMIN: String(
        data.top_title ||
          rawTitles.SUPER_ADMIN ||
          DEFAULT_ORGANIZATION_SETTINGS.topTitle
      ),
    } as Record<PortalRole, string>,
    updatedAt: data.updated_at ? String(data.updated_at) : undefined,
  };
}

export async function updateOrganizationSettings(
  input: { topTitle: string; roleTitles: Record<string, string> },
  actorName: string,
  actorRole: PortalRole
): Promise<OrganizationSettings> {
  const sb = requireAdminClient();
  const cleanTop = input.topTitle.trim() || "President";
  const mergedTitles: Record<string, string> = {
    ...DEFAULT_ROLE_TITLES,
    ...input.roleTitles,
    SUPER_ADMIN: cleanTop,
  };

  const { data, error } = await sb
    .from("organization_settings")
    .upsert(
      {
        id: "default",
        top_title: cleanTop,
        role_titles: mergedTitles,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" }
    )
    .select(DB_PROJECTIONS.ORG_SETTINGS)
    .single();

  if (error || !data) {
    throw new Error(error?.message || "Failed to save organization titles.");
  }

  await appendAuditLog(
    actorName,
    actorRole,
    "ORG_TITLES_UPDATED",
    `Top Title: ${cleanTop}`
  );

  return {
    topTitle: String(data.top_title),
    roleTitles: mergedTitles as Record<PortalRole, string>,
    updatedAt: data.updated_at ? String(data.updated_at) : undefined,
  };
}

export async function getRoleHistory(limit = 60): Promise<RoleHistoryEntry[]> {
  const sb = getSupabaseAdmin();
  if (!sb) return [];
  const { data } = await sb
    .from("role_history")
    .select(DB_PROJECTIONS.ROLE_HISTORY)
    .order("changed_at", { ascending: false })
    .limit(limit);

  return (data || []).map((r) => ({
    id: String(r.id),
    username: String(r.username),
    memberName: String(r.member_name),
    previousRole: r.previous_role ? String(r.previous_role) : undefined,
    newRole: r.new_role ? String(r.new_role) : undefined,
    previousDesignation: r.previous_designation
      ? String(r.previous_designation)
      : undefined,
    newDesignation: r.new_designation ? String(r.new_designation) : undefined,
    previousWingId: r.previous_wing_id ? String(r.previous_wing_id) : undefined,
    newWingId: r.new_wing_id ? String(r.new_wing_id) : undefined,
    previousReportsTo: r.previous_reports_to
      ? String(r.previous_reports_to)
      : undefined,
    newReportsTo: r.new_reports_to ? String(r.new_reports_to) : undefined,
    changedBy: String(r.changed_by),
    note: String(r.note || ""),
    changedAt: String(r.changed_at),
  }));
}

export async function upsertDirectorateRecord(
  input: {
    id?: string;
    name: string;
    directorate?: string;
    code?: string;
    leadUsername?: string;
    coLeadUsername?: string;
    reportsToUsername?: string;
    tagline?: string;
    mandate?: string;
    focus: string[];
    tools: string[];
    status: Wing["status"];
    initiativesCount?: number;
  },
  actorName: string,
  actorRole: PortalRole
): Promise<Wing> {
  const sb = requireAdminClient();
  const cleanName = input.name.trim();
  const id = input.id ? slugify(input.id) : slugify(cleanName);
  if (!id) throw new Error("Valid wing identifier or name is required.");

  const autoCode = (
    cleanName
      .replace(/[^a-zA-Z0-9]/g, "")
      .toUpperCase()
      .slice(0, 3) || "AXN"
  ).padEnd(3, "X");
  const finalDirectorate =
    input.directorate?.trim() || `${cleanName} Directorate`;
  const finalCode = input.code?.trim().toUpperCase() || autoCode;
  const finalTagline =
    input.tagline?.trim() ||
    `Advancing ${cleanName} initiatives across AXON's national engineering network.`;
  const finalMandate =
    input.mandate?.trim() ||
    `Lead projects, operational workflows, and mentorship under the ${cleanName} directorate.`;

  const members = await getAllSessionMembers();
  const resolveName = (uname?: string, emptyLabel = "Unassigned") => {
    const clean = (uname || "").trim().toLowerCase();
    if (!clean) return { name: emptyLabel, username: "" };
    const found = members.find(
      (m) =>
        m.username.toLowerCase() === clean && m.accountStatus !== "removed"
    );
    return found
      ? { name: found.name, username: found.username }
      : { name: emptyLabel, username: "" };
  };

  const lead = resolveName(input.leadUsername, "Unassigned");
  const coLead = resolveName(input.coLeadUsername, "Unassigned");
  const reportsTo = resolveName(input.reportsToUsername, "Executive Council");

  const { data, error } = await sb
    .from("wings")
    .upsert(
      {
        id,
        slug: id,
        name: cleanName,
        directorate: finalDirectorate,
        code: finalCode,
        lead: lead.name,
        lead_username: lead.username,
        co_lead: coLead.name,
        co_lead_username: coLead.username,
        reports_to: reportsTo.name,
        reports_to_username: reportsTo.username,
        role_summary: `Director of ${cleanName}`,
        tagline: finalTagline,
        mandate: finalMandate,
        focus: input.focus.filter(Boolean),
        tools: input.tools.filter(Boolean),
        status: input.status,
        initiatives_count: input.initiativesCount ?? 0,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" }
    )
    .select(DB_PROJECTIONS.WING)
    .single();

  if (error || !data) {
    throw new Error(error?.message || "Failed to save directorate record.");
  }

  await appendAuditLog(
    actorName,
    actorRole,
    input.id ? "DIRECTORATE_UPDATED" : "DIRECTORATE_CREATED",
    `${data.code} (${data.name})`
  );

  return mapWingRow(data as unknown as Record<string, unknown>);
}

export async function updateMemberGovernance(
  input: {
    username: string;
    rbacRole?: PortalRole;
    wingId?: string;
    designation?: string;
    reportsToUsername?: string;
    supervisedWings?: string[];
    featurePermissions?: UserFeaturePermissionOverrides;
    accountStatus?: "approved" | "pending" | "removed";
    note?: string;
  },
  actorName: string,
  actorRole: PortalRole
): Promise<SafeSessionMember | null> {
  const sb = requireAdminClient();
  const cleanUser = input.username.trim().toLowerCase();

  const { data: userRow } = await sb
    .from("users")
    .select(DB_PROJECTIONS.USER_SAFE)
    .ilike("username", cleanUser)
    .maybeSingle();

  if (!userRow) return null;
  const current = userRow as unknown as Record<string, unknown>;
  const prevRole = String(current.role);
  if (input.accountStatus === "removed" && prevRole === "SUPER_ADMIN") {
    throw new Error("Super Admin accounts cannot be removed.");
  }
  const prevDesignation = String(current.designation || "Member");
  const prevWingId = String(current.wing_id || "");
  const prevReportsTo = String(
    current.reports_to_username || current.reports_to || ""
  );

  const nextRole = input.rbacRole ?? (prevRole as PortalRole);
  const nextWingId = input.wingId ?? prevWingId;
  const allWings = await getAllWings(true);
  const wingObj = allWings.find((w) => w.id === nextWingId);
  const nextWingName = wingObj?.name || String(current.wing_name || nextWingId);

  let nextReportsToName = current.reports_to ? String(current.reports_to) : null;
  let nextReportsToUsername = current.reports_to_username
    ? String(current.reports_to_username)
    : null;

  if (input.reportsToUsername !== undefined) {
    const cleanMgr = input.reportsToUsername.trim().toLowerCase();
    if (!cleanMgr) {
      nextReportsToName = null;
      nextReportsToUsername = null;
    } else {
      const { data: mgr } = await sb
        .from("users")
        .select("name,username")
        .ilike("username", cleanMgr)
        .maybeSingle();
      nextReportsToName = mgr ? String(mgr.name) : cleanMgr;
      nextReportsToUsername = mgr ? String(mgr.username) : cleanMgr;
    }
  }

  const nextCategory =
    nextRole === "SUPER_ADMIN" || nextRole === "CORE_LEAD"
      ? "Core"
      : nextRole === "CORE_AUDITOR"
      ? "Core (Independent Audit Line)"
      : nextRole === "ADVISOR"
      ? "Patron"
      : nextRole === "DIRECTOR" || nextRole === "CO_DIRECTOR"
      ? "Directorate"
      : "Member";

  const nextDesignation = input.designation?.trim() || prevDesignation;
  const isRemoving = input.accountStatus === "removed";
  const resolvedRole: PortalRole = isRemoving ? "PENDING_APPLICANT" : nextRole;
  const resolvedWingId = isRemoving ? "" : nextWingId;
  const resolvedWingName = isRemoving ? "Unassigned" : nextWingName;
  const resolvedDesignation = isRemoving ? "Removed Member" : nextDesignation;
  const resolvedCategory = isRemoving ? "Member" : nextCategory;
  const resolvedReportsToName = isRemoving ? null : nextReportsToName;
  const resolvedReportsToUsername = isRemoving ? null : nextReportsToUsername;
  const nextSupervised = isRemoving
    ? []
    : input.supervisedWings !== undefined
    ? input.supervisedWings
    : Array.isArray(current.supervised_wings)
    ? (current.supervised_wings as string[])
    : [];
  const nextPerms = isRemoving
    ? {}
    : input.featurePermissions !== undefined
    ? {
        ...((current.feature_permissions as Record<string, boolean>) || {}),
        ...input.featurePermissions,
      }
    : (current.feature_permissions as Record<string, boolean>) || {};

  const { data: updatedUser, error } = await sb
    .from("users")
    .update({
      role: resolvedRole,
      wing_id: resolvedWingId,
      wing_name: resolvedWingName,
      designation: resolvedDesignation,
      category: resolvedCategory,
      supervised_wings: nextSupervised,
      reports_to: resolvedReportsToName,
      reports_to_username: resolvedReportsToUsername,
      feature_permissions: nextPerms,
      status:
        input.accountStatus ?? String(current.status || "approved"),
      updated_at: new Date().toISOString(),
    })
    .eq("id", String(current.id))
    .select(DB_PROJECTIONS.USER_SAFE)
    .single();

  if (error || !updatedUser) {
    throw new Error(error?.message || "Failed to update user governance.");
  }

  // Update person-only leadership/assignment pointers WITHOUT ever deleting, deactivating, or hiding directorates
  if (isRemoving) {
    await Promise.all([
      sb.from("wing_assignments").delete().eq("username", cleanUser),
      sb
        .from("member_profiles")
        .update({ is_public: false })
        .eq("user_id", String(current.id)),
      sb
        .from("users")
        .update({ reports_to: null, reports_to_username: null })
        .ilike("reports_to_username", cleanUser),
      sb
        .from("wings")
        .update({ lead: "Unassigned", lead_username: "" })
        .ilike("lead_username", cleanUser),
      sb
        .from("wings")
        .update({ co_lead: "Unassigned", co_lead_username: "" })
        .ilike("co_lead_username", cleanUser),
      sb
        .from("wings")
        .update({ reports_to: "Executive Council", reports_to_username: "" })
        .ilike("reports_to_username", cleanUser),
    ]);
  } else {
    const validWingIds = new Set(allWings.map((w) => w.id));
    const assignedWingIds = Array.from(
      new Set(
        [
          ...(wingObj ? [resolvedWingId] : []),
          ...nextSupervised.filter((w) => w && w !== "all" && validWingIds.has(w)),
        ].filter(Boolean)
      )
    );

    const { data: existingAssignments } = await sb
      .from("wing_assignments")
      .select("id,wing_id")
      .eq("username", cleanUser);

    const assignedSet = new Set(assignedWingIds);
    const staleIds = (existingAssignments || [])
      .filter((row) => !assignedSet.has(String(row.wing_id)))
      .map((row) => String(row.id));

    if (staleIds.length > 0) {
      await sb.from("wing_assignments").delete().in("id", staleIds);
    }

    if (assignedWingIds.length > 0) {
      await sb.from("wing_assignments").upsert(
        assignedWingIds.map((wId) => ({
          id: `wa-${wId}-${cleanUser}`,
          wing_id: wId,
          user_id: String(current.id),
          username: cleanUser,
          role_title: resolvedDesignation,
        })),
        { onConflict: "id" }
      );
    }

    // If member was demoted/unassigned from Director / Co-Director / Core Lead or moved to a different wing, clear stale wing pointers only (never archive/delete the wing)
    const canHoldDirectorSeat =
      resolvedRole === "DIRECTOR" || resolvedRole === "SUPER_ADMIN";
    const canHoldCoDirectorSeat =
      resolvedRole === "CO_DIRECTOR" || canHoldDirectorSeat;
    const canHoldCoreSupervisor =
      resolvedRole === "CORE_LEAD" || resolvedRole === "SUPER_ADMIN";

    const pointerCleanups: PromiseLike<unknown>[] = [];
    for (const w of allWings) {
      const hasThisWing =
        resolvedWingId === w.id ||
        nextSupervised.includes("all") ||
        nextSupervised.includes(w.id);

      if (
        w.leadUsername.toLowerCase() === cleanUser &&
        (!canHoldDirectorSeat || !hasThisWing)
      ) {
        pointerCleanups.push(
          sb
            .from("wings")
            .update({ lead: "Unassigned", lead_username: "" })
            .eq("id", w.id)
        );
      }
      if (
        w.coLeadUsername.toLowerCase() === cleanUser &&
        (!canHoldCoDirectorSeat || !hasThisWing)
      ) {
        pointerCleanups.push(
          sb
            .from("wings")
            .update({ co_lead: "Unassigned", co_lead_username: "" })
            .eq("id", w.id)
        );
      }
      if (
        w.reportsToUsername.toLowerCase() === cleanUser &&
        !canHoldCoreSupervisor
      ) {
        pointerCleanups.push(
          sb
            .from("wings")
            .update({ reports_to: "Executive Council", reports_to_username: "" })
            .eq("id", w.id)
        );
      }
    }
    if (pointerCleanups.length > 0) {
      await Promise.all(pointerCleanups);
    }
  }

  // Preserve immutable tenure / role history when structure fields change
  const roleOrStructureChanged =
    prevRole !== nextRole ||
    prevDesignation !== nextDesignation ||
    prevWingId !== nextWingId ||
    prevReportsTo !== (nextReportsToUsername || "");

  if (roleOrStructureChanged || input.accountStatus || input.note) {
    await sb.from("role_history").insert({
      id: `rh-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      user_id: String(current.id),
      username: cleanUser,
      member_name: String(current.name),
      previous_role: prevRole,
      new_role: nextRole,
      previous_designation: prevDesignation,
      new_designation: nextDesignation,
      previous_wing_id: prevWingId,
      new_wing_id: nextWingId,
      previous_reports_to: prevReportsTo || null,
      new_reports_to: nextReportsToUsername || null,
      changed_by: actorName,
      note:
        input.note?.trim() ||
        (input.accountStatus === "removed"
          ? "Removed from active role assignment"
          : "Governance update"),
    });
  }

  await appendAuditLog(
    actorName,
    actorRole,
    "GOVERNANCE_MEMBER_UPDATED",
    `@${cleanUser}: ${prevRole}->${nextRole} (${nextWingId})`
  );

  const { data: profileRow } = await sb
    .from("member_profiles")
    .select(DB_PROJECTIONS.MEMBER_PROFILE)
    .eq("user_id", String(current.id))
    .maybeSingle();

  return sanitizeSessionMember(
    mapMemberRow(
      updatedUser as unknown as Record<string, unknown>,
      profileRow as unknown as Record<string, unknown> | null,
      false
    )
  );
}

export async function moderateFinanceRecord(
  id: string,
  updates:
    | FinanceRecord["status"]
    | {
        status?: FinanceRecord["status"];
        title?: string;
        wingId?: string;
        category?: FinanceRecord["category"];
        amountPkr?: number;
        date?: string;
      },
  actorName?: string,
  actorRole?: PortalRole
): Promise<FinanceRecord | null> {
  const sb = requireAdminClient();
  const patchPayload: Record<string, unknown> = {};
  if (typeof updates === "string") {
    patchPayload.status = updates;
  } else {
    if (updates.status !== undefined) patchPayload.status = updates.status;
    if (updates.title !== undefined) patchPayload.title = updates.title.trim();
    if (updates.wingId !== undefined) patchPayload.wing_id = updates.wingId.trim();
    if (updates.category !== undefined) patchPayload.category = updates.category;
    if (updates.amountPkr !== undefined) patchPayload.amount_pkr = updates.amountPkr;
    if (updates.date !== undefined) patchPayload.record_date = updates.date.trim();
  }

  if (Object.keys(patchPayload).length === 0) return null;

  const { data } = await sb
    .from("finance_records")
    .update(patchPayload)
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
    const actionLabel =
      typeof updates === "string"
        ? `FINANCE_${updates.toUpperCase().replace(/\s+/g, "_")}`
        : "FINANCE_RECORD_UPDATED";
    await appendAuditLog(
      actorName,
      actorRole,
      actionLabel,
      `${rec.title} (PKR ${rec.amountPkr.toLocaleString()}) [${rec.status}]`
    );
  }
  return rec;
}

export async function deleteFinanceRecord(
  id: string,
  actorName: string,
  actorRole: PortalRole
): Promise<boolean> {
  const sb = requireAdminClient();
  const { data: existing } = await sb
    .from("finance_records")
    .select(DB_PROJECTIONS.FINANCE)
    .eq("id", id)
    .maybeSingle();
  if (!existing) return false;

  const { error } = await sb.from("finance_records").delete().eq("id", id);
  if (error) {
    throw new Error(error.message || "Failed to delete finance record.");
  }

  await appendAuditLog(
    actorName,
    actorRole,
    "FINANCE_RECORD_DELETED",
    `${String(existing.title)} (PKR ${Number(existing.amount_pkr).toLocaleString()})`
  );
  return true;
}

export async function createFinanceRecord(
  input: {
    title: string;
    wingId: string;
    category: FinanceRecord["category"];
    amountPkr: number;
    status?: FinanceRecord["status"];
    date?: string;
  },
  actorName: string,
  actorRole: PortalRole
): Promise<FinanceRecord> {
  const sb = requireAdminClient();
  const recordDate = input.date || new Date().toISOString().split("T")[0];
  const { data, error } = await sb
    .from("finance_records")
    .insert({
      id: `fin-${Date.now()}`,
      title: input.title.trim(),
      wing_id: input.wingId.trim(),
      category: input.category,
      amount_pkr: input.amountPkr,
      status: input.status || "Pending Audit",
      record_date: recordDate,
    })
    .select(DB_PROJECTIONS.FINANCE)
    .single();

  if (error || !data) {
    throw new Error(error?.message || "Failed to create finance record.");
  }

  const rec: FinanceRecord = {
    id: String(data.id),
    title: String(data.title),
    wingId: String(data.wing_id),
    category: data.category as FinanceRecord["category"],
    amountPkr: Number(data.amount_pkr),
    status: data.status as FinanceRecord["status"],
    date: String(data.record_date),
  };

  await appendAuditLog(
    actorName,
    actorRole,
    "FINANCE_RECORD_CREATED",
    `${rec.title} (PKR ${rec.amountPkr.toLocaleString()})`
  );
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
    const cleanQ = (opts.q || "").trim().toLowerCase();
    const cleanType = (opts.type || "all").trim().toLowerCase();
    const cleanStatus = (opts.status || "all").trim().toLowerCase();
    const filtered = CERTIFICATES_DATABASE.filter((c) => {
      if (cleanType !== "all" && c.type.toLowerCase() !== cleanType) {
        return false;
      }
      if (cleanStatus !== "all" && c.status.toLowerCase() !== cleanStatus) {
        return false;
      }
      if (!cleanQ) return true;
      return (
        c.certCode.toLowerCase().includes(cleanQ) ||
        c.recipientName.toLowerCase().includes(cleanQ) ||
        (c.memberId || "").toLowerCase().includes(cleanQ) ||
        c.eventOrRole.toLowerCase().includes(cleanQ)
      );
    });
    return paginateItems(filtered, page, limit);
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
    query = query.not(
      "status",
      "in",
      '("Pending Approval","Rejected","Archived")'
    );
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
  let { data, count, error } = await query.range(start, start + limit - 1);
  if (error && /registration_open/i.test(error.message || "")) {
    let fbQuery = sb
      .from("events")
      .select(DB_PROJECTIONS.EVENT_BASE, { count: "exact" })
      .order("event_date", { ascending: true });
    if (!opts.includeUnapproved) {
      fbQuery = fbQuery.not(
        "status",
        "in",
        '("Pending Approval","Rejected","Archived")'
      );
    }
    if (opts.category && opts.category.toLowerCase() !== "all") {
      fbQuery = fbQuery.ilike("category", opts.category.trim());
    }
    if (opts.wing && opts.wing.toLowerCase() !== "all") {
      fbQuery = fbQuery.eq("wing_id", opts.wing.trim().toLowerCase());
    }
    if (opts.q?.trim()) {
      const safeTerm = opts.q.trim().replace(/[,%()]/g, "");
      fbQuery = fbQuery.or(
        `title.ilike.%${safeTerm}%,description.ilike.%${safeTerm}%,location.ilike.%${safeTerm}%`
      );
    }
    const fbRes = await fbQuery.range(start, start + limit - 1);
    data = fbRes.data as unknown as typeof data;
    count = fbRes.count;
  }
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
  let { data, error } = await sb
    .from("events")
    .select(DB_PROJECTIONS.EVENT)
    .eq("slug", slug)
    .not("status", "in", '("Pending Approval","Rejected")')
    .maybeSingle();

  if (error && /registration_open/i.test(error.message || "")) {
    const fb = await sb
      .from("events")
      .select(DB_PROJECTIONS.EVENT_BASE)
      .eq("slug", slug)
      .not("status", "in", '("Pending Approval","Rejected")')
      .maybeSingle();
    data = fb.data as unknown as typeof data;
  }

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
      `application_code.ilike.%${safeTerm}%,name.ilike.%${safeTerm}%,email.ilike.%${safeTerm}%,university.ilike.%${safeTerm}%,roll_number.ilike.%${safeTerm}%,department.ilike.%${safeTerm}%`
    );
  }

  const start = (page - 1) * limit;
  let { data, count, error } = await query.range(start, start + limit - 1);

  if (
    error &&
    /whatsapp_number|semester_or_role|experience_level|skill_domains|chapter_note|declaration_accepted/i.test(
      error.message || ""
    )
  ) {
    let fbQuery = sb
      .from("applications")
      .select(DB_PROJECTIONS.APPLICATION_BASE, { count: "exact" })
      .order("created_at", { ascending: false });
    if (opts.wingsFilter && opts.wingsFilter.length > 0) {
      fbQuery = fbQuery.in("preferred_wing", opts.wingsFilter);
    }
    if (opts.status && opts.status.toLowerCase() !== "all") {
      fbQuery = fbQuery.ilike("status", opts.status.trim());
    }
    if (opts.q?.trim()) {
      const safeTerm = opts.q.trim().replace(/[,%()]/g, "");
      fbQuery = fbQuery.or(
        `application_code.ilike.%${safeTerm}%,name.ilike.%${safeTerm}%,email.ilike.%${safeTerm}%,university.ilike.%${safeTerm}%,roll_number.ilike.%${safeTerm}%,department.ilike.%${safeTerm}%`
      );
    }
    const fbRes = await fbQuery.range(start, start + limit - 1);
    data = fbRes.data as unknown as typeof data;
    count = fbRes.count;
  }

  const total = count || 0;
  const totalPages = Math.max(1, Math.ceil(total / limit));

  const mapped = (data || []).map((r) =>
    mapAppRow(r as unknown as Record<string, unknown>)
  );
  mapped.sort((a, b) => {
    const rank = (x: MembershipApplication) =>
      x.status === "Pending" && x.interviewDate
        ? 0
        : x.status === "Pending"
        ? 1
        : 2;
    const ra = rank(a);
    const rb = rank(b);
    if (ra !== rb) return ra - rb;
    if (ra === 0 && a.interviewDate && b.interviewDate) {
      const cmp = a.interviewDate.localeCompare(b.interviewDate);
      if (cmp !== 0) return cmp;
    }
    const ta = a.createdAt || a.submittedAt || "";
    const tb = b.createdAt || b.submittedAt || "";
    return tb.localeCompare(ta);
  });

  return {
    items: mapped,
    total,
    page: Math.min(page, totalPages),
    limit,
    totalPages,
  };
}

export async function getApplicationsByIds(
  ids: string[]
): Promise<MembershipApplication[]> {
  if (ids.length === 0) return [];
  const sb = getSupabaseAdmin();
  if (!sb) return [];
  await ensureDatabaseSeeded();
  let { data, error } = await sb
    .from("applications")
    .select(DB_PROJECTIONS.APPLICATION)
    .in("id", ids);

  if (
    error &&
    /whatsapp_number|semester_or_role|experience_level|skill_domains|chapter_note|declaration_accepted/i.test(
      error.message || ""
    )
  ) {
    const fb = await sb
      .from("applications")
      .select(DB_PROJECTIONS.APPLICATION_BASE)
      .in("id", ids);
    data = fb.data as unknown as typeof data;
  }

  return (data || []).map((r) =>
    mapAppRow(r as unknown as Record<string, unknown>)
  );
}

export async function updateApplicationInterviewSchedule(
  input: {
    id: string;
    preferredWing?: string;
    interviewDate?: string;
    interviewStartTime?: string;
    interviewEndTime?: string;
    interviewVenue?: string;
    interviewerName?: string;
    interviewNotes?: string;
  },
  actorName: string,
  actorRole: PortalRole
): Promise<MembershipApplication | null> {
  const sb = requireAdminClient();
  await ensureDatabaseSeeded();

  const patch: Record<string, unknown> = {};
  if (input.preferredWing !== undefined) {
    patch.preferred_wing = input.preferredWing.trim();
  }
  if (input.interviewDate !== undefined) {
    patch.interview_date = input.interviewDate.trim() || null;
  }
  if (input.interviewStartTime !== undefined) {
    patch.interview_start_time = input.interviewStartTime.trim() || null;
  }
  if (input.interviewEndTime !== undefined) {
    patch.interview_end_time = input.interviewEndTime.trim() || null;
  }
  if (input.interviewVenue !== undefined) {
    patch.interview_venue = input.interviewVenue.trim() || null;
  }
  if (input.interviewerName !== undefined) {
    patch.interviewer_name = input.interviewerName.trim() || null;
  }
  if (input.interviewNotes !== undefined) {
    patch.interview_notes = input.interviewNotes.trim() || null;
  }

  let { data, error } = await sb
    .from("applications")
    .update(patch)
    .eq("id", input.id)
    .select(DB_PROJECTIONS.APPLICATION)
    .maybeSingle();

  if (
    error &&
    /whatsapp_number|semester_or_role|experience_level|skill_domains|chapter_note|declaration_accepted/i.test(
      error.message || ""
    )
  ) {
    const fb = await sb
      .from("applications")
      .update(patch)
      .eq("id", input.id)
      .select(DB_PROJECTIONS.APPLICATION_BASE)
      .maybeSingle();
    data = fb.data as unknown as typeof data;
    error = fb.error;
  }

  if (error) {
    throw new Error(error.message || "Failed to update interview schedule.");
  }
  if (!data) return null;

  const mapped = mapAppRow(data as unknown as Record<string, unknown>);
  await appendAuditLog(
    actorName,
    actorRole,
    "INTERVIEW_SCHEDULE_UPDATED",
    `${mapped.applicationCode || mapped.id} (${mapped.name})`
  );
  return mapped;
}

export async function markInterviewInvitesSent(
  ids: string[],
  actorName: string,
  actorRole: PortalRole
): Promise<void> {
  if (ids.length === 0) return;
  const sb = requireAdminClient();
  const sentAt = new Date().toISOString();
  await sb
    .from("applications")
    .update({ interview_invite_sent_at: sentAt })
    .in("id", ids);

  await appendAuditLog(
    actorName,
    actorRole,
    "INTERVIEW_INVITE_DISPATCHED",
    `${ids.length} candidate(s) invited (${ids.join(", ")})`
  );
}

export async function getUpcomingPublishedEvents(): Promise<AxonEvent[]> {
  const sb = getSupabaseAdmin();
  if (!sb) return [];
  await ensureDatabaseSeeded();
  let { data, error } = await sb
    .from("events")
    .select(DB_PROJECTIONS.EVENT)
    .in("status", ["Registrations Open", "Scheduled"])
    .order("event_date", { ascending: true });

  if (error && /registration_open/i.test(error.message || "")) {
    const fb = await sb
      .from("events")
      .select(DB_PROJECTIONS.EVENT_BASE)
      .in("status", ["Registrations Open", "Scheduled"])
      .order("event_date", { ascending: true });
    data = fb.data as unknown as typeof data;
  }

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
    allTasks,
    teamMembers,
    wings,
    organizationSettings,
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
    getWingTasks(),
    getAllSessionMembers(),
    getAllWings(false),
    getOrganizationSettings(),
  ]);

  if (memberRaw) {
    await syncOverdueTaskReminders(memberRaw.username, allTasks).catch(
      () => null
    );
  }
  const notifications = memberRaw
    ? await getUserNotifications(memberRaw.username, 40).catch(() => [])
    : [];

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

  const canDesk = memberRaw
    ? canOpenInterviewDesk(
        memberRaw.rbacRole,
        resolveFeaturePermissions(
          memberRaw.rbacRole,
          memberRaw.wingId,
          memberRaw.featurePermissions
        )
      )
    : canOpenInterviewDesk(session.rbacRole);

  const interviewApplications = canDesk
    ? (await queryApplications({ limit: 50 }).catch(() => null))?.items || []
    : [];

  return {
    member: memberRaw ? sanitizeSessionMember(memberRaw) : null,
    myProjects: projResult.items,
    myBlogs,
    myCertificates,
    myEndorsements: endorsements,
    myRsvps,
    upcomingEvents,
    tasks: allTasks,
    notifications,
    teamMembers,
    wings,
    organizationSettings,
    interviewApplications,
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
