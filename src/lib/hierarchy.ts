import { resolveFeaturePermissions } from "@/lib/rbac";
import type {
  SafeSessionMember,
  UserFeaturePermissions,
  Wing,
  WingTask,
} from "@/lib/types";

export interface ScopedHierarchySummary {
  reportingManager: {
    username: string;
    name: string;
    designation: string;
    wing: string;
  } | null;
  allottedDirectors: Array<{
    director: SafeSessionMember;
    wing: Wing | null;
    memberCount: number;
  }>;
  ownWing: {
    wing: Wing | null;
    memberCount: number;
    teamMembers: SafeSessionMember[];
  } | null;
}

function normalizeHandle(value?: string): string {
  return (value || "").trim().toLowerCase();
}

function matchesMember(
  candidate: Pick<SafeSessionMember, "username" | "name">,
  query?: string
): boolean {
  const target = normalizeHandle(query);
  if (!target) return false;
  return (
    normalizeHandle(candidate.username) === target ||
    normalizeHandle(candidate.name) === target
  );
}

export function isActiveMember(m: SafeSessionMember): boolean {
  return m.rbacRole !== "PENDING_APPLICANT" && m.accountStatus !== "removed";
}

export function resolveReportingManager(
  actor: SafeSessionMember,
  allMembers: SafeSessionMember[],
  wings: Wing[]
): SafeSessionMember | null {
  const active = allMembers.filter(isActiveMember);
  if (actor.reportsToUsername || actor.reportsTo) {
    const direct = active.find(
      (m) =>
        matchesMember(m, actor.reportsToUsername) ||
        matchesMember(m, actor.reportsTo)
    );
    if (direct && direct.username !== actor.username) {
      return direct;
    }
  }

  const ownWing = wings.find((w) => w.id === actor.wingId);
  if (actor.rbacRole === "APPROVED_MEMBER" && ownWing) {
    const director = active.find(
      (m) =>
        matchesMember(m, ownWing.leadUsername) ||
        matchesMember(m, ownWing.lead) ||
        (m.wingId === ownWing.id && m.rbacRole === "DIRECTOR")
    );
    if (director && director.username !== actor.username) return director;
  }

  if (
    (actor.rbacRole === "DIRECTOR" || actor.rbacRole === "CO_DIRECTOR") &&
    ownWing
  ) {
    const coreSupervisor = active.find(
      (m) =>
        matchesMember(m, ownWing.reportsToUsername) ||
        matchesMember(m, ownWing.reportsTo)
    );
    if (coreSupervisor && coreSupervisor.username !== actor.username) {
      return coreSupervisor;
    }
  }

  if (actor.rbacRole === "CORE_LEAD") {
    const president = active.find((m) => m.rbacRole === "SUPER_ADMIN");
    if (president && president.username !== actor.username) return president;
  }

  return null;
}

function getEffectiveDirectorWingIds(
  member: Pick<SafeSessionMember, "wingId" | "supervisedWings">
): string[] {
  return Array.from(
    new Set(
      [
        member.wingId,
        ...(member.supervisedWings || []).filter((w) => w && w !== "all"),
      ].filter(Boolean)
    )
  );
}

export function getAllottedWingsForCore(
  coreMember: Pick<SafeSessionMember, "username" | "name" | "supervisedWings">,
  wings: Wing[]
): Wing[] {
  const supervisedSet = new Set(
    (coreMember.supervisedWings || []).map((w) => w.toLowerCase())
  );
  if (supervisedSet.has("all")) {
    return wings.filter((w) => w.status !== "Archived");
  }
  return wings.filter(
    (w) =>
      w.status !== "Archived" &&
      (supervisedSet.has(w.id.toLowerCase()) ||
        matchesMember(coreMember, w.reportsToUsername) ||
        matchesMember(coreMember, w.reportsTo))
  );
}

/**
 * Computes direct reports allowed for task assignment based on AXON hierarchy:
 * - SUPER_ADMIN / ADVISOR: all active members
 * - CORE_LEAD: allotted Directors / Co-Directors ONLY (never cluttered with wing sub-members)
 * - DIRECTOR / CO_DIRECTOR: active team members inside their own wing (+ direct reports)
 * - APPROVED_MEMBER (if can_assign_tasks granted): active teammates inside their wing
 */
export function getAssignableTargetsForActor(
  actor: SafeSessionMember,
  allMembers: SafeSessionMember[],
  wings: Wing[]
): SafeSessionMember[] {
  const active = allMembers.filter(
    (m) => isActiveMember(m) && m.username !== actor.username
  );

  if (actor.rbacRole === "SUPER_ADMIN" || actor.rbacRole === "ADVISOR") {
    return active;
  }

  if (actor.rbacRole === "CORE_LEAD") {
    const allottedWingIds = new Set(
      getAllottedWingsForCore(actor, wings).map((w) => w.id)
    );
    const allottedUsernames = new Set<string>();
    for (const w of wings) {
      if (allottedWingIds.has(w.id)) {
        if (w.leadUsername) allottedUsernames.add(normalizeHandle(w.leadUsername));
        if (w.coLeadUsername) allottedUsernames.add(normalizeHandle(w.coLeadUsername));
      }
    }
    return active.filter((m) => {
      const isDirectorRank =
        m.rbacRole === "DIRECTOR" || m.rbacRole === "CO_DIRECTOR";
      if (!isDirectorRank) return false;
      const candidateWings = getEffectiveDirectorWingIds(m);
      return (
        candidateWings.some((wId) => allottedWingIds.has(wId)) ||
        allottedUsernames.has(normalizeHandle(m.username)) ||
        matchesMember(actor, m.reportsToUsername) ||
        matchesMember(actor, m.reportsTo)
      );
    });
  }

  if (actor.rbacRole === "DIRECTOR" || actor.rbacRole === "CO_DIRECTOR") {
    const directorWingIds = new Set(getEffectiveDirectorWingIds(actor));
    return active.filter(
      (m) =>
        ((directorWingIds.has(m.wingId) ||
          (m.supervisedWings || []).some((w) => directorWingIds.has(w))) &&
          (m.rbacRole === "APPROVED_MEMBER" ||
            (actor.rbacRole === "DIRECTOR" && m.rbacRole === "CO_DIRECTOR"))) ||
        matchesMember(actor, m.reportsToUsername) ||
        matchesMember(actor, m.reportsTo)
    );
  }

  if (actor.rbacRole === "APPROVED_MEMBER") {
    return active.filter(
      (m) => m.wingId === actor.wingId && m.rbacRole === "APPROVED_MEMBER"
    );
  }

  return [];
}

export function getScopedHierarchySummary(
  actor: SafeSessionMember,
  allMembers: SafeSessionMember[],
  wings: Wing[]
): ScopedHierarchySummary {
  const active = allMembers.filter(isActiveMember);
  const manager = resolveReportingManager(actor, active, wings);
  const reportingManager = manager
    ? {
        username: manager.username,
        name: manager.name,
        designation: manager.designation,
        wing: manager.wing,
      }
    : null;

  const memberCountByWing = new Map<string, number>();
  for (const m of active) {
    memberCountByWing.set(m.wingId, (memberCountByWing.get(m.wingId) || 0) + 1);
  }

  if (actor.rbacRole === "CORE_LEAD") {
    const directors = getAssignableTargetsForActor(actor, active, wings);
    const allottedDirectors = directors.map((director) => ({
      director,
      wing: wings.find((w) => w.id === director.wingId) || null,
      memberCount: memberCountByWing.get(director.wingId) || 0,
    }));
    return { reportingManager, allottedDirectors, ownWing: null };
  }

  if (actor.rbacRole === "DIRECTOR" || actor.rbacRole === "CO_DIRECTOR") {
    const directorWingIds = new Set(getEffectiveDirectorWingIds(actor));
    const wing = wings.find((w) => w.id === actor.wingId) || null;
    const teamMembers = active.filter(
      (m) =>
        (directorWingIds.has(m.wingId) ||
          (m.supervisedWings || []).some((w) => directorWingIds.has(w))) &&
        m.rbacRole !== "CORE_LEAD" &&
        m.rbacRole !== "SUPER_ADMIN" &&
        m.rbacRole !== "ADVISOR"
    );
    return {
      reportingManager,
      allottedDirectors: [],
      ownWing: {
        wing,
        memberCount: teamMembers.length,
        teamMembers,
      },
    };
  }

  if (actor.rbacRole === "SUPER_ADMIN" || actor.rbacRole === "ADVISOR") {
    const directors = active.filter(
      (m) => m.rbacRole === "DIRECTOR" || m.rbacRole === "CO_DIRECTOR"
    );
    return {
      reportingManager,
      allottedDirectors: directors.map((director) => ({
        director,
        wing: wings.find((w) => w.id === director.wingId) || null,
        memberCount: memberCountByWing.get(director.wingId) || 0,
      })),
      ownWing: null,
    };
  }

  return { reportingManager, allottedDirectors: [], ownWing: null };
}

export function filterTasksForActor(
  actor: SafeSessionMember,
  allTasks: WingTask[],
  allMembers: SafeSessionMember[],
  wings: Wing[]
): WingTask[] {
  if (actor.rbacRole === "SUPER_ADMIN" || actor.rbacRole === "ADVISOR") {
    return allTasks;
  }

  const actorUser = normalizeHandle(actor.username);
  const actorName = normalizeHandle(actor.name);
  const isParticipant = (t: WingTask) =>
    normalizeHandle(t.assignedTo) === actorUser ||
    normalizeHandle(t.assignedBy) === actorUser ||
    normalizeHandle(t.ownerName) === actorName;

  if (actor.rbacRole === "CORE_LEAD") {
    const allottedWingIds = new Set(
      getAllottedWingsForCore(actor, wings).map((w) => w.id)
    );
    const directorHandles = new Set(
      getAssignableTargetsForActor(actor, allMembers, wings).map((m) =>
        normalizeHandle(m.username)
      )
    );
    return allTasks.filter(
      (t) =>
        isParticipant(t) ||
        directorHandles.has(normalizeHandle(t.assignedTo)) ||
        allottedWingIds.has(t.wingId)
    );
  }

  if (actor.rbacRole === "DIRECTOR" || actor.rbacRole === "CO_DIRECTOR") {
    const directorWingIds = new Set(getEffectiveDirectorWingIds(actor));
    return allTasks.filter(
      (t) => isParticipant(t) || directorWingIds.has(t.wingId)
    );
  }

  // Regular APPROVED_MEMBER sees tasks assigned to/by them
  return allTasks.filter(isParticipant);
}

export function canActorUpdateTask(
  actor: SafeSessionMember,
  permissions: UserFeaturePermissions,
  task: WingTask,
  allMembers: SafeSessionMember[],
  wings: Wing[]
): boolean {
  if (actor.rbacRole === "SUPER_ADMIN" || actor.rbacRole === "ADVISOR") {
    return true;
  }
  const actorUser = normalizeHandle(actor.username);
  const actorName = normalizeHandle(actor.name);
  if (
    normalizeHandle(task.assignedTo) === actorUser ||
    normalizeHandle(task.assignedBy) === actorUser ||
    normalizeHandle(task.ownerName) === actorName
  ) {
    return true;
  }

  if (!permissions.can_assign_tasks) {
    return false;
  }

  if (actor.rbacRole === "CORE_LEAD") {
    const allottedWings = new Set(
      getAllottedWingsForCore(actor, wings).map((w) => w.id)
    );
    const directors = new Set(
      getAssignableTargetsForActor(actor, allMembers, wings).map((d) =>
        normalizeHandle(d.username)
      )
    );
    return (
      directors.has(normalizeHandle(task.assignedTo)) ||
      allottedWings.has(task.wingId)
    );
  }

  if (actor.rbacRole === "DIRECTOR" || actor.rbacRole === "CO_DIRECTOR") {
    const directorWingIds = new Set(getEffectiveDirectorWingIds(actor));
    return directorWingIds.has(task.wingId);
  }

  return false;
}

export function getMemberEffectivePermissions(
  member: Pick<
    SafeSessionMember,
    "rbacRole" | "wingId" | "featurePermissions"
  >
): UserFeaturePermissions {
  return resolveFeaturePermissions(
    member.rbacRole,
    member.wingId,
    member.featurePermissions
  );
}
