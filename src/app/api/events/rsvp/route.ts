import { NextRequest, NextResponse } from "next/server";
import { handleApiError, rateLimitedResponse } from "@/lib/apiResponse";
import { EVENTS } from "@/data/axonData";
import { canAccessAdmin, getServerSession } from "@/lib/auth";
import {
  createEventRsvpRecord,
  getEventBySlug,
  getEventRsvps,
} from "@/lib/db";
import { getEventRegistrationState } from "@/lib/eventsHelper";
import { sendEventRsvpConfirmationEmail } from "@/lib/email";
import { enqueueEmailDispatchJob } from "@/lib/jobs";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";
import { isSupabaseConfigured } from "@/lib/supabase";
import { eventRsvpSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession();
    const slug = req.nextUrl.searchParams.get("slug") || undefined;
    const scope = req.nextUrl.searchParams.get("scope");

    const all = await getEventRsvps(slug);

    // Public count + per-session check when queried for an event detail page
    if (slug && !scope) {
      const userRegistered = session
        ? all.some(
            (r) =>
              r.email.toLowerCase() === session.email.toLowerCase() ||
              (session.memberId && r.memberId === session.memberId)
          )
        : false;
      const isAdmin = Boolean(session && canAccessAdmin(session.rbacRole));
      return NextResponse.json({
        count: all.length,
        userRegistered,
        ...(isAdmin ? { rsvps: all } : {}),
      });
    }

    if (!session) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      );
    }

    if (scope === "mine" || !canAccessAdmin(session.rbacRole)) {
      const mine = all.filter(
        (r) =>
          r.email.toLowerCase() === session.email.toLowerCase() ||
          r.memberId === session.memberId
      );
      return NextResponse.json({ rsvps: mine, count: mine.length });
    }

    return NextResponse.json({ rsvps: all, count: all.length });
  } catch (err) {
    return handleApiError(err, "Failed to fetch event registrations.");
  }
}

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req.headers);
    const rate = await checkRateLimit(`events:rsvp:${ip}`, 15, 10 * 60 * 1000);
    if (!rate.allowed) {
      return rateLimitedResponse(rate);
    }

    const session = await getServerSession();
    const raw = await req.json();
    const parsed = eventRsvpSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Name, email, and event details are required.",
        },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const evt =
      (await getEventBySlug(d.eventSlug).catch(() => null)) ||
      (!isSupabaseConfigured()
        ? EVENTS.find((e) => e.slug === d.eventSlug) || null
        : null);

    if (!evt) {
      return NextResponse.json({ error: "Event not found." }, { status: 404 });
    }

    const regState = getEventRegistrationState(evt);
    if (regState.closed) {
      return NextResponse.json(
        {
          error: regState.reason || "Registrations are closed for this event.",
        },
        { status: 400 }
      );
    }

    const { rsvp, alreadyRegistered } = await createEventRsvpRecord({
      eventSlug: d.eventSlug,
      eventTitle: d.eventTitle,
      name: d.name,
      email: d.email,
      university: d.university || "UET Lahore / Partner Chapter",
      memberId: d.memberId || session?.memberId,
    });

    if (!alreadyRegistered) {
      const evt = await getEventBySlug(rsvp.eventSlug).catch(() => null);
      await enqueueEmailDispatchJob(
        `Event RSVP confirmation -> ${rsvp.email} (${rsvp.eventSlug})`,
        () =>
          sendEventRsvpConfirmationEmail({
            email: rsvp.email,
            name: rsvp.name,
            eventTitle: rsvp.eventTitle,
            eventSlug: rsvp.eventSlug,
            date: evt?.date || "See event schedule",
            time: evt?.time || "6:00 PM PKT",
            location: evt?.location || "IMAC, UET Lahore / Live Stream",
          })
      );
    }

    return NextResponse.json(
      {
        rsvp,
        alreadyRegistered,
        message: alreadyRegistered
          ? `Your seat is already confirmed for ${rsvp.eventTitle} (Ref: ${rsvp.id.toUpperCase()}).`
          : `Seat reserved! Confirmation queued to ${rsvp.email} (Ref: ${rsvp.id.toUpperCase()}).`,
      },
      { status: alreadyRegistered ? 200 : 201 }
    );
  } catch (err) {
    return handleApiError(err, "Failed to register event RSVP.");
  }
}
