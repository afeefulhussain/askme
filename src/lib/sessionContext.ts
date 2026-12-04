import { getServerSession } from "@/lib/auth";
import {
  findMemberByEmail,
  getMemberByUsername,
  getOrganizationSettings,
} from "@/lib/db";
import { resolveFeaturePermissions } from "@/lib/rbac";
import type {
  OrganizationSettings,
  SafeSessionMember,
  SessionUser,
  UserFeaturePermissions,
} from "@/lib/types";
import { sanitizeSessionMember } from "@/lib/rbac";

export interface AuthenticatedContext {
  session: SessionUser;
  member: SafeSessionMember;
  permissions: UserFeaturePermissions;
  settings: OrganizationSettings;
}

/**
 * Resolves the signed session cookie against live PostgreSQL user records and
 * per-user feature toggles so SUPER_ADMIN role/wing/permission changes apply immediately.
 */
export async function getAuthenticatedContext(): Promise<AuthenticatedContext | null> {
  const session = await getServerSession();
  if (!session) return null;

  const [liveMember, settings] = await Promise.all([
    getMemberByUsername(session.username, false)
      .then((m) => m || findMemberByEmail(session.email, false))
      .catch(() => null),
    getOrganizationSettings().catch(() => ({
      topTitle: "President",
      roleTitles: {
        PUBLIC_VISITOR: "Public Visitor",
        PENDING_APPLICANT: "Pending Applicant",
        APPROVED_MEMBER: "Member",
        CO_DIRECTOR: "Wing Co-Director",
        DIRECTOR: "Wing Director",
        CORE_LEAD: "Core Team Lead",
        CORE_AUDITOR: "Core Finance Auditor",
        ADVISOR: "Faculty Advisor (Patron)",
        SUPER_ADMIN: "President",
      },
    })),
  ]);

  if (liveMember) {
    if (liveMember.accountStatus === "removed") {
      return null;
    }

    const safeMember = sanitizeSessionMember(liveMember);
    const permissions = resolveFeaturePermissions(
      safeMember.rbacRole,
      safeMember.wingId,
      safeMember.featurePermissions
    );
    const syncedSession: SessionUser = {
      ...session,
      name: safeMember.name,
      email: safeMember.email,
      memberId: safeMember.memberId,
      rbacRole: safeMember.rbacRole,
      wingId: safeMember.wingId,
      wing: safeMember.wing,
      supervisedWings: safeMember.supervisedWings || [],
      avatar: safeMember.avatar,
      featurePermissions: safeMember.featurePermissions,
    };

    return {
      session: syncedSession,
      member: { ...safeMember, resolvedPermissions: permissions },
      permissions,
      settings,
    };
  }

  // Offline / Supabase-unconfigured fallback using cookie session
  const permissions = resolveFeaturePermissions(
    session.rbacRole,
    session.wingId,
    session.featurePermissions
  );

  const fallbackMember: SafeSessionMember = {
    username: session.username,
    name: session.name,
    headline: `${session.wing} — AXON`,
    memberId: session.memberId,
    designation: session.rbacRole,
    category: "Member",
    supervisedWings: session.supervisedWings || [],
    rbacRole: session.rbacRole,
    wing: session.wing,
    wingId: session.wingId,
    chapter: "IMAC, UET Lahore",
    status: "Active Member",
    avatar: session.avatar,
    bio: "",
    github: "",
    githubUsername: "",
    linkedin: "",
    email: session.email,
    graduationYear: 2027,
    internshipAvailable: true,
    themePreference: "obsidian-cyan",
    isPublic: true,
    portfolioViews: 1,
    education: [],
    skills: { languages: [], frameworks: [], systems: [] },
    timeline: [],
    featurePermissions: session.featurePermissions,
    resolvedPermissions: permissions,
    accountStatus: "approved",
  };

  return {
    session,
    member: fallbackMember,
    permissions,
    settings,
  };
}
