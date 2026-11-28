import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import {
  canAccessAdmin,
  canViewFinanceAndAudit,
  formatRbacLabel,
  getServerSession,
  isSuperAdmin,
} from "@/lib/auth";
import {
  getAllMembersSafe,
  getFinanceAndAuditData,
  getInquiries,
  getWingTasks,
  queryApplications,
  queryBlogs,
  queryCertificates,
  queryEvents,
  queryProjects,
} from "@/lib/db";
import { listBackgroundJobs } from "@/lib/jobs";
import { WINGS } from "@/data/axonData";
import AdminPanelClient from "@/components/AdminPanelClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Executive Council & Wing Management Portal",
  description: "AXON RBAC Governance Console at askme.pk.",
  robots: { index: false, follow: false },
};

export default async function AdminPage() {
  const session = await getServerSession();
  if (!session) {
    redirect("/login");
  }

  if (!canAccessAdmin(session.rbacRole)) {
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
              {formatRbacLabel(session.rbacRole)}
            </strong>
            ) does not permit access to{" "}
            <code className="text-cyan-axon">/admin</code>. Only Directors,
            Co-Directors, Core Team Leads, Core Auditor, Faculty Advisor, or
            Super Admin may access management consoles.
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

  const fullOrgScope =
    isSuperAdmin(session.rbacRole) || session.rbacRole === "ADVISOR";
  const isCoreLead = session.rbacRole === "CORE_LEAD";
  const showFinance = canViewFinanceAndAudit(session.rbacRole);

  const [
    appsRes,
    projRes,
    blogsRes,
    eventsRes,
    allTasks,
    certsRes,
    finAudit,
    inquiries,
    membersList,
    initialJobs,
  ] = await Promise.all([
    queryApplications({ limit: 50 }).catch(() => ({ items: [] })),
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
    getAllMembersSafe().catch(() => []),
    listBackgroundJobs(20).catch(() => []),
  ]);

  const scopeMatchesWing = (wingId: string) => {
    if (fullOrgScope) return true;
    if (isCoreLead) return session.supervisedWings.includes(wingId);
    return wingId === session.wingId;
  };

  const applications = appsRes.items.filter((a) =>
    scopeMatchesWing(a.preferredWing)
  );
  const projects = projRes.items.filter((p) => scopeMatchesWing(p.wingId));
  const blogs = blogsRes.items.filter((b) => scopeMatchesWing(b.wingId));
  const events = fullOrgScope
    ? eventsRes.items
    : eventsRes.items.filter(
        (e) =>
          scopeMatchesWing(e.wingId) || e.submittedBy === session.name
      );
  const tasks = allTasks.filter((t) => scopeMatchesWing(t.wingId));

  const visibleWings = fullOrgScope
    ? WINGS
    : isCoreLead
    ? WINGS.filter((w) => session.supervisedWings.includes(w.id))
    : WINGS.filter((w) => w.id === session.wingId);

  return (
    <AdminPanelClient
      sessionUser={session}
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
      membersList={membersList}
      allWings={WINGS}
      scopedWings={visibleWings}
    />
  );
}
