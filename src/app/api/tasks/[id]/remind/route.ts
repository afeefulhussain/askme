import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import { canAccessDashboard, isSuperAdmin } from "@/lib/auth";
import {
  appendAuditLog,
  createNotificationRecord,
  getAllSessionMembers,
  getAllWings,
  getWingTasks,
} from "@/lib/db";
import { sendTaskReminderEmail, type EmailSendResult } from "@/lib/email";
import { canActorUpdateTask } from "@/lib/hierarchy";
import { getAuthenticatedContext } from "@/lib/sessionContext";

export const dynamic = "force-dynamic";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getAuthenticatedContext();
    if (
      !ctx ||
      !canAccessDashboard(ctx.member.rbacRole) ||
      (!ctx.permissions.can_assign_tasks && !isSuperAdmin(ctx.member.rbacRole))
    ) {
      return NextResponse.json(
        {
          error:
            "Forbidden: Task assignment or reminder permission is required.",
        },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const [allTasks, members, wings] = await Promise.all([
      getWingTasks(),
      getAllSessionMembers(),
      getAllWings(true),
    ]);

    const task = allTasks.find((t) => t.id === id);
    if (!task) {
      return NextResponse.json({ error: "Task not found." }, { status: 404 });
    }

    if (
      !canActorUpdateTask(ctx.member, ctx.permissions, task, members, wings)
    ) {
      return NextResponse.json(
        { error: "Forbidden: You cannot send a reminder for this task." },
        { status: 403 }
      );
    }

    if (task.assignedTo) {
      await createNotificationRecord({
        username: task.assignedTo,
        title: "Pending / Overdue Task Reminder",
        message: `${ctx.member.name} sent a reminder for "${task.title}" (Status: ${task.status}, Due ${task.dueDate}).`,
        link: "/dashboard?tab=tasks",
        type: "task_overdue",
        relatedTaskId: task.id,
      });
    }

    const assignee = task.assignedTo
      ? members.find(
          (m) => m.username.toLowerCase() === task.assignedTo!.toLowerCase()
        )
      : undefined;
    const wingName =
      wings.find((w) => w.id === task.wingId)?.name || task.wingId;

    let emailStatus: EmailSendResult = {
      sent: false,
      provider: "unconfigured",
      error: "Assignee email unavailable",
    };

    if (assignee?.email) {
      try {
        emailStatus = await sendTaskReminderEmail({
          email: assignee.email,
          assigneeName: assignee.name,
          assignerName: ctx.member.name,
          taskTitle: task.title,
          description: task.description,
          priority: task.priority,
          status: task.status,
          dueDate: task.dueDate,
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

    await appendAuditLog(
      ctx.member.name,
      ctx.member.rbacRole,
      "TASK_REMINDER_SENT",
      `${task.title} -> @${task.assignedTo || task.ownerName}`
    );

    return NextResponse.json({
      ok: true,
      reminded: true,
      task,
      emailStatus,
    });
  } catch (err) {
    return handleApiError(err, "Failed to dispatch task reminder.");
  }
}
