import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import {
  canOpenAdminWorkspace,
  canOpenInterviewDesk,
  canViewFinanceAndAudit,
  formatRbacLabel,
  isSuperAdmin,
} from "@/lib/auth";
import {
  getAllSessionMembers,
  getAllWings,
  getFinanceAndAuditData,
  getInquiries,
  getRoleHistory,
  getWingTasks,
  queryApplications,
  queryBlogs,
  queryCertificates,
  queryEvents,
  queryProjects,
} from "@/lib/db";
import {
  filterTasksForActor,
  getAllottedWingsForCore,
  getAssignableTargetsForActor,
} from "@/lib/hierarchy";
import { listBackgroundJobs } from "@/lib/jobs";
import { getAuthenticatedContext } from "@/lib/sessionContext";
import AdminPanelClient from "@/components/AdminPanelClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Executive Council & Wing Management Portal",
  description: "AXON RBAC Governance Console at askme.pk.",
  robots: { index: false, follow: false },
};

export default async function AdminPage() {
  const ctx = await getAuthenticatedContext();
  if (!ctx) {
    redirect("/login");
  }

  const { session, permissions, settings } = ctx;

  if (!canOpenAdminWorkspace(session.rbacRole, permissions)) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-20 font-mono text-xs">
        <div className="p-8 rounded-2xl bg-void-card border border-red-500/40 text-center space-y-4">
          <ShieldAlert className="w-10 h-10 text-red-500 mx-auto" />
          <div className="text-red-500 font-bold uppercase">
            403 // INSUFFICIENT RBAC CLEARANCE
          </div>
          <h1 className="font-serif text-2xl font-bold text-ink">
            Council &amp; Directorate Console Restricted
          </h1>
          <p className="text-slate-700 dark:text-slate-300 font-sans text-sm leading-relaxed">
            Your current role (
            <strong className="text-ink">
              {formatRbacLabel(session.rbacRole, settings)}
            </strong>
            ) does not permit access to{" "}
            <code className="text-cyan-axon">/admin</code>. Only Directors,
            Co-Directors, Core Team Leads, Core Auditor, Faculty Advisor, or{" "}
            {settings.topTitle} (or accounts granted delegated permissions) may
            access management consoles.
          </p>
          <div className="pt-2 flex justify-center gap-3">
            <Link
              href="/dashboard"
              className="px-5 py-2.5 bg-cyan-axon text-white dark:text-[#07090E] font-bold uppercase rounded"
            >
              Go to Member Dashboard
            </Link>
            <Link
              href="/login"
              className="px-5 py-2.5 bg-void-subtle border border-void-border text-ink rounded"
            >
              Switch Account
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const isSuper = isSuperAdmin(session.rbacRole);
  const fullOrgScope = isSuper || session.rbacRole === "ADVISOR";
  const isCoreLead = session.rbacRole === "CORE_LEAD";
  const showFinance = canViewFinanceAndAudit(session.rbacRole, permissions);
  const canSeeApplications = canOpenInterviewDesk(session.rbacRole, permissions);

  const [
    appsRes,
    projRes,
    blogsRes,
    eventsRes,
    allTasks,
    certsRes,
    finAudit,
    inquiries,
    allMembers,
    allWings,
    roleHistory,
    initialJobs,
  ] = await Promise.all([
    canSeeApplications
      ? queryApplications({ limit: 50 }).catch(() => ({ items: [] }))
      : Promise.resolve({ items: [] }),
    queryProjects({ includeUnapproved: true, limit: 50 }).catch(() => ({
      items: [],
    })),
    queryBlogs({ includeUnapproved: true, limit: 50 }).catch(() => ({
      items: [],
    })),
    queryEvents({ includeUnapproved: true, limit: 50 }).catch(() => ({
      items: [],
    })),
    getWingTasks().catch(() => []),
    queryCertificates({ limit: 50 }).catch(() => ({ items: [] })),
    showFinance
      ? getFinanceAndAuditData().catch(() => ({
          financeRecords: [],
          auditLogs: [],
        }))
      : Promise.resolve({ financeRecords: [], auditLogs: [] }),
    fullOrgScope ? getInquiries().catch(() => []) : Promise.resolve([]),
    getAllSessionMembers().catch(() => []),
    getAllWings(isSuper).catch(() => []),
    isSuper ? getRoleHistory(80).catch(() => []) : Promise.resolve([]),
    listBackgroundJobs(20).catch(() => []),
  ]);

  const allottedWings = isCoreLead
    ? getAllottedWingsForCore(ctx.member, allWings)
    : [];
  const allottedIds = new Set(allottedWings.map((w) => w.id));

  const scopeMatchesWing = (wingId: string) => {
    if (fullOrgScope || permissions.can_approve_members) return true;
    if (isCoreLead) return allottedIds.has(wingId);
    return wingId === session.wingId;
  };

  const applications = canSeeApplications ? appsRes.items : [];
  const projects =
    fullOrgScope || permissions.can_moderate_content
      ? projRes.items
      : projRes.items.filter((p) => scopeMatchesWing(p.wingId));
  const blogs =
    fullOrgScope || permissions.can_moderate_content
      ? blogsRes.items
      : blogsRes.items.filter((b) => scopeMatchesWing(b.wingId));
  const events =
    fullOrgScope || permissions.can_manage_events
      ? eventsRes.items
      : eventsRes.items.filter(
          (e) =>
            scopeMatchesWing(e.wingId) || e.submittedBy === session.name
        );

  const tasks = filterTasksForActor(ctx.member, allTasks, allMembers, allWings);
  const assignableTargets = getAssignableTargetsForActor(
    ctx.member,
    allMembers,
    allWings
  );

  // Scoped member visibility: SUPER_ADMIN sees full roster; Core Lead sees allotted directors only; Director sees own wing roster
  const scopedMembers = isSuper ? allMembers : assignableTargets;

  const visibleWings = fullOrgScope
    ? allWings
    : isCoreLead
    ? allottedWings
    : allWings.filter((w) => w.id === session.wingId);

  return (
    <AdminPanelClient
      sessionUser={session}
      currentMember={ctx.member}
      userPermissions={permissions}
      organizationSettings={settings}
      initialRoleHistory={roleHistory}
      initialApplications={applications}
      initialCertificates={certsRes.items}
      initialProjects={projects}
      initialBlogs={blogs}
      initialEvents={events}
      initialTasks={tasks}
      initialFinance={showFinance ? finAudit.financeRecords : []}
      initialAuditLogs={showFinance ? finAudit.auditLogs : []}
      initialInquiries={fullOrgScope ? inquiries : []}
      initialJobs={initialJobs}
      membersList={scopedMembers}
      assignableTargets={assignableTargets}
      allWings={allWings}
      scopedWings={visibleWings}
    />
  );
}
