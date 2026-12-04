import React from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getDashboardBundle } from "@/lib/db";
import {
  filterTasksForActor,
  getAssignableTargetsForActor,
  getScopedHierarchySummary,
} from "@/lib/hierarchy";
import { getAuthenticatedContext } from "@/lib/sessionContext";
import MemberDashboardClient from "@/components/MemberDashboardClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Member Operations Workspace",
  description:
    "Authenticated AXON Member Dashboard, Digital ID, Task Board, Notifications, and Portfolio Builder.",
  robots: { index: false, follow: false },
};

export default async function MemberDashboardPage({
  searchParams,
}: {
  searchParams?: Promise<{ tab?: string }>;
}) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) {
    redirect("/login");
  }

  const [bundle, resolvedSearch] = await Promise.all([
    getDashboardBundle(ctx.session).catch(() => null),
    searchParams || Promise.resolve({}),
  ]);

  const activeMember = bundle?.member || ctx.member;
  const allMembers = bundle?.teamMembers || [activeMember];
  const wings = bundle?.wings || [];
  const orgSettings = bundle?.organizationSettings || ctx.settings;

  const scopedTasks = filterTasksForActor(
    activeMember,
    bundle?.tasks || [],
    allMembers,
    wings
  );
  const assignableTargets = getAssignableTargetsForActor(
    activeMember,
    allMembers,
    wings
  );
  const hierarchySummary = getScopedHierarchySummary(
    activeMember,
    allMembers,
    wings
  );

  const tabParam = (resolvedSearch as { tab?: string })?.tab;
  const validInitialTabs = new Set([
    "id-card",
    "tasks",
    "interviews",
    "notifications",
    "portfolio",
    "projects",
    "blogs",
    "certificates",
  ]);

  return (
    <MemberDashboardClient
      initialMember={{
        ...activeMember,
        resolvedPermissions: ctx.permissions,
      }}
      initialProjects={bundle?.myProjects || []}
      initialBlogs={bundle?.myBlogs || []}
      initialCertificates={bundle?.myCertificates || []}
      wings={wings}
      initialTasks={scopedTasks}
      initialNotifications={bundle?.notifications || []}
      initialInterviewApplications={bundle?.interviewApplications || []}
      assignableTargets={assignableTargets}
      hierarchySummary={hierarchySummary}
      organizationSettings={orgSettings}
      initialTab={
        tabParam && validInitialTabs.has(tabParam)
          ? (tabParam as
              | "id-card"
              | "tasks"
              | "interviews"
              | "notifications"
              | "portfolio"
              | "projects"
              | "blogs"
              | "certificates")
          : "id-card"
      }
    />
  );
}
