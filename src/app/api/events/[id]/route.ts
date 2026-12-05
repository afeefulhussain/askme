import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import { canManageEvents } from "@/lib/auth";
import { moderateEventRecord } from "@/lib/db";
import { sendEventPublishedNotice } from "@/lib/email";
import { enqueueEmailDispatchJob } from "@/lib/jobs";
import { getAuthenticatedContext } from "@/lib/sessionContext";
import { eventModerationSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getAuthenticatedContext();
    if (!ctx || !canManageEvents(ctx.member.rbacRole, ctx.permissions)) {
      return NextResponse.json(
        {
          error:
            "Access Denied: Event management permission is required to modify event status or registrations.",
        },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const raw = await req.json();
    const parsed = eventModerationSchema.safeParse({ ...raw, id });
    if (
      !parsed.success ||
      (parsed.data.status === undefined &&
        parsed.data.registrationOpen === undefined)
    ) {
      return NextResponse.json(
        {
          error:
            parsed.error?.issues[0]?.message ||
            "Valid status or registrationOpen value is required.",
        },
        { status: 400 }
      );
    }

    const updated = await moderateEventRecord(
      id,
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
      parsed.data.status &&
      (updated.status === "Registrations Open" ||
        updated.status === "Scheduled")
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
    return handleApiError(err, "Failed to update event.");
  }
}
