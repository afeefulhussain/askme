import { NextRequest, NextResponse } from "next/server";
import { handleApiError, rateLimitedResponse } from "@/lib/apiResponse";
import {
  canAccessAdmin,
  canApproveApplications,
  canOpenAdminWorkspace,
  isSuperAdmin,
} from "@/lib/auth";
import {
  createApplication,
  queryApplications,
  reviewApplication,
} from "@/lib/db";
import { getAuthenticatedContext } from "@/lib/sessionContext";
import {
  sendApplicationReceivedEmail,
  sendOnboardingWelcomeEmail,
} from "@/lib/email";
import { enqueueEmailDispatchJob } from "@/lib/jobs";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";
import type { PortalRole } from "@/lib/types";
import { applicationReviewSchema, applicationSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await getAuthenticatedContext();
    if (
      !ctx ||
      (!canAccessAdmin(ctx.member.rbacRole) &&
        !canOpenAdminWorkspace(ctx.member.rbacRole, ctx.permissions))
    ) {
      return NextResponse.json(
        { error: "Unauthorized: Leadership access required." },
        { status: 403 }
      );
    }

    const session = ctx.session;
    const params = req.nextUrl.searchParams;
    const q = (params.get("q") || "").trim();
    const status = (params.get("status") || "all").trim();
    const page = Number(params.get("page") || "1") || 1;
    const limit = Number(params.get("limit") || "10") || 10;

    let wingsFilter: string[] | undefined;
    if (
      !isSuperAdmin(session.rbacRole) &&
      session.rbacRole !== "ADVISOR" &&
      !ctx.permissions.can_approve_members
    ) {
      wingsFilter =
        session.rbacRole === "CORE_LEAD"
          ? session.supervisedWings
          : [session.wingId];
      if (wingsFilter.length === 0) {
        return NextResponse.json({
          applications: [],
          total: 0,
          page: 1,
          limit,
          totalPages: 1,
        });
      }
    }

    const paged = await queryApplications({
      q,
      status,
      wingsFilter,
      page,
      limit,
    });

    return NextResponse.json({
      applications: paged.items,
      total: paged.total,
      page: paged.page,
      limit: paged.limit,
      totalPages: paged.totalPages,
    });
  } catch (err) {
    return handleApiError(err, "Failed to query applications.");
  }
}

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req.headers);
    const rate = await checkRateLimit(`apps:submit:${ip}`, 10, 15 * 60 * 1000);
    if (!rate.allowed) {
      return rateLimitedResponse(rate);
    }

    const raw = await req.json();
    const parsed = applicationSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Name, email, university, and technical statement are required.",
        },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const preferredWing = d.preferredWing || "technical";
    const app = await createApplication({
      name: d.name,
      email: d.email,
      password: d.password,
      rollNumber: d.rollNumber,
      department: d.department,
      university: d.university,
      roleType: d.roleType,
      preferredWing,
      githubUsername: d.githubUsername || "",
      linkedin: d.linkedin,
      avatarUrl: d.avatarUrl,
      skillsInput: d.skillsInput,
      statement: d.statement,
    });

    await enqueueEmailDispatchJob(
      `Application confirmation -> ${app.email} (${app.applicationCode || app.id})`,
      () =>
        sendApplicationReceivedEmail({
          email: app.email,
          name: app.name,
          applicationId: app.id,
          applicationCode: app.applicationCode,
          wingName: app.preferredWing,
          roleType: app.roleType,
        })
    );

    return NextResponse.json({ application: app }, { status: 201 });
  } catch (err) {
    return handleApiError(err, "Failed to submit membership application.");
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const ctx = await getAuthenticatedContext();
    if (
      !ctx ||
      !canApproveApplications(ctx.member.rbacRole, ctx.permissions)
    ) {
      return NextResponse.json(
        {
          error:
            "Access Denied: Membership approval permission is disabled for this account.",
        },
        { status: 403 }
      );
    }

    const raw = await req.json();
    const parsed = applicationReviewSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Valid application ID and decision are required.",
        },
        { status: 400 }
      );
    }

    const requestedRole: PortalRole =
      parsed.data.assignedRole || "APPROVED_MEMBER";
    const safeRole: PortalRole =
      requestedRole === "SUPER_ADMIN" && !isSuperAdmin(ctx.member.rbacRole)
        ? "APPROVED_MEMBER"
        : requestedRole;

    const updated = await reviewApplication({
      id: parsed.data.id,
      decision: parsed.data.decision,
      assignedWing: parsed.data.assignedWing,
      assignedRole: safeRole,
      actorName: ctx.member.name,
      actorRole: ctx.member.rbacRole,
    });

    if (!updated) {
      return NextResponse.json(
        { error: "Application not found." },
        { status: 404 }
      );
    }

    if (
      updated.status === "Approved" &&
      updated.generatedMemberId &&
      updated.generatedUsername
    ) {
      const issuedPassword = updated.issuedInitialPassword;
      await enqueueEmailDispatchJob(
        `Welcome email -> ${updated.email} (${updated.generatedMemberId})`,
        () =>
          sendOnboardingWelcomeEmail({
            email: updated.email,
            name: updated.name,
            memberId: updated.generatedMemberId!,
            wingName: updated.preferredWing,
            username: updated.generatedUsername!,
            initialPassword: issuedPassword,
          })
      );
    }

    return NextResponse.json({ application: updated });
  } catch (err) {
    return handleApiError(err, "Failed to review application.");
  }
}
