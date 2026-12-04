import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import { canAccessDashboard } from "@/lib/auth";
import {
  getAllSessionMembers,
  getAllWings,
  getUserNotifications,
  getWingTasks,
  markNotificationsRead,
  syncOverdueTaskReminders,
} from "@/lib/db";
import { filterTasksForActor } from "@/lib/hierarchy";
import { getAuthenticatedContext } from "@/lib/sessionContext";
import { notificationPatchSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const ctx = await getAuthenticatedContext();
    if (!ctx || !canAccessDashboard(ctx.member.rbacRole)) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      );
    }

    const [allTasks, members, wings] = await Promise.all([
      getWingTasks(),
      getAllSessionMembers(),
      getAllWings(false),
    ]);
    const scopedTasks = filterTasksForActor(
      ctx.member,
      allTasks,
      members,
      wings
    );
    await syncOverdueTaskReminders(ctx.member.username, scopedTasks).catch(
      () => null
    );

    const notifications = await getUserNotifications(ctx.member.username, 40);
    const unreadCount = notifications.filter((n) => !n.isRead).length;

    return NextResponse.json({ notifications, unreadCount });
  } catch (err) {
    return handleApiError(err, "Failed to load notifications.");
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const ctx = await getAuthenticatedContext();
    if (!ctx || !canAccessDashboard(ctx.member.rbacRole)) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      );
    }

    const raw = await req.json();
    const parsed = notificationPatchSchema.safeParse(raw);
    if (!parsed.success || (!parsed.data.id && !parsed.data.markAllRead)) {
      return NextResponse.json(
        { error: "Notification id or markAllRead is required." },
        { status: 400 }
      );
    }

    await markNotificationsRead(ctx.member.username, parsed.data);
    const notifications = await getUserNotifications(ctx.member.username, 40);
    const unreadCount = notifications.filter((n) => !n.isRead).length;

    return NextResponse.json({ notifications, unreadCount });
  } catch (err) {
    return handleApiError(err, "Failed to update notifications.");
  }
}
