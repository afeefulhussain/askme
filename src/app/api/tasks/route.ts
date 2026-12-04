import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import {
  canAccessDashboard,
  isSuperAdmin,
  normalizeTaskStatus,
} from "@/lib/auth";
import {
  appendAuditLog,
  createNotificationRecord,
  createWingTaskRecord,
  getAllSessionMembers,
  getAllWings,
  getWingTasks,
  syncOverdueTaskReminders,
  updateWingTaskStatus,
} from "@/lib/db";
import {
  canActorUpdateTask,
  filterTasksForActor,
  getAssignableTargetsForActor,
} from "@/lib/hierarchy";
import { getAuthenticatedContext } from "@/lib/sessionContext";
import { taskCreateSchema, taskUpdateSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const ctx = await getAuthenticatedContext();
    if (!ctx || !canAccessDashboard(ctx.member.rbacRole)) {
      return NextResponse.json(
        { error: "Unauthorized: Approved member access required." },
        { status: 403 }
      );
    }

    const [allTasks, members, wings] = await Promise.all([
      getWingTasks(),
      getAllSessionMembers(),
      getAllWings(false),
    ]);

    const visibleTasks = filterTasksForActor(
      ctx.member,
      allTasks,
      members,
      wings
    );

    await syncOverdueTaskReminders(ctx.member.username, visibleTasks).catch(
      () => null
    );

    return NextResponse.json({ tasks: visibleTasks });
  } catch (err) {
    return handleApiError(err, "Failed to load tasks.");
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await getAuthenticatedContext();
    if (
      !ctx ||
      !canAccessDashboard(ctx.member.rbacRole) ||
      !ctx.permissions.can_assign_tasks
    ) {
      return NextResponse.json(
        {
          error:
            "Forbidden: You do not have task assignment permission enabled.",
        },
        { status: 403 }
      );
    }

    const raw = await req.json();
    const parsed = taskCreateSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Task title, assignee, and due date are required.",
        },
        { status: 400 }
      );
    }

    const [members, wings] = await Promise.all([
      getAllSessionMembers(),
      getAllWings(false),
    ]);

    const assignable = getAssignableTargetsForActor(ctx.member, members, wings);
    const requestedHandle = (
      parsed.data.assignedTo ||
      parsed.data.ownerName ||
      ""
    )
      .trim()
      .toLowerCase();

    let assignee = assignable.find(
      (m) =>
        m.username.toLowerCase() === requestedHandle ||
        m.name.toLowerCase() === requestedHandle
    );

    if (
      !assignee &&
      isSuperAdmin(ctx.member.rbacRole) &&
      requestedHandle === ctx.member.username.toLowerCase()
    ) {
      assignee = ctx.member;
    }

    if (!assignee) {
      return NextResponse.json(
        {
          error:
            "Forbidden: You may only assign tasks directly to your allotted team or directors.",
        },
        { status: 403 }
      );
    }

    const targetWingId = parsed.data.wingId || assignee.wingId || ctx.member.wingId;
    const task = await createWingTaskRecord({
      wingId: targetWingId,
      title: parsed.data.title,
      description: parsed.data.description,
      ownerName: assignee.name,
      ownerRole: assignee.designation || assignee.rbacRole,
      assignedBy: ctx.member.username,
      assignedByName: ctx.member.name,
      assignedTo: assignee.username,
      assignedToName: assignee.name,
      dueDate:
        parsed.data.dueDate ||
        new Date(Date.now() + 7 * 86400000).toISOString().split("T")[0],
    });

    await createNotificationRecord({
      username: assignee.username,
      title: "New Task Assigned",
      message: `${ctx.member.name} assigned you "${task.title}" (Due ${task.dueDate}).`,
      link: "/dashboard?tab=tasks",
      type: "task_assigned",
      relatedTaskId: task.id,
    });

    await appendAuditLog(
      ctx.member.name,
      ctx.member.rbacRole,
      "TASK_ASSIGNED",
      `${task.title} -> @${assignee.username}`
    );

    return NextResponse.json({ task }, { status: 201 });
  } catch (err) {
    return handleApiError(err, "Failed to assign task.");
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const ctx = await getAuthenticatedContext();
    if (!ctx || !canAccessDashboard(ctx.member.rbacRole)) {
      return NextResponse.json(
        { error: "Unauthorized: Approved member access required." },
        { status: 403 }
      );
    }

    const raw = await req.json();
    const parsed = taskUpdateSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Task ID and valid update fields are required.",
        },
        { status: 400 }
      );
    }

    const [allTasks, members, wings] = await Promise.all([
      getWingTasks(),
      getAllSessionMembers(),
      getAllWings(false),
    ]);

    const existing = allTasks.find((t) => t.id === parsed.data.id);
    if (!existing) {
      return NextResponse.json({ error: "Task not found." }, { status: 404 });
    }

    if (
      !canActorUpdateTask(
        ctx.member,
        ctx.permissions,
        existing,
        members,
        wings
      )
    ) {
      return NextResponse.json(
        { error: "Forbidden: You cannot modify this task." },
        { status: 403 }
      );
    }

    // Explicit reminder push back to assignee
    if (parsed.data.sendReminder) {
      if (!ctx.permissions.can_assign_tasks && !isSuperAdmin(ctx.member.rbacRole)) {
        return NextResponse.json(
          { error: "Forbidden: Task assignment/reminder permission required." },
          { status: 403 }
        );
      }
      if (existing.assignedTo) {
        await createNotificationRecord({
          username: existing.assignedTo,
          title: "Pending / Overdue Task Reminder",
          message: `${ctx.member.name} sent a reminder for "${existing.title}" (Status: ${existing.status}, Due ${existing.dueDate}).`,
          link: "/dashboard?tab=tasks",
          type: "task_overdue",
          relatedTaskId: existing.id,
        });
      }
      return NextResponse.json({ task: existing, reminded: true });
    }

    const nextStatus = parsed.data.status
      ? normalizeTaskStatus(parsed.data.status)
      : undefined;

    const updated = await updateWingTaskStatus(
      existing.id,
      nextStatus,
      parsed.data.description
    );
    if (!updated) {
      return NextResponse.json({ error: "Task not found." }, { status: 404 });
    }

    const actorLower = ctx.member.username.toLowerCase();
    const assignerLower = (updated.assignedBy || "").toLowerCase();
    if (assignerLower && assignerLower !== actorLower) {
      if (updated.status === "Completed") {
        await createNotificationRecord({
          username: assignerLower,
          title: "Task Completed",
          message: `${ctx.member.name} completed "${updated.title}".`,
          link: "/dashboard?tab=tasks",
          type: "task_completed",
          relatedTaskId: updated.id,
        });
      } else if (updated.status === "Pending") {
        await createNotificationRecord({
          username: assignerLower,
          title: "Task Marked Pending",
          message: `${ctx.member.name} moved "${updated.title}" to Pending review.`,
          link: "/dashboard?tab=tasks",
          type: "task_pending",
          relatedTaskId: updated.id,
        });
      }
    }

    await appendAuditLog(
      ctx.member.name,
      ctx.member.rbacRole,
      "TASK_UPDATED",
      `${updated.title} -> ${updated.status}`
    );

    return NextResponse.json({ task: updated });
  } catch (err) {
    return handleApiError(err, "Failed to update task.");
  }
}
