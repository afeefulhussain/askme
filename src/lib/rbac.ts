import type {
  AxonMember,
  OrganizationSettings,
  PortalRole,
  PublicAxonMember,
  SafeSessionMember,
  TaskStatus,
  UserFeaturePermissionOverrides,
  UserFeaturePermissions,
} from "@/lib/types";

export const DEFAULT_ROLE_TITLES: Record<PortalRole, string> = {
  PUBLIC_VISITOR: "Public Visitor",
  PENDING_APPLICANT: "Pending Applicant",
  APPROVED_MEMBER: "Member",
  CO_DIRECTOR: "Wing Co-Director",
  DIRECTOR: "Wing Director",
  CORE_LEAD: "Core Team Lead",
  CORE_AUDITOR: "Core Finance Auditor",
  ADVISOR: "Faculty Advisor (Patron)",
  SUPER_ADMIN: "President",
};

export const DEFAULT_ORGANIZATION_SETTINGS: OrganizationSettings = {
  topTitle: "President",
  roleTitles: { ...DEFAULT_ROLE_TITLES },
};

export const FEATURE_PERMISSION_DEFINITIONS: ReadonlyArray<{
  key: keyof UserFeaturePermissions;
  label: string;
  description: string;
}> = [
  {
    key: "can_assign_tasks",
    label: "Assign Tasks",
    description: "Create and assign Trello board deliverables to direct reports.",
  },
  {
    key: "can_approve_members",
    label: "Approve Members",
    description: "Review and approve/reject induction applications in /join.",
  },
  {
    key: "can_issue_certificates",
    label: "Issue Certificates",
    description: "Issue, revoke, or bulk-import credentials via CSV hub.",
  },
  {
    key: "can_manage_events",
    label: "Manage Events",
    description: "Submit and coordinate official AXON events and schedules.",
  },
  {
    key: "can_moderate_content",
    label: "Moderate Content",
    description: "Legacy combined moderation switch for projects and blogs.",
  },
  {
    key: "can_manage_blogs",
    label: "Manage Blogs",
    description: "Review, approve, or reject research articles and blog submissions.",
  },
  {
    key: "can_manage_projects",
    label: "Manage Projects",
    description: "Review, approve, or reject member engineering project submissions.",
  },
  {
    key: "can_view_finance",
    label: "View & Audit Finance",
    description: "Inspect budgets/expenses ledger and verification status.",
  },
];

const ALL_FALSE_PERMISSIONS: UserFeaturePermissions = {
  can_assign_tasks: false,
  can_approve_members: false,
  can_issue_certificates: false,
  can_manage_events: false,
  can_moderate_content: false,
  can_manage_blogs: false,
  can_manage_projects: false,
  can_view_finance: false,
};

export function getDefaultFeaturePermissions(
  role: PortalRole,
  wingId: string
): UserFeaturePermissions {
  switch (role) {
    case "SUPER_ADMIN":
      return {
        can_assign_tasks: true,
        can_approve_members: true,
        can_issue_certificates: true,
        can_manage_events: true,
        can_moderate_content: true,
        can_manage_blogs: true,
        can_manage_projects: true,
        can_view_finance: true,
      };
    case "ADVISOR":
      return {
        can_assign_tasks: true,
        can_approve_members: false,
        can_issue_certificates: false,
        can_manage_events: true,
        can_moderate_content: false,
        can_manage_blogs: false,
        can_manage_projects: false,
        can_view_finance: true,
      };
    case "CORE_AUDITOR":
      return {
        ...ALL_FALSE_PERMISSIONS,
        can_view_finance: true,
      };
    case "CORE_LEAD":
      return {
        can_assign_tasks: true,
        can_approve_members: true,
        can_issue_certificates: false,
        can_manage_events: true,
        can_moderate_content: false,
        can_manage_blogs: false,
        can_manage_projects: false,
        can_view_finance: false,
      };
    case "DIRECTOR":
    case "CO_DIRECTOR":
      return {
        can_assign_tasks: true,
        can_approve_members: false,
        can_issue_certificates: wingId === "technical",
        can_manage_events: false,
        can_moderate_content: false,
        can_manage_blogs: false,
        can_manage_projects: false,
        can_view_finance: false,
      };
    default:
      return { ...ALL_FALSE_PERMISSIONS };
  }
}

export function resolveFeaturePermissions(
  role: PortalRole,
  wingId: string,
  overrides?: UserFeaturePermissionOverrides | null
): UserFeaturePermissions {
  if (role === "PUBLIC_VISITOR" || role === "PENDING_APPLICANT") {
    return { ...ALL_FALSE_PERMISSIONS };
  }
  const defaults = getDefaultFeaturePermissions(role, wingId);
  if (!overrides) return defaults;
  return {
    can_assign_tasks: overrides.can_assign_tasks ?? defaults.can_assign_tasks,
    can_approve_members:
      overrides.can_approve_members ?? defaults.can_approve_members,
    can_issue_certificates:
      overrides.can_issue_certificates ?? defaults.can_issue_certificates,
    can_manage_events: overrides.can_manage_events ?? defaults.can_manage_events,
    can_moderate_content:
      overrides.can_moderate_content ?? defaults.can_moderate_content,
    can_manage_blogs:
      overrides.can_manage_blogs ??
      overrides.can_moderate_content ??
      defaults.can_manage_blogs,
    can_manage_projects:
      overrides.can_manage_projects ??
      overrides.can_moderate_content ??
      defaults.can_manage_projects,
    can_view_finance: overrides.can_view_finance ?? defaults.can_view_finance,
  };
}

export function normalizeTaskStatus(status?: string): TaskStatus {
  if (status === "In Progress") return "In Progress";
  if (status === "Pending") return "Pending";
  if (status === "Completed") return "Completed";
  return "Assigned";
}

export function canAccessDashboard(role: PortalRole): boolean {
  return role !== "PUBLIC_VISITOR" && role !== "PENDING_APPLICANT";
}

export function canSubmitProjects(role: PortalRole): boolean {
  return canAccessDashboard(role);
}

export function canSubmitBlogs(role: PortalRole): boolean {
  return canAccessDashboard(role);
}

export function canWriteBlogs(role: PortalRole): boolean {
  return canSubmitBlogs(role);
}

export function canEndorseMembers(role: PortalRole): boolean {
  return (
    role === "CO_DIRECTOR" ||
    role === "DIRECTOR" ||
    role === "CORE_LEAD" ||
    role === "ADVISOR" ||
    role === "SUPER_ADMIN"
  );
}

export function canAccessAdmin(role: PortalRole): boolean {
  return (
    role === "CO_DIRECTOR" ||
    role === "DIRECTOR" ||
    role === "CORE_LEAD" ||
    role === "CORE_AUDITOR" ||
    role === "ADVISOR" ||
    role === "SUPER_ADMIN"
  );
}

export function canOpenAdminWorkspace(
  role: PortalRole,
  permissions?: UserFeaturePermissions | null
): boolean {
  if (canAccessAdmin(role)) return true;
  if (!permissions || !canAccessDashboard(role)) return false;
  return Boolean(
    permissions.can_approve_members ||
      permissions.can_issue_certificates ||
      permissions.can_manage_events ||
      permissions.can_moderate_content ||
      permissions.can_manage_blogs ||
      permissions.can_manage_projects ||
      permissions.can_view_finance
  );
}

export function isSuperAdmin(role: PortalRole): boolean {
  return role === "SUPER_ADMIN";
}

export function canResetPasswords(role: PortalRole): boolean {
  return role === "SUPER_ADMIN";
}

export function canApproveApplications(
  role: PortalRole,
  permissions?: UserFeaturePermissions | null
): boolean {
  if (role === "SUPER_ADMIN") return true;
  if (permissions) return Boolean(permissions.can_approve_members);
  return role === "CORE_LEAD";
}

export function canOpenInterviewDesk(
  role: PortalRole,
  permissions?: UserFeaturePermissions | null
): boolean {
  return canApproveApplications(role, permissions);
}

export function canCreateEventProposal(
  role: PortalRole,
  permissions?: UserFeaturePermissions | null
): boolean {
  if (role === "SUPER_ADMIN") return true;
  if (permissions) return Boolean(permissions.can_manage_events);
  return role === "CORE_LEAD" || role === "ADVISOR";
}

export function canManageEvents(
  role: PortalRole,
  permissions?: UserFeaturePermissions | null
): boolean {
  return canCreateEventProposal(role, permissions);
}

export function canManageBlogs(
  role: PortalRole,
  permissions?: UserFeaturePermissions | null
): boolean {
  if (role === "SUPER_ADMIN") return true;
  return Boolean(permissions?.can_manage_blogs || permissions?.can_moderate_content);
}

export function canManageProjects(
  role: PortalRole,
  permissions?: UserFeaturePermissions | null
): boolean {
  if (role === "SUPER_ADMIN") return true;
  return Boolean(permissions?.can_manage_projects || permissions?.can_moderate_content);
}

export function canApproveEventsAndContent(
  role: PortalRole,
  permissions?: UserFeaturePermissions | null
): boolean {
  if (role === "SUPER_ADMIN") return true;
  return Boolean(
    permissions?.can_moderate_content ||
      permissions?.can_manage_blogs ||
      permissions?.can_manage_projects
  );
}

export function canUploadCertificateCsv(
  role: PortalRole,
  wingId: string,
  permissions?: UserFeaturePermissions | null
): boolean {
  if (permissions) return permissions.can_issue_certificates;
  if (role === "SUPER_ADMIN") return true;
  return (
    (role === "DIRECTOR" || role === "CO_DIRECTOR") && wingId === "technical"
  );
}

export function canViewFinanceAndAudit(
  role: PortalRole,
  permissions?: UserFeaturePermissions | null
): boolean {
  if (permissions) return permissions.can_view_finance;
  return (
    role === "SUPER_ADMIN" ||
    role === "CORE_AUDITOR" ||
    role === "ADVISOR"
  );
}

export function canModifyFinanceLedger(role: PortalRole): boolean {
  return role === "SUPER_ADMIN";
}

export function sanitizePublicMember(member: AxonMember): PublicAxonMember {
  const {
    passwordHash: _passwordHash,
    reportsTo: _reportsTo,
    reportsToUsername: _reportsToUsername,
    supervisedWings: _supervisedWings,
    portalResponsibilities: _portalResp,
    featurePermissions: _featurePerms,
    resolvedPermissions: _resolvedPerms,
    ...safe
  } = member;
  void _passwordHash;
  void _reportsTo;
  void _reportsToUsername;
  void _supervisedWings;
  void _portalResp;
  void _featurePerms;
  void _resolvedPerms;
  return safe;
}

export function sanitizeSessionMember(member: AxonMember): SafeSessionMember {
  const { passwordHash: _passwordHash, ...safe } = member;
  void _passwordHash;
  return safe;
}

export function formatRbacLabel(
  role: PortalRole,
  settings?: OrganizationSettings | null
): string {
  const titles = settings?.roleTitles;
  if (role === "SUPER_ADMIN") {
    const topTitle = settings?.topTitle?.trim() || titles?.SUPER_ADMIN?.trim() || "President";
    return `Super Admin (${topTitle})`;
  }
  if (titles && titles[role]) {
    return titles[role];
  }
  return DEFAULT_ROLE_TITLES[role] || "Public Visitor";
}
