import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import { canAccessAdmin, getServerSession, isSuperAdmin } from "@/lib/auth";
import {
  appendAuditLog,
  createWingTaskRecord,
  getWingTasks,
  updateWingTaskStatus,
} from "@/lib/db";
import { taskCreateSchema, taskUpdateSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const session = await getServerSession();
    if (!session || !canAccessAdmin(session.rbacRole)) {
      return NextResponse.json(
        { error: "Unauthorized: Leadership access required." },
        { status: 403 }
      );
    }

    const allTasks = await getWingTasks();

    if (isSuperAdmin(session.rbacRole) || session.rbacRole === "ADVISOR") {
      return NextResponse.json({ tasks: allTasks });
    }

    if (session.rbacRole === "CORE_LEAD") {
      return NextResponse.json({
        tasks: allTasks.filter((t) =>
          session.supervisedWings.includes(t.wingId)
        ),
      });
    }

    return NextResponse.json({
      tasks: allTasks.filter((t) => t.wingId === session.wingId),
    });
  } catch (err) {
    return handleApiError(err, "Failed to load wing tasks.");
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession();
    if (!session || !canAccessAdmin(session.rbacRole)) {
      return NextResponse.json(
        { error: "Unauthorized: Leadership access required." },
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
            "Task title and wing ID are required.",
        },
        { status: 400 }
      );
    }

    const targetWing = parsed.data.wingId;
    const isAllowed =
      isSuperAdmin(session.rbacRole) ||
      session.rbacRole === "ADVISOR" ||
      (session.rbacRole === "CORE_LEAD" &&
        session.supervisedWings.includes(targetWing)) ||
      session.wingId === targetWing;

    if (!isAllowed) {
      return NextResponse.json(
        { error: "Forbidden: You cannot assign tasks outside your wing scope." },
        { status: 403 }
      );
    }

    const task = await createWingTaskRecord({
      wingId: targetWing,
      title: parsed.data.title,
      ownerName: parsed.data.ownerName || session.name,
      ownerRole: session.rbacRole,
      dueDate:
        parsed.data.dueDate ||
        new Date(Date.now() + 7 * 86400000).toISOString().split("T")[0],
    });

    await appendAuditLog(
      session.name,
      session.rbacRole,
      "WING_TASK_CREATED",
      `${task.wingId.toUpperCase()}: ${task.title}`
    );

    return NextResponse.json({ task }, { status: 201 });
  } catch (err) {
    return handleApiError(err, "Failed to create task.");
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const session = await getServerSession();
    if (!session || !canAccessAdmin(session.rbacRole)) {
      return NextResponse.json(
        { error: "Unauthorized: Leadership access required." },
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
            "Task ID and status are required.",
        },
        { status: 400 }
      );
    }

    const allTasks = await getWingTasks();
    const existing = allTasks.find((t) => t.id === parsed.data.id);
    if (!existing) {
      return NextResponse.json({ error: "Task not found." }, { status: 404 });
    }

    const isAllowed =
      isSuperAdmin(session.rbacRole) ||
      session.rbacRole === "ADVISOR" ||
      (session.rbacRole === "CORE_LEAD" &&
        session.supervisedWings.includes(existing.wingId)) ||
      session.wingId === existing.wingId;

    if (!isAllowed) {
      return NextResponse.json(
        { error: "Forbidden: Task belongs to another wing." },
        { status: 403 }
      );
    }

    const updated = await updateWingTaskStatus(existing.id, parsed.data.status);
    if (!updated) {
      return NextResponse.json({ error: "Task not found." }, { status: 404 });
    }

    await appendAuditLog(
      session.name,
      session.rbacRole,
      "WING_TASK_UPDATED",
      `${updated.title} -> ${updated.status}`
    );

    return NextResponse.json({ task: updated });
  } catch (err) {
    return handleApiError(err, "Failed to update task.");
  }
}
