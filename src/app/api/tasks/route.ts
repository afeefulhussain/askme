import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import {
  canAccessDashboard,
  canOpenInterviewDesk,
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
  sendTaskAssignedEmail,
  sendTaskReminderEmail,
  type EmailSendResult,
} from "@/lib/email";
import {
  canActorUpdateTask,
  filterTasksForActor,
  getAssignableTargetsForActor,
  isActiveMember,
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
      parsed.data.isOnboardingTask === true &&
      canOpenInterviewDesk(ctx.member.rbacRole, ctx.permissions)
    ) {
      assignee = members.find(
        (m) =>
          isActiveMember(m) &&
          m.rbacRole !== "DIRECTOR" &&
          m.rbacRole !== "CO_DIRECTOR" &&
          (m.username.toLowerCase() === requestedHandle ||
            m.name.toLowerCase() === requestedHandle)
      );
    }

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
    const readableWingName =
      wings.find((w) => w.id === targetWingId)?.name || targetWingId;
    const task = await createWingTaskRecord({
      wingId: targetWingId,
      title: parsed.data.title,
      description: parsed.data.description,
      priority: parsed.data.priority,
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

    let emailStatus: EmailSendResult = {
      sent: false,
      provider: "unconfigured",
      error: "Assignee email unavailable",
    };
    if (assignee.email) {
      try {
        emailStatus = await sendTaskAssignedEmail({
          email: assignee.email,
          assigneeName: assignee.name,
          assignerName: ctx.member.name,
          taskTitle: task.title,
          description: task.description,
          priority: task.priority,
          dueDate: task.dueDate,
          wingName: readableWingName,
        });
      } catch (emailErr) {
        console.error("[AXON TASK EMAIL ERROR]", emailErr);
        emailStatus = {
          sent: false,
          provider: "resend",
          error:
            emailErr instanceof Error ? emailErr.message : "Email dispatch failed",
        };
      }
    }

    await appendAuditLog(
      ctx.member.name,
      ctx.member.rbacRole,
      "TASK_ASSIGNED",
      `${task.title} -> @${assignee.username}`
    );

    return NextResponse.json({ task, emailStatus }, { status: 201 });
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

    // Explicit reminder push back to assignee (in-app + email)
    if (parsed.data.sendReminder) {
      if (!ctx.permissions.can_assign_tasks && !isSuperAdmin(ctx.member.rbacRole)) {
        return NextResponse.json(
          { error: "Forbidden: Task assignment/reminder permission required." },
          { status: 403 }
        );
      }
      let emailStatus: EmailSendResult = {
        sent: false,
        provider: "unconfigured",
        error: "Assignee email unavailable",
      };
      if (existing.assignedTo) {
        await createNotificationRecord({
          username: existing.assignedTo,
          title: "Pending / Overdue Task Reminder",
          message: `${ctx.member.name} sent a reminder for "${existing.title}" (Status: ${existing.status}, Due ${existing.dueDate}).`,
          link: "/dashboard?tab=tasks",
          type: "task_overdue",
          relatedTaskId: existing.id,
        });
        const assignee = members.find(
          (m) => m.username.toLowerCase() === existing.assignedTo?.toLowerCase()
        );
        const wingName =
          wings.find((w) => w.id === existing.wingId)?.name || existing.wingId;
        if (assignee?.email) {
          try {
            emailStatus = await sendTaskReminderEmail({
              email: assignee.email,
              assigneeName: assignee.name,
              assignerName: ctx.member.name,
              taskTitle: existing.title,
              description: existing.description,
              priority: existing.priority,
              status: existing.status,
              dueDate: existing.dueDate,
              wingName,
            });
          } catch (emailErr) {
            console.error("[AXON TASK REMINDER EMAIL ERROR]", emailErr);
            emailStatus = {
              sent: false,
              provider: "resend",
              error:
                emailErr instanceof Error
                  ? emailErr.message
                  : "Email dispatch failed",
            };
          }
        }
      }
      return NextResponse.json({ task: existing, reminded: true, emailStatus });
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
