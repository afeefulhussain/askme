import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import { canOpenInterviewDesk, isSuperAdmin } from "@/lib/auth";
import {
  cleanupRejectedApplications,
  getAllWings,
  getApplicationsByIds,
  markInterviewInvitesSent,
  queryApplications,
  reviewApplication,
  updateApplicationInterviewSchedule,
} from "@/lib/db";
import {
  sendInterviewInviteEmail,
  sendOnboardingWelcomeEmail,
  type EmailSendResult,
} from "@/lib/email";
import { enqueueEmailDispatchJob } from "@/lib/jobs";
import { getAuthenticatedContext } from "@/lib/sessionContext";
import type { PortalRole } from "@/lib/types";
import {
  applicationReviewSchema,
  interviewInviteSchema,
  interviewScheduleUpdateSchema,
} from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await getAuthenticatedContext();
    if (!ctx || !canOpenInterviewDesk(ctx.member.rbacRole, ctx.permissions)) {
      return NextResponse.json(
        {
          error:
            "Forbidden: Interview Desk access requires SUPER_ADMIN, CORE_LEAD, or approval permission.",
        },
        { status: 403 }
      );
    }

    const params = req.nextUrl.searchParams;
    const q = (params.get("q") || "").trim();
    const status = (params.get("status") || "all").trim();
    const wing = (params.get("wing") || "all").trim();
    const page = Number(params.get("page") || "1") || 1;
    const limit = Math.min(50, Number(params.get("limit") || "50") || 50);

    const paged = await queryApplications({
      q,
      status,
      wingsFilter: wing && wing !== "all" ? [wing] : undefined,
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
    return handleApiError(err, "Failed to query interview desk applicants.");
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const ctx = await getAuthenticatedContext();
    if (!ctx || !canOpenInterviewDesk(ctx.member.rbacRole, ctx.permissions)) {
      return NextResponse.json(
        {
          error:
            "Forbidden: Interview Desk access requires SUPER_ADMIN, CORE_LEAD, or approval permission.",
        },
        { status: 403 }
      );
    }

    const raw = (await req.json()) as Record<string, unknown>;

    // Supports saving schedule metadata alone OR combined schedule + Approve/Reject decision
    let latestApp = null;
    if (
      raw.interviewDate !== undefined ||
      raw.interviewStartTime !== undefined ||
      raw.interviewEndTime !== undefined ||
      raw.interviewVenue !== undefined ||
      raw.interviewerName !== undefined ||
      raw.interviewNotes !== undefined ||
      raw.preferredWing !== undefined
    ) {
      const parsedSchedule = interviewScheduleUpdateSchema.safeParse(raw);
      if (!parsedSchedule.success) {
        return NextResponse.json(
          {
            error:
              parsedSchedule.error.issues[0]?.message ||
              "Invalid interview schedule payload.",
          },
          { status: 400 }
        );
      }

      latestApp = await updateApplicationInterviewSchedule(
        parsedSchedule.data,
        ctx.member.name,
        ctx.member.rbacRole
      );
      if (!latestApp) {
        return NextResponse.json(
          { error: "Applicant record not found." },
          { status: 404 }
        );
      }
    }

    let welcomeEmailStatus: EmailSendResult | undefined;
    if (raw.decision !== undefined) {
      const parsedReview = applicationReviewSchema.safeParse(raw);
      if (!parsedReview.success) {
        return NextResponse.json(
          {
            error:
              parsedReview.error.issues[0]?.message ||
              "Valid decision payload is required.",
          },
          { status: 400 }
        );
      }

      const requestedRole: PortalRole =
        parsedReview.data.assignedRole || "APPROVED_MEMBER";
      const safeRole: PortalRole =
        requestedRole === "SUPER_ADMIN" && !isSuperAdmin(ctx.member.rbacRole)
          ? "APPROVED_MEMBER"
          : requestedRole;

      const reviewed = await reviewApplication({
        id: parsedReview.data.id,
        decision: parsedReview.data.decision,
        assignedWing: parsedReview.data.assignedWing,
        assignedRole: safeRole,
        actorName: ctx.member.name,
        actorRole: ctx.member.rbacRole,
      });

      if (!reviewed) {
        return NextResponse.json(
          { error: "Applicant record not found." },
          { status: 404 }
        );
      }

      if (
        reviewed.status === "Approved" &&
        reviewed.generatedMemberId &&
        reviewed.generatedUsername
      ) {
        const wings = await getAllWings(true).catch(() => []);
        const readableWingName =
          wings.find((w) => w.id === reviewed.preferredWing)?.name ||
          reviewed.preferredWing;
        try {
          welcomeEmailStatus = await sendOnboardingWelcomeEmail({
            email: reviewed.email,
            name: reviewed.name,
            memberId: reviewed.generatedMemberId,
            wingName: readableWingName,
            username: reviewed.generatedUsername,
            initialPassword: reviewed.issuedInitialPassword,
          });
        } catch (emailErr) {
          console.error("[AXON INTERVIEW WELCOME EMAIL ERROR]", emailErr);
          welcomeEmailStatus = {
            sent: false,
            provider: "resend",
            error:
              emailErr instanceof Error
                ? emailErr.message
                : "Welcome email dispatch failed",
          };
        }
      }

      latestApp = reviewed;
    }

    if (!latestApp) {
      return NextResponse.json(
        { error: "No interview schedule or decision fields provided." },
        { status: 400 }
      );
    }

    return NextResponse.json({
      application: latestApp,
      ...(welcomeEmailStatus ? { welcomeEmailStatus } : {}),
    });
  } catch (err) {
    return handleApiError(err, "Failed to update interview desk record.");
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await getAuthenticatedContext();
    if (!ctx || !canOpenInterviewDesk(ctx.member.rbacRole, ctx.permissions)) {
      return NextResponse.json(
        {
          error:
            "Forbidden: Interview Desk access requires SUPER_ADMIN, CORE_LEAD, or approval permission.",
        },
        { status: 403 }
      );
    }

    const raw = await req.json();
    const parsed = interviewInviteSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Select at least one applicant to invite.",
        },
        { status: 400 }
      );
    }

    const [applicants, wings] = await Promise.all([
      getApplicationsByIds(parsed.data.ids),
      getAllWings(true),
    ]);
    const wingMap = new Map(wings.map((w) => [w.id, w.name]));

    const sentIds: string[] = [];
    const results: Array<{
      id: string;
      email: string;
      status: "sent" | "skipped" | "failed";
      detail?: string;
    }> = [];

    for (const app of applicants) {
      if (
        !app.interviewDate ||
        !app.interviewStartTime ||
        !app.interviewEndTime ||
        !app.interviewVenue
      ) {
        results.push({
          id: app.id,
          email: app.email,
          status: "skipped",
          detail: "Schedule date, start/end time, and venue/link before sending invite.",
        });
        continue;
      }

      const code =
        app.applicationCode || `AXN-INT-${app.id.slice(-4).toUpperCase()}`;
      const wingName = wingMap.get(app.preferredWing) || app.preferredWing;
      const sendRes = await sendInterviewInviteEmail({
        email: app.email,
        name: app.name,
        applicationCode: code,
        wingName,
        date: app.interviewDate,
        startTime: app.interviewStartTime,
        endTime: app.interviewEndTime,
        venue: app.interviewVenue,
        interviewer: app.interviewerName,
        notes: app.interviewNotes,
      });

      if (sendRes.sent) {
        sentIds.push(app.id);
        results.push({
          id: app.id,
          email: app.email,
          status: "sent",
          detail: sendRes.provider,
        });
      } else {
        results.push({
          id: app.id,
          email: app.email,
          status: "failed",
          detail:
            sendRes.error ||
            (sendRes.provider === "unconfigured"
              ? "RESEND_API_KEY is not configured"
              : "Email dispatch failed"),
        });
      }
    }

    if (sentIds.length > 0) {
      await markInterviewInvitesSent(
        sentIds,
        ctx.member.name,
        ctx.member.rbacRole
      );
    }

    return NextResponse.json({
      sentCount: sentIds.length,
      failedCount: results.filter((r) => r.status !== "sent").length,
      results,
    });
  } catch (err) {
    return handleApiError(err, "Failed to dispatch interview invites.");
  }
}

export async function DELETE() {
  try {
    const ctx = await getAuthenticatedContext();
    if (!ctx || !canOpenInterviewDesk(ctx.member.rbacRole, ctx.permissions)) {
      return NextResponse.json(
        {
          error:
            "Forbidden: Interview Desk access requires SUPER_ADMIN, CORE_LEAD, or approval permission.",
        },
        { status: 403 }
      );
    }

    const deletedCount = await cleanupRejectedApplications(
      ctx.member.name,
      ctx.member.rbacRole
    );

    return NextResponse.json({
      ok: true,
      deletedCount,
      message:
        deletedCount > 0
          ? `Removed ${deletedCount} historical rejected application(s).`
          : "No rejected applications found to clean up.",
    });
  } catch (err) {
    return handleApiError(err, "Failed to clean up rejected applications.");
  }
}
