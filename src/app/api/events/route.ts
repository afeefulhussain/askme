import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import {
  canManageEvents,
  isSuperAdmin,
} from "@/lib/auth";
import {
  appendAuditLog,
  createEventProposal,
  deleteEventRecord,
  moderateEventRecord,
  paginateItems,
  queryEvents,
} from "@/lib/db";
import { sendEventPublishedNotice } from "@/lib/email";
import { enqueueEmailDispatchJob } from "@/lib/jobs";
import { getAuthenticatedContext } from "@/lib/sessionContext";
import { eventCreateSchema, eventModerationSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await getAuthenticatedContext();
    const session = ctx?.session || null;
    const params = req.nextUrl.searchParams;
    const scope = params.get("scope");
    const q = params.get("q") || "";
    const category = params.get("category") || "all";
    const wing = params.get("wing") || "all";
    const page = Number(params.get("page") || "1") || 1;
    const limit = Number(params.get("limit") || "12") || 12;

    if (scope === "all") {
      if (!ctx || !canManageEvents(ctx.member.rbacRole, ctx.permissions)) {
        return NextResponse.json(
          {
            error:
              "Forbidden: Event management permission is required to view all event proposals.",
          },
          { status: 403 }
        );
      }
      const allPaged = await queryEvents({
        q,
        includeUnapproved: true,
        page: 1,
        limit: 50,
      });

      const scoped =
        isSuperAdmin(ctx.member.rbacRole) || ctx.member.rbacRole === "ADVISOR"
          ? allPaged.items
          : ctx.member.rbacRole === "CORE_LEAD"
          ? allPaged.items.filter(
              (e) =>
                ctx.member.supervisedWings.includes(e.wingId) ||
                e.submittedBy === ctx.member.name
            )
          : allPaged.items.filter((e) => e.wingId === ctx.member.wingId);

      const paged = paginateItems(scoped, page, limit);
      return NextResponse.json({
        events: paged.items,
        total: paged.total,
        page: paged.page,
        totalPages: paged.totalPages,
      });
    }

    void session;

    const paged = await queryEvents({
      q,
      category,
      wing,
      includeUnapproved: false,
      page,
      limit,
    });

    return NextResponse.json({
      events: paged.items,
      total: paged.total,
      page: paged.page,
      totalPages: paged.totalPages,
    });
  } catch (err) {
    return handleApiError(err, "Failed to query events.");
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await getAuthenticatedContext();
    if (
      !ctx ||
      !canManageEvents(ctx.member.rbacRole, ctx.permissions)
    ) {
      return NextResponse.json(
        {
          error:
            "Access Denied: Event management permission is disabled for this account.",
        },
        { status: 403 }
      );
    }

    const raw = await req.json();
    const parsed = eventCreateSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid event proposal." },
        { status: 400 }
      );
    }

    const d = parsed.data;
    if (
      ctx.member.rbacRole === "CORE_LEAD" &&
      ctx.member.supervisedWings.length > 0 &&
      !ctx.member.supervisedWings.includes("all") &&
      !ctx.member.supervisedWings.includes(d.wingId)
    ) {
      return NextResponse.json(
        {
          error:
            "Core Team Leads may only submit event proposals for their supervised wings.",
        },
        { status: 403 }
      );
    }

    const event = await createEventProposal(
      ctx.member.name,
      {
        title: d.title,
        category: d.category,
        date: d.date,
        time: d.time,
        location: d.location,
        isVirtual: d.isVirtual,
        wingId: d.wingId,
        capacity: d.capacity,
        speakerName: d.speakerName,
        speakerTitle: d.speakerTitle,
        speakerOrg: d.speakerOrg,
        description: d.description,
        curriculum: d.curriculum,
        posterImage: d.posterImage,
        galleryUrls: d.galleryUrls,
        externalRegistrationUrl: d.externalRegistrationUrl,
        registrationOpen: d.registrationOpen ?? true,
        schedule: d.schedule,
      },
      false
    );

    await appendAuditLog(
      ctx.member.name,
      ctx.member.rbacRole,
      "EVENT_PROPOSAL_SUBMITTED",
      `${event.title} (${event.status})`
    );

    return NextResponse.json({ event }, { status: 201 });
  } catch (err) {
    return handleApiError(err, "Failed to submit event proposal.");
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const ctx = await getAuthenticatedContext();
    if (!ctx || !canManageEvents(ctx.member.rbacRole, ctx.permissions)) {
      return NextResponse.json(
        {
          error:
            "Access Denied: Event management permission is required to moderate or toggle registrations.",
        },
        { status: 403 }
      );
    }

    const raw = await req.json();
    const parsed = eventModerationSchema.safeParse(raw);
    if (
      !parsed.success ||
      !parsed.data.id ||
      (parsed.data.status === undefined &&
        parsed.data.registrationOpen === undefined)
    ) {
      return NextResponse.json(
        {
          error:
            parsed.error?.issues[0]?.message ||
            "Event id and status or registrationOpen flag are required.",
        },
        { status: 400 }
      );
    }

    const updated = await moderateEventRecord(
      parsed.data.id,
      {
        status: parsed.data.status,
        registrationOpen: parsed.data.registrationOpen,
      },
      ctx.member.name,
      ctx.member.rbacRole
    );
    if (!updated) {
      return NextResponse.json({ error: "Event not found." }, { status: 404 });
    }

    if (
      updated.status === "Registrations Open" ||
      updated.status === "Scheduled"
    ) {
      await enqueueEmailDispatchJob(
        `Event announcement -> ${updated.title}`,
        () =>
          sendEventPublishedNotice({
            eventTitle: updated.title,
            slug: updated.slug,
            date: updated.date,
            location: updated.location,
          })
      );
    }

    return NextResponse.json({ event: updated });
  } catch (err) {
    return handleApiError(err, "Failed to moderate event proposal.");
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const ctx = await getAuthenticatedContext();
    if (!ctx || !isSuperAdmin(ctx.member.rbacRole)) {
      return NextResponse.json(
        {
          error:
            "Forbidden: Hard deleting events is blocked for non-super-admins. Use Cancelled or Archived status instead.",
        },
        { status: 403 }
      );
    }

    let id = req.nextUrl.searchParams.get("id") || "";
    if (!id) {
      const body = (await req.json().catch(() => ({}))) as { id?: string };
      id = (body.id || "").trim();
    }
    if (!id) {
      return NextResponse.json(
        { error: "Event id is required." },
        { status: 400 }
      );
    }

    const deleted = await deleteEventRecord(
      id,
      ctx.member.name,
      ctx.member.rbacRole
    );
    if (!deleted) {
      return NextResponse.json({ error: "Event not found." }, { status: 404 });
    }
    return NextResponse.json({ deleted: true, id });
  } catch (err) {
    return handleApiError(err, "Failed to delete event.");
  }
}
