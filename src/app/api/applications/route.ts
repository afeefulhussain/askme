import { NextRequest, NextResponse } from "next/server";
import { handleApiError, rateLimitedResponse } from "@/lib/apiResponse";
import {
  canOpenInterviewDesk,
  isSuperAdmin,
} from "@/lib/auth";
import {
  createApplication,
  getAllWings,
  queryApplications,
  reviewApplication,
} from "@/lib/db";
import { getAuthenticatedContext } from "@/lib/sessionContext";
import {
  sendApplicationReceivedEmail,
  sendOnboardingWelcomeEmail,
  type EmailSendResult,
} from "@/lib/email";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";
import type { PortalRole } from "@/lib/types";
import { applicationReviewSchema, applicationSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await getAuthenticatedContext();
    if (
      !ctx ||
      !canOpenInterviewDesk(ctx.member.rbacRole, ctx.permissions)
    ) {
      return NextResponse.json(
        {
          error:
            "Unauthorized: Applications desk is restricted to SUPER_ADMIN, CORE_LEAD, or approved leads.",
        },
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
      session.rbacRole !== "CORE_LEAD" &&
      !ctx.permissions.can_approve_members
    ) {
      wingsFilter = [session.wingId];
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
      whatsappNumber: d.whatsappNumber,
      department: d.department || d.semesterOrRole,
      semesterOrRole: d.semesterOrRole,
      experienceLevel: d.experienceLevel,
      skillDomains: d.skillDomains,
      chapterNote: d.chapterNote,
      declarationAccepted: d.declarationAccepted,
      university: d.university,
      roleType: d.roleType,
      preferredWing,
      githubUsername: d.githubUsername || "",
      linkedin: d.linkedin,
      avatarUrl: d.avatarUrl,
      skillsInput: d.skillsInput,
      statement: d.statement,
    });

    const wings = await getAllWings(true).catch(() => []);
    const readableWingName =
      wings.find((w) => w.id === app.preferredWing)?.name || app.preferredWing;

    let emailStatus: EmailSendResult = {
      sent: false,
      provider: "unconfigured",
      error: "Not attempted",
    };
    try {
      emailStatus = await sendApplicationReceivedEmail({
        email: app.email,
        name: app.name,
        applicationId: app.id,
        applicationCode: app.applicationCode,
        wingName: readableWingName,
        roleType: app.roleType,
      });
      if (!emailStatus.sent) {
        console.warn(
          "[AXON APPLICATION EMAIL NOT SENT]",
          app.email,
          emailStatus.error || emailStatus.provider
        );
      }
    } catch (emailErr) {
      console.error("[AXON APPLICATION EMAIL ERROR]", emailErr);
      emailStatus = {
        sent: false,
        provider: "resend",
        error:
          emailErr instanceof Error ? emailErr.message : "Email dispatch failed",
      };
    }

    return NextResponse.json({ application: app, emailStatus }, { status: 201 });
  } catch (err) {
    return handleApiError(err, "Failed to submit membership application.");
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const ctx = await getAuthenticatedContext();
    if (
      !ctx ||
      !canOpenInterviewDesk(ctx.member.rbacRole, ctx.permissions)
    ) {
      return NextResponse.json(
        {
          error:
            "Access Denied: Applications approval is restricted to SUPER_ADMIN, CORE_LEAD, or approved leads.",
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

    let emailStatus: EmailSendResult | undefined;
    if (
      updated.status === "Approved" &&
      updated.generatedMemberId &&
      updated.generatedUsername
    ) {
      const wings = await getAllWings(true).catch(() => []);
      const readableWingName =
        wings.find((w) => w.id === updated.preferredWing)?.name ||
        updated.preferredWing;
      try {
        emailStatus = await sendOnboardingWelcomeEmail({
          email: updated.email,
          name: updated.name,
          memberId: updated.generatedMemberId,
          wingName: readableWingName,
          username: updated.generatedUsername,
          initialPassword: updated.issuedInitialPassword,
        });
      } catch (emailErr) {
        console.error("[AXON WELCOME EMAIL ERROR]", emailErr);
        emailStatus = {
          sent: false,
          provider: "resend",
          error:
            emailErr instanceof Error ? emailErr.message : "Email dispatch failed",
        };
      }
    }

    return NextResponse.json({ application: updated, emailStatus });
  } catch (err) {
    return handleApiError(err, "Failed to review application.");
  }
}
