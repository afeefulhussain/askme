"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  Bell,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Clock3,
  Plus,
  Send,
} from "lucide-react";
import type {
  SafeSessionMember,
  TaskPriority,
  TaskStatus,
  Wing,
  WingTask,
} from "@/lib/types";

interface TaskBoardWorkspaceProps {
  currentUser: SafeSessionMember;
  initialTasks: WingTask[];
  assignableTargets: SafeSessionMember[];
  wings: Wing[];
  canAssignTasks: boolean;
  preselectedAssignee?: string | null;
  onTasksChange?: (next: WingTask[]) => void;
  onNotifyTriggered?: () => void;
}

const COLUMNS: Array<{
  status: TaskStatus;
  label: string;
  accent: string;
  badgeBg: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    status: "Assigned",
    label: "Assigned",
    accent: "border-cyan-axon/40",
    badgeBg: "bg-cyan-axon/15 text-cyan-axon",
    icon: ClipboardList,
  },
  {
    status: "In Progress",
    label: "In Progress",
    accent: "border-blue-500/40",
    badgeBg: "bg-blue-500/15 text-blue-600 dark:text-blue-400",
    icon: Clock3,
  },
  {
    status: "Pending",
    label: "Pending",
    accent: "border-amber-500/40",
    badgeBg: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
    icon: AlertTriangle,
  },
  {
    status: "Completed",
    label: "Completed",
    accent: "border-circuit-green/40",
    badgeBg: "bg-circuit-green/15 text-circuit-green",
    icon: CheckCircle2,
  },
];

export default function TaskBoardWorkspace({
  currentUser,
  initialTasks,
  assignableTargets,
  wings,
  canAssignTasks,
  preselectedAssignee,
  onTasksChange,
  onNotifyTriggered,
}: TaskBoardWorkspaceProps) {
  const [tasks, setTasks] = useState<WingTask[]>(initialTasks);
  const [searchQuery, setSearchQuery] = useState("");
  const [wingFilter, setWingFilter] = useState("all");
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusSuccess, setStatusSuccess] = useState<string | null>(null);

  const activeWings = useMemo(
    () => wings.filter((w) => w.status !== "Archived"),
    [wings]
  );

  // Assign Task Form state
  const [showCreateForm, setShowCreateForm] = useState(
    Boolean(preselectedAssignee)
  );
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<TaskPriority>("Medium");
  const initialTargetUser = preselectedAssignee || assignableTargets[0]?.username || "";
  const [assignedTo, setAssignedTo] = useState(initialTargetUser);
  const [selectedWingId, setSelectedWingId] = useState(
    assignableTargets.find((m) => m.username === initialTargetUser)?.wingId ||
      currentUser.wingId ||
      wings[0]?.id ||
      "technical"
  );
  const [dueDate, setDueDate] = useState(
    new Date(Date.now() + 5 * 86400000).toISOString().split("T")[0]
  );
  const [creating, setCreating] = useState(false);

  const today = new Date().toISOString().split("T")[0];
  const wingNameMap = useMemo(
    () => new Map(wings.map((w) => [w.id, w.name])),
    [wings]
  );

  React.useEffect(() => {
    if (preselectedAssignee) {
      setAssignedTo(preselectedAssignee);
      const match = assignableTargets.find((m) => m.username === preselectedAssignee);
      if (match?.wingId) {
        setSelectedWingId(match.wingId);
      }
      setShowCreateForm(true);
    }
  }, [preselectedAssignee, assignableTargets]);

  const syncTasks = (next: WingTask[]) => {
    setTasks(next);
    onTasksChange?.(next);
  };

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tasks.filter((t) => {
      if (wingFilter !== "all" && t.wingId !== wingFilter) {
        return false;
      }
      if (!q) return true;
      return [
        t.title,
        t.description || "",
        t.assignedToName || t.ownerName,
        t.assignedByName || "",
        wingNameMap.get(t.wingId) || t.wingId,
      ]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [tasks, searchQuery, wingFilter, wingNameMap]);

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !assignedTo) return;
    setCreating(true);
    setStatusError(null);
    setStatusSuccess(null);

    const targetMember =
      assignableTargets.find((m) => m.username === assignedTo) || currentUser;

    try {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          wingId: selectedWingId || targetMember.wingId || currentUser.wingId,
          title: title.trim(),
          description: description.trim(),
          priority,
          assignedTo,
          dueDate,
        }),
      });
      const data = (await res.json()) as {
        task?: WingTask;
        emailStatus?: { sent?: boolean; provider?: string; error?: string };
        error?: string;
      };
      if (!res.ok || !data.task) {
        setStatusError(data.error || "Failed to assign task.");
        return;
      }
      syncTasks([data.task, ...tasks]);
      setTitle("");
      setDescription("");
      setPriority("Medium");
      setShowCreateForm(false);
      const emailMsg = data.emailStatus?.sent
        ? " and sent email notification"
        : ` (email ${data.emailStatus?.provider === "unconfigured" ? "skipped: RESEND_API_KEY unset" : data.emailStatus?.error || "not delivered"})`;
      setStatusSuccess(
        `Assigned "${data.task.title}" to ${data.task.assignedToName || data.task.ownerName} (in-app alert${emailMsg}).`
      );
      onNotifyTriggered?.();
    } catch {
      setStatusError("Network error while creating task.");
    } finally {
      setCreating(false);
    }
  };

  const handleMoveStatus = async (taskId: string, nextStatus: TaskStatus) => {
    const target = tasks.find((t) => t.id === taskId);
    if (!target || target.status === nextStatus) return;

    setBusyTaskId(taskId);
    setStatusError(null);
    setStatusSuccess(null);
    try {
      const res = await fetch("/api/tasks", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: taskId, status: nextStatus }),
      });
      const data = (await res.json()) as { task?: WingTask; error?: string };
      if (!res.ok || !data.task) {
        setStatusError(data.error || "Unable to update task status.");
        return;
      }
      syncTasks(tasks.map((t) => (t.id === taskId ? data.task! : t)));
      if (nextStatus === "Completed" || nextStatus === "Pending") {
        onNotifyTriggered?.();
      }
    } catch {
      setStatusError("Network error while updating task.");
    } finally {
      setBusyTaskId(null);
      setDraggedTaskId(null);
    }
  };

  const handleSendReminder = async (task: WingTask) => {
    setBusyTaskId(task.id);
    setStatusError(null);
    setStatusSuccess(null);
    try {
      const res = await fetch(`/api/tasks/${encodeURIComponent(task.id)}/remind`, {
        method: "POST",
      });
      const data = (await res.json()) as {
        error?: string;
        emailStatus?: { sent?: boolean; provider?: string; error?: string };
      };
      if (!res.ok) {
        setStatusError(data.error || "Failed to send reminder.");
        return;
      }
      const emailMsg = data.emailStatus?.sent
        ? " + reminder email sent"
        : ` (email ${data.emailStatus?.provider === "unconfigured" ? "skipped: RESEND_API_KEY unset" : data.emailStatus?.error || "not delivered"})`;
      setStatusSuccess(
        `Sent in-app reminder${emailMsg} to ${task.assignedToName || task.ownerName} for "${task.title}".`
      );
      onNotifyTriggered?.();
    } catch {
      setStatusError("Network error while sending reminder.");
    } finally {
      setBusyTaskId(null);
    }
  };

  return (
    <div className="space-y-6 font-mono text-xs">
      {/* Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-4 rounded-xl bg-void-card border border-void-border">
        <div>
          <div className="text-cyan-axon text-[10px] uppercase font-bold">
            TRELLO WORKFLOW BOARD // SCOPED EXECUTION
          </div>
          <h2 className="font-serif text-xl font-bold text-ink font-sans">
            Assigned Deliverables ({tasks.length})
          </h2>
          <p className="text-ink-muted text-[11px] font-sans">
            Drag cards between columns or use the status selector. Completion
            and pending transitions automatically notify the assigner.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Filter tasks by directorate"
            value={wingFilter}
            onChange={(e) => setWingFilter(e.target.value)}
            className="bg-void-400 border border-void-border rounded-lg px-3 py-2 text-ink"
          >
            <option value="all">All Directorates ({activeWings.length})</option>
            {activeWings.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter tasks, assignees, wings..."
            className="bg-void-400 border border-void-border rounded-lg px-3 py-2 text-ink min-w-[220px]"
          />
          {canAssignTasks && assignableTargets.length > 0 && (
            <button
              type="button"
              onClick={() => setShowCreateForm((p) => !p)}
              className="px-4 py-2 bg-cyan-axon text-white dark:text-[#07090E] font-bold uppercase rounded-lg inline-flex items-center gap-1.5 hover:opacity-90"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{showCreateForm ? "Close Form" : "Assign Task"}</span>
            </button>
          )}
        </div>
      </div>

      {statusError && (
        <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/40 text-red-500">
          {statusError}
        </div>
      )}
      {statusSuccess && (
        <div className="p-3 rounded-lg bg-circuit-green/10 border border-circuit-green/40 text-circuit-green">
          {statusSuccess}
        </div>
      )}

      {/* Scoped Task Creation Drawer */}
      {showCreateForm && canAssignTasks && assignableTargets.length > 0 && (
        <form
          onSubmit={handleCreateTask}
          className="p-6 rounded-xl bg-void-card border border-cyan-axon/40 space-y-4"
        >
          <div className="text-cyan-axon uppercase text-[11px] font-bold flex items-center gap-2">
            <Send className="w-3.5 h-3.5" />
            <span>
              Assign Direct Deliverable (
              {currentUser.rbacRole === "CORE_LEAD"
                ? "Allotted Directors Only"
                : currentUser.rbacRole === "DIRECTOR" ||
                  currentUser.rbacRole === "CO_DIRECTOR"
                ? `${currentUser.wing} Team`
                : "Org Scope"}
              )
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2">
              <label className="block text-slate-700 dark:text-slate-300 mb-1 uppercase text-[10px]">
                Task Title *
              </label>
              <input
                type="text"
                required
                minLength={3}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Publish launch week sprint schedule"
                className="w-full bg-void-400 border border-void-border rounded px-3 py-2 text-ink"
              />
            </div>
            <div>
              <label className="block text-slate-700 dark:text-slate-300 mb-1 uppercase text-[10px]">
                Due Date *
              </label>
              <input
                type="date"
                required
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full bg-void-400 border border-void-border rounded px-3 py-2 text-ink"
              />
            </div>
            <div>
              <label className="block text-slate-700 dark:text-slate-300 mb-1 uppercase text-[10px]">
                Priority
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="w-full bg-void-400 border border-void-border rounded px-3 py-2 text-ink"
              >
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
                <option value="Urgent">Urgent</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-700 dark:text-slate-300 mb-1 uppercase text-[10px]">
                Directorate / Wing *
              </label>
              <select
                required
                value={selectedWingId}
                onChange={(e) => setSelectedWingId(e.target.value)}
                className="w-full bg-void-400 border border-void-border rounded px-3 py-2 text-ink"
              >
                {activeWings.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} ({w.code})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-slate-700 dark:text-slate-300 mb-1 uppercase text-[10px]">
                Assign To *
              </label>
              <select
                required
                value={assignedTo}
                onChange={(e) => {
                  const nextUser = e.target.value;
                  setAssignedTo(nextUser);
                  const found = assignableTargets.find(
                    (m) => m.username === nextUser
                  );
                  if (found?.wingId) {
                    setSelectedWingId(found.wingId);
                  }
                }}
                className="w-full bg-void-400 border border-void-border rounded px-3 py-2 text-ink"
              >
                {assignableTargets.map((m) => (
                  <option key={m.username} value={m.username}>
                    {m.name} — {m.designation} ({m.wing})
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="block text-slate-700 dark:text-slate-300 mb-1 uppercase text-[10px]">
                Task Brief / Acceptance Criteria
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Deliverable details, links, or expectations..."
                className="w-full bg-void-400 border border-void-border rounded px-3 py-2 text-ink"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="px-4 py-2 rounded border border-void-border text-ink"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              className="px-5 py-2 bg-cyan-axon text-white dark:text-[#07090E] font-bold uppercase rounded disabled:opacity-60"
            >
              {creating ? "Dispatching..." : "Create & Notify Assignee"}
            </button>
          </div>
        </form>
      )}

      {/* 4 Trello Columns */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {COLUMNS.map((col) => {
          const Icon = col.icon;
          const colTasks = filteredTasks.filter((t) => t.status === col.status);
          return (
            <div
              key={col.status}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (draggedTaskId) {
                  void handleMoveStatus(draggedTaskId, col.status);
                }
              }}
              className={`rounded-xl bg-void-subtle/50 border ${col.accent} p-3.5 min-h-[340px] flex flex-col gap-3`}
            >
              <div className="flex items-center justify-between pb-2 border-b border-void-border">
                <div className="flex items-center gap-2 font-bold text-ink uppercase text-[11px]">
                  <Icon className="w-3.5 h-3.5 text-cyan-axon" />
                  <span>{col.label}</span>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${col.badgeBg}`}
                >
                  {colTasks.length}
                </span>
              </div>

              {colTasks.length === 0 ? (
                <div className="flex-1 flex items-center justify-center text-[11px] text-ink-muted border border-dashed border-void-border rounded-lg p-4 text-center">
                  No tasks in {col.label}
                </div>
              ) : (
                <div className="space-y-3">
                  {colTasks.map((task) => {
                    const isOverdue =
                      task.status !== "Completed" &&
                      /^\d{4}-\d{2}-\d{2}$/.test(task.dueDate) &&
                      task.dueDate < today;
                    const isDueToday =
                      task.status !== "Completed" && task.dueDate === today;

                    return (
                      <div
                        key={task.id}
                        draggable
                        onDragStart={() => setDraggedTaskId(task.id)}
                        className="p-3.5 rounded-lg bg-void-card border border-void-border hover:border-cyan-axon/50 transition-colors cursor-grab active:cursor-grabbing space-y-2.5 shadow-sm"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px]">
                          <span className="px-1.5 py-0.5 rounded bg-void-subtle border border-void-border text-cyan-axon uppercase">
                            {wingNameMap.get(task.wingId) || task.wingId}
                          </span>
                          <div className="flex items-center gap-1">
                            <span
                              className={`px-1.5 py-0.5 rounded font-bold uppercase ${
                                task.priority === "Urgent"
                                  ? "bg-red-500/20 text-red-500"
                                  : task.priority === "High"
                                  ? "bg-amber-500/20 text-amber-600 dark:text-amber-400"
                                  : task.priority === "Low"
                                  ? "bg-slate-500/15 text-slate-500"
                                  : "bg-cyan-axon/15 text-cyan-axon"
                              }`}
                            >
                              {task.priority || "Medium"}
                            </span>
                            {isOverdue && (
                              <span className="px-1.5 py-0.5 rounded bg-red-500/20 text-red-500 font-bold uppercase">
                                OVERDUE
                              </span>
                            )}
                            {isDueToday && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-500 font-bold uppercase">
                                DUE TODAY
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="font-sans font-bold text-sm text-ink leading-snug">
                          {task.title}
                        </div>

                        {task.description && (
                          <p className="text-[11px] text-slate-600 dark:text-slate-400 font-sans leading-relaxed line-clamp-3">
                            {task.description}
                          </p>
                        )}

                        <div className="pt-2 border-t border-void-border space-y-1 text-[10px] text-ink-muted">
                          <div>
                            Assignee:{" "}
                            <span className="text-ink font-semibold">
                              {task.assignedToName || task.ownerName}
                            </span>
                          </div>
                          {task.assignedByName && (
                            <div>
                              Assigned by: <span>{task.assignedByName}</span>
                            </div>
                          )}
                          <div className="flex items-center gap-1">
                            <CalendarClock className="w-3 h-3 text-cyan-axon" />
                            <span>Due: {task.dueDate}</span>
                          </div>
                        </div>

                        <div className="pt-1 flex items-center justify-between gap-2">
                          <select
                            aria-label={`Move ${task.title} status`}
                            disabled={busyTaskId === task.id}
                            value={task.status}
                            onChange={(e) =>
                              handleMoveStatus(
                                task.id,
                                e.target.value as TaskStatus
                              )
                            }
                            className="flex-1 bg-void-400 border border-void-border rounded px-2 py-1 text-[10px] text-ink"
                          >
                            <option value="Assigned">Assigned</option>
                            <option value="In Progress">In Progress</option>
                            <option value="Pending">Pending</option>
                            <option value="Completed">Completed</option>
                          </select>

                          {canAssignTasks &&
                            task.status !== "Completed" &&
                            task.assignedTo && (
                              <button
                                type="button"
                                disabled={busyTaskId === task.id}
                                onClick={() => handleSendReminder(task)}
                                title="Send in-app reminder notification"
                                className="px-2 py-1 rounded border border-void-border hover:border-amber-500 text-amber-600 dark:text-amber-400 text-[10px] inline-flex items-center gap-1 shrink-0"
                              >
                                <Bell className="w-3 h-3" />
                                <span>Remind</span>
                              </button>
                            )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
