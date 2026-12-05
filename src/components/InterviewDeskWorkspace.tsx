"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Calendar,
  CheckCircle2,
  CheckSquare,
  ClipboardPlus,
  Download,
  ExternalLink,
  Mail,
  Printer,
  RefreshCw,
  Save,
  Search,
  Send,
  Square,
  UserCheck,
  UserX,
} from "lucide-react";
import type {
  MembershipApplication,
  PortalRole,
  SafeSessionMember,
  TaskPriority,
  Wing,
  WingTask,
} from "@/lib/types";

interface InterviewDeskWorkspaceProps {
  currentUser: SafeSessionMember;
  initialApplications: MembershipApplication[];
  wings: Wing[];
  onApplicationUpdated?: (nextApp: MembershipApplication) => void;
  onApplicationRemoved?: (removedId: string) => void;
  onApplicationsReplaced?: (nextApps: MembershipApplication[]) => void;
  onTaskCreated?: (newTask: WingTask) => void;
}

function escapeCsvCell(value: string | undefined): string {
  const safe = (value || "").replace(/\r?\n/g, " ");
  if (safe.includes(",") || safe.includes('"')) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function escapeHtml(value: string | undefined): string {
  return (value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export default function InterviewDeskWorkspace({
  currentUser,
  initialApplications,
  wings,
  onApplicationUpdated,
  onApplicationRemoved,
  onApplicationsReplaced,
  onTaskCreated,
}: InterviewDeskWorkspaceProps) {
  const [applications, setApplications] =
    useState<MembershipApplication[]>(initialApplications);
  useEffect(() => {
    setApplications(initialApplications);
  }, [initialApplications]);

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("Pending");
  const [wingFilter, setWingFilter] = useState<string>("all");
  const [selectedId, setSelectedId] = useState<string>(
    initialApplications[0]?.id || ""
  );
  const [selectedForBulk, setSelectedForBulk] = useState<Record<string, boolean>>(
    {}
  );

  // Quick Initial Onboarding Task state
  const [showOnboardingTaskForm, setShowOnboardingTaskForm] = useState(false);
  const [taskTitle, setTaskTitle] = useState(
    "Complete AXON Onboarding & First Wing Deliverable"
  );
  const [taskDesc, setTaskDesc] = useState(
    "Set up your AXON workspace, complete orientation checklist, and report to your Directorate Lead."
  );
  const [taskPriority, setTaskPriority] = useState<TaskPriority>("High");
  const [taskDueDate, setTaskDueDate] = useState(
    new Date(Date.now() + 5 * 86400000).toISOString().split("T")[0]
  );
  const [assigningTask, setAssigningTask] = useState(false);

  // Live editor state for selected candidate
  const activeCandidate = useMemo(
    () =>
      applications.find((a) => a.id === selectedId) || applications[0] || null,
    [applications, selectedId]
  );

  const [draftWing, setDraftWing] = useState<string>(
    activeCandidate?.preferredWing || wings[0]?.id || "technical"
  );
  const [draftRole, setDraftRole] = useState<PortalRole>("APPROVED_MEMBER");
  const [interviewDate, setInterviewDate] = useState<string>(
    activeCandidate?.interviewDate || ""
  );
  const [startTime, setStartTime] = useState<string>(
    activeCandidate?.interviewStartTime || "14:00"
  );
  const [endTime, setEndTime] = useState<string>(
    activeCandidate?.interviewEndTime || "14:20"
  );
  const [venue, setVenue] = useState<string>(
    activeCandidate?.interviewVenue || ""
  );
  const [interviewer, setInterviewer] = useState<string>(
    activeCandidate?.interviewerName || currentUser.name
  );
  const [notes, setNotes] = useState<string>(
    activeCandidate?.interviewNotes || ""
  );

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const wingNameMap = useMemo(
    () => new Map(wings.map((w) => [w.id, w.name])),
    [wings]
  );

  const selectCandidate = (app: MembershipApplication) => {
    setSelectedId(app.id);
    setDraftWing(app.preferredWing);
    setDraftRole(app.assignedRole || "APPROVED_MEMBER");
    setInterviewDate(app.interviewDate || "");
    setStartTime(app.interviewStartTime || "14:00");
    setEndTime(app.interviewEndTime || "14:20");
    setVenue(app.interviewVenue || "");
    setInterviewer(app.interviewerName || currentUser.name);
    setNotes(app.interviewNotes || "");
    setShowOnboardingTaskForm(false);
    setStatusNotice(null);
  };

  const filteredApplications = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = applications.filter((app) => {
      if (
        statusFilter !== "all" &&
        app.status.toLowerCase() !== statusFilter.toLowerCase()
      ) {
        return false;
      }
      if (wingFilter !== "all" && app.preferredWing !== wingFilter) {
        return false;
      }
      if (!q) return true;
      const wingLabel = (
        wingNameMap.get(app.preferredWing) || app.preferredWing
      ).toLowerCase();
      return (
        (app.applicationCode || "").toLowerCase().includes(q) ||
        app.name.toLowerCase().includes(q) ||
        app.email.toLowerCase().includes(q) ||
        (app.rollNumber || "").toLowerCase().includes(q) ||
        (app.whatsappNumber || "").toLowerCase().includes(q) ||
        wingLabel.includes(q) ||
        app.university.toLowerCase().includes(q)
      );
    });

    const rankStatus = (status: MembershipApplication["status"]) =>
      status === "Pending" ? 0 : status === "Approved" ? 1 : 2;

    return [...list].sort((a, b) => {
      const statusDiff = rankStatus(a.status) - rankStatus(b.status);
      if (statusDiff !== 0) return statusDiff;
      const aSched = a.interviewDate ? 0 : 1;
      const bSched = b.interviewDate ? 0 : 1;
      if (aSched !== bSched) return aSched - bSched;
      const timeA = Date.parse(a.createdAt || a.submittedAt || "") || 0;
      const timeB = Date.parse(b.createdAt || b.submittedAt || "") || 0;
      return timeB - timeA;
    });
  }, [applications, searchQuery, statusFilter, wingFilter, wingNameMap]);

  const pendingExportApplications = useMemo(
    () => filteredApplications.filter((a) => a.status === "Pending"),
    [filteredApplications]
  );

  const rejectedCount = useMemo(
    () => applications.filter((a) => a.status === "Rejected").length,
    [applications]
  );

  const bulkSelectedIds = useMemo(
    () =>
      filteredApplications
        .filter((a) => selectedForBulk[a.id])
        .map((a) => a.id),
    [filteredApplications, selectedForBulk]
  );

  const toggleBulkId = (id: string) => {
    setSelectedForBulk((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const toggleSelectAllVisible = () => {
    const allSelected =
      filteredApplications.length > 0 &&
      filteredApplications.every((a) => selectedForBulk[a.id]);
    if (allSelected) {
      setSelectedForBulk({});
    } else {
      const next: Record<string, boolean> = {};
      for (const app of filteredApplications) {
        next[app.id] = true;
      }
      setSelectedForBulk(next);
    }
  };

  const handleRefreshFromServer = async () => {
    setBusyAction("refresh");
    setStatusNotice(null);
    try {
      const res = await fetch("/api/interviews?limit=50");
      const data = (await res.json()) as {
        applications?: MembershipApplication[];
        error?: string;
      };
      if (!res.ok) {
        setStatusNotice({
          type: "err",
          text: data.error || "Failed to refresh interview desk.",
        });
        return;
      }
      const items = data.applications || [];
      setApplications(items);
      if (items.length > 0 && !items.some((a) => a.id === selectedId)) {
        selectCandidate(items[0]);
      }
    } catch {
      setStatusNotice({
        type: "err",
        text: "Network error while refreshing interview queue.",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveSchedule = async (silent = false): Promise<MembershipApplication | null> => {
    if (!activeCandidate) return null;
    if (!silent) {
      setBusyAction("save");
      setStatusNotice(null);
    }
    try {
      const res = await fetch("/api/interviews", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: activeCandidate.id,
          preferredWing: draftWing,
          interviewDate: interviewDate.trim(),
          interviewStartTime: startTime.trim(),
          interviewEndTime: endTime.trim(),
          interviewVenue: venue.trim(),
          interviewerName: interviewer.trim(),
          interviewNotes: notes.trim(),
        }),
      });
      const data = (await res.json()) as {
        application?: MembershipApplication;
        error?: string;
      };
      if (!res.ok || !data.application) {
        setStatusNotice({
          type: "err",
          text: data.error || "Failed to save interview schedule.",
        });
        return null;
      }

      setApplications((prev) =>
        prev.map((a) => (a.id === data.application!.id ? data.application! : a))
      );
      onApplicationUpdated?.(data.application);
      if (!silent) {
        setStatusNotice({
          type: "ok",
          text: `Saved interview schedule & panel remarks for ${data.application.applicationCode || data.application.name}.`,
        });
      }
      return data.application;
    } catch {
      setStatusNotice({
        type: "err",
        text: "Network error saving interview schedule.",
      });
      return null;
    } finally {
      if (!silent) setBusyAction(null);
    }
  };

  const handleDecision = async (decision: "Approved" | "Rejected") => {
    if (!activeCandidate) return;
    setBusyAction(decision);
    setStatusNotice(null);
    try {
      const res = await fetch("/api/interviews", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: activeCandidate.id,
          preferredWing: draftWing,
          interviewDate: interviewDate.trim(),
          interviewStartTime: startTime.trim(),
          interviewEndTime: endTime.trim(),
          interviewVenue: venue.trim(),
          interviewerName: interviewer.trim(),
          interviewNotes: notes.trim(),
          decision,
          assignedWing: draftWing,
          assignedRole: decision === "Approved" ? draftRole : undefined,
        }),
      });
      const data = (await res.json()) as {
        application?: MembershipApplication;
        welcomeEmailStatus?: { sent?: boolean; provider?: string; error?: string };
        error?: string;
      };
      if (!res.ok || !data.application) {
        setStatusNotice({
          type: "err",
          text: data.error || `Failed to ${decision.toLowerCase()} candidate.`,
        });
        return;
      }

      if (decision === "Approved") {
        setApplications((prev) =>
          prev.map((a) => (a.id === data.application!.id ? data.application! : a))
        );
        onApplicationUpdated?.(data.application);
        setShowOnboardingTaskForm(true);
        const emailSuffix = data.welcomeEmailStatus?.sent
          ? ` Welcome email ("Welcome to AXON — Now You Are a Member") sent to ${data.application.email}.`
          : ` Welcome email status: ${data.welcomeEmailStatus?.error || data.welcomeEmailStatus?.provider || "queued"}.`;
        setStatusNotice({
          type: "ok",
          text: `Candidate inducted into ${wingNameMap.get(draftWing) || draftWing} (${data.application.generatedMemberId || "Active"}).${emailSuffix}`,
        });
      } else {
        const rejectedId = data.application.id;
        const remaining = applications.filter((a) => a.id !== rejectedId);
        setApplications(remaining);
        onApplicationRemoved?.(rejectedId);
        setSelectedForBulk((prev) => {
          const next = { ...prev };
          delete next[rejectedId];
          return next;
        });
        if (remaining.length > 0) {
          selectCandidate(remaining[0]);
        } else {
          setSelectedId("");
        }
        setShowOnboardingTaskForm(false);
        setStatusNotice({
          type: "ok",
          text: `Application ${data.application.applicationCode || data.application.id} was rejected and deleted from pending records.`,
        });
      }
    } catch {
      setStatusNotice({
        type: "err",
        text: "Network error processing interview decision.",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleAssignInitialTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCandidate?.generatedUsername || !taskTitle.trim()) return;
    setAssigningTask(true);
    setStatusNotice(null);
    try {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          wingId: draftWing || activeCandidate.preferredWing,
          title: taskTitle.trim(),
          description: taskDesc.trim(),
          priority: taskPriority,
          assignedTo: activeCandidate.generatedUsername,
          dueDate: taskDueDate,
          isOnboardingTask: true,
        }),
      });
      const data = (await res.json()) as {
        task?: WingTask;
        emailStatus?: { sent?: boolean; provider?: string; error?: string };
        error?: string;
      };
      if (!res.ok || !data.task) {
        setStatusNotice({
          type: "err",
          text: data.error || "Failed to assign onboarding task.",
        });
        return;
      }

      onTaskCreated?.(data.task);
      setShowOnboardingTaskForm(false);
      const emailDetail = data.emailStatus?.sent
        ? ` & emailed ${activeCandidate.email}`
        : ` (email: ${data.emailStatus?.error || data.emailStatus?.provider || "unconfigured"})`;
      setStatusNotice({
        type: "ok",
        text: `Assigned initial task "${data.task.title}" to @${activeCandidate.generatedUsername}${emailDetail}.`,
      });
    } catch {
      setStatusNotice({
        type: "err",
        text: "Network error assigning initial task.",
      });
    } finally {
      setAssigningTask(false);
    }
  };

  const handleSendInvites = async (targetIds: string[], saveActiveFirst = false) => {
    if (targetIds.length === 0) return;
    setBusyAction("invite");
    setStatusNotice(null);
    try {
      if (saveActiveFirst && activeCandidate) {
        if (!interviewDate || !startTime || !endTime || !venue.trim()) {
          setStatusNotice({
            type: "err",
            text: "Fill Date, Start Time, End Time, and Venue / Link before sending the calendar invite.",
          });
          setBusyAction(null);
          return;
        }
        const saved = await handleSaveSchedule(true);
        if (!saved) {
          setBusyAction(null);
          return;
        }
      }

      const res = await fetch("/api/interviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: targetIds }),
      });
      const data = (await res.json()) as {
        sentCount?: number;
        failedCount?: number;
        results?: Array<{
          id: string;
          email: string;
          status: string;
          detail?: string;
        }>;
        error?: string;
      };

      if (!res.ok) {
        setStatusNotice({
          type: "err",
          text: data.error || "Failed to dispatch interview invites.",
        });
        return;
      }

      const sentAtIso = new Date().toISOString();
      const sentSet = new Set(
        (data.results || []).filter((r) => r.status === "sent").map((r) => r.id)
      );
      setApplications((prev) =>
        prev.map((a) =>
          sentSet.has(a.id) ? { ...a, interviewInviteSentAt: sentAtIso } : a
        )
      );

      const skippedMsg = (data.results || []).find((r) => r.status !== "sent")?.detail;
      setStatusNotice({
        type: (data.sentCount || 0) > 0 ? "ok" : "err",
        text:
          (data.sentCount || 0) > 0
            ? `Sent ${data.sentCount} calendar invite(s) with Google Calendar + .ics attachment.${
                data.failedCount
                  ? ` (${data.failedCount} skipped: ${skippedMsg || "missing slot fields"})`
                  : ""
              }`
            : skippedMsg || "No invites sent. Ensure date, start/end time, and venue are saved.",
      });
    } catch {
      setStatusNotice({
        type: "err",
        text: "Network error sending interview invites.",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleCleanupRejected = async () => {
    setBusyAction("cleanup");
    setStatusNotice(null);
    try {
      const res = await fetch("/api/interviews", { method: "DELETE" });
      const data = (await res.json()) as {
        deletedCount?: number;
        error?: string;
      };
      if (!res.ok) {
        setStatusNotice({
          type: "err",
          text: data.error || "Failed to clean up rejected records.",
        });
        return;
      }
      const nextApps = applications.filter((a) => a.status !== "Rejected");
      setApplications(nextApps);
      onApplicationsReplaced?.(nextApps);
      setStatusNotice({
        type: "ok",
        text: `Cleaned up ${data.deletedCount ?? 0} historical rejected application(s).`,
      });
    } catch {
      setStatusNotice({
        type: "err",
        text: "Network error cleaning up rejected records.",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadCsv = () => {
    if (pendingExportApplications.length === 0) return;
    const headers = [
      "Interview ID",
      "Name",
      "Email",
      "WhatsApp",
      "Roll Number",
      "Semester / Role",
      "Department",
      "University / Institution",
      "Preferred Directorate",
      "Role Track",
      "Baseline Experience",
      "Key Skill Domains",
      "Additional Skills",
      "Chapter Note",
      "Status",
      "GitHub",
      "LinkedIn",
      "Background & Motivation",
      "Interview Date",
      "Start Time PKT",
      "End Time PKT",
      "Venue / Link",
      "Interviewer",
      "Panel Notes",
      "Invite Sent At",
      "Applied At",
    ];
    const rows = pendingExportApplications.map((a) => [
      a.applicationCode || a.id,
      a.name,
      a.email,
      a.whatsappNumber,
      a.rollNumber,
      a.semesterOrRole,
      a.department,
      a.university,
      wingNameMap.get(a.preferredWing) || a.preferredWing,
      a.roleType,
      a.experienceLevel,
      (a.skillDomains || []).join("; "),
      a.skillsInput,
      a.chapterNote,
      a.status,
      a.githubUsername ? `https://github.com/${a.githubUsername}` : "",
      a.linkedin,
      a.statement,
      a.interviewDate,
      a.interviewStartTime,
      a.interviewEndTime,
      a.interviewVenue,
      a.interviewerName,
      a.interviewNotes,
      a.interviewInviteSentAt,
      a.createdAt || a.submittedAt,
    ]);

    const csvString = [headers, ...rows]
      .map((row) => row.map((cell) => escapeCsvCell(cell)).join(","))
      .join("\r\n");

    const blob = new Blob(["\uFEFF" + csvString], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `axon-pending-applicants-${new Date().toISOString().split("T")[0]}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handlePrintDossier = () => {
    if (!activeCandidate) return;
    const wingLabel = wingNameMap.get(draftWing) || draftWing;
    const code = activeCandidate.applicationCode || activeCandidate.id;
    const printWin = window.open("", "_blank", "width=900,height=1120");
    if (!printWin) {
      window.print();
      return;
    }

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>AXON Candidate Dossier — ${escapeHtml(code)}</title>
  <style>
    @page { size: A4; margin: 16mm; }
    * { box-sizing: border-box; }
    body { font-family: Inter, -apple-system, Arial, sans-serif; color: #0A0D14; margin: 0; line-height: 1.5; font-size: 12px; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0A0D14; padding-bottom: 12px; margin-bottom: 16px; }
    .brand { font-family: monospace; font-size: 10px; letter-spacing: 2px; color: #047857; text-transform: uppercase; font-weight: bold; }
    h1 { font-family: "Times New Roman", Georgia, serif; margin: 4px 0 0; font-size: 24px; font-weight: bold; }
    .code-box { text-align: right; font-family: monospace; }
    .code-pill { font-size: 14px; font-weight: bold; padding: 4px 10px; border: 1px solid #0A0D14; display: inline-block; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 14px; }
    .box { border: 1px solid #CBD5E1; padding: 10px 12px; border-radius: 6px; }
    .label { font-family: monospace; font-size: 9.5px; text-transform: uppercase; color: #475569; letter-spacing: 0.8px; margin-bottom: 3px; }
    .val { font-weight: 600; color: #0A0D14; }
    .section { margin-bottom: 14px; }
    .statement { border: 1px solid #CBD5E1; padding: 12px; border-radius: 6px; background: #F8FAFC; white-space: pre-wrap; }
    .footer { margin-top: 24px; padding-top: 10px; border-top: 1px solid #CBD5E1; font-family: monospace; font-size: 10px; color: #64748B; display: flex; justify-content: space-between; }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">AXON // National Engineering Network — Induction Dossier</div>
      <h1>${escapeHtml(activeCandidate.name)}</h1>
      <div style="margin-top:4px;color:#475569;">${escapeHtml(activeCandidate.email)} · ${escapeHtml(activeCandidate.university)}</div>
    </div>
    <div class="code-box">
      <div class="code-pill">${escapeHtml(code)}</div>
      <div style="margin-top:4px;font-size:10px;color:#475569;">STATUS: ${escapeHtml(activeCandidate.status.toUpperCase())}</div>
    </div>
  </div>

  <div class="grid">
    <div class="box">
      <div class="label">Applicant Profile</div>
      <div class="val">Roll / ID: ${escapeHtml(activeCandidate.rollNumber || "N/A")}</div>
      ${activeCandidate.whatsappNumber ? `<div>WhatsApp: ${escapeHtml(activeCandidate.whatsappNumber)}</div>` : ""}
      ${activeCandidate.semesterOrRole ? `<div>Semester / Role: ${escapeHtml(activeCandidate.semesterOrRole)}</div>` : ""}
      <div>Department: ${escapeHtml(activeCandidate.department || "N/A")}</div>
      <div>Campus: ${escapeHtml(activeCandidate.university)}</div>
      <div>Applied: ${escapeHtml((activeCandidate.createdAt || activeCandidate.submittedAt || "").slice(0, 10))}</div>
    </div>
    <div class="box">
      <div class="label">Directorate & Track</div>
      <div class="val">${escapeHtml(wingLabel)}</div>
      <div>Track: ${escapeHtml(activeCandidate.roleType)}</div>
      ${activeCandidate.experienceLevel ? `<div>Experience: ${escapeHtml(activeCandidate.experienceLevel)}</div>` : ""}
      ${activeCandidate.githubUsername ? `<div>GitHub: ${escapeHtml(activeCandidate.githubUsername)}</div>` : ""}
      ${activeCandidate.linkedin ? `<div>LinkedIn: ${escapeHtml(activeCandidate.linkedin)}</div>` : ""}
    </div>
  </div>

  <div class="grid">
    <div class="box">
      <div class="label">Scheduled Interview Slot (PKT)</div>
      <div class="val">${escapeHtml(interviewDate || "Not scheduled")} ${startTime ? `(${escapeHtml(startTime)} – ${escapeHtml(endTime || "")})` : ""}</div>
      <div>Venue / Link: ${escapeHtml(venue || "TBD")}</div>
    </div>
    <div class="box">
      <div class="label">Interview Panel</div>
      <div class="val">${escapeHtml(interviewer || currentUser.name)}</div>
      <div>Invite Dispatched: ${escapeHtml(activeCandidate.interviewInviteSentAt ? activeCandidate.interviewInviteSentAt.slice(0, 10) : "Pending")}</div>
    </div>
  </div>

  <div class="section">
    <div class="label">Key Skill Domains &amp; Background</div>
    <div class="box">${escapeHtml([...(activeCandidate.skillDomains || []), activeCandidate.skillsInput].filter(Boolean).join(" · ") || "None listed")}</div>
  </div>

  ${activeCandidate.chapterNote ? `<div class="section"><div class="label">Chapter Note</div><div class="statement">${escapeHtml(activeCandidate.chapterNote)}</div></div>` : ""}

  <div class="section">
    <div class="label">Background &amp; Motivation</div>
    <div class="statement">${escapeHtml(activeCandidate.statement)}</div>
  </div>

  <div class="section">
    <div class="label">Live Panel Remarks & Evaluation Notes</div>
    <div class="statement" style="min-height:90px;">${escapeHtml(notes || "Panel notes pending live interview.")}</div>
  </div>

  <div class="footer">
    <span>askme.pk // Confidential Induction Evaluation Sheet</span>
    <span>Prepared by ${escapeHtml(currentUser.name)} (${escapeHtml(new Date().toISOString().split("T")[0])})</span>
  </div>
</body>
</html>`;

    printWin.document.open();
    printWin.document.write(html);
    printWin.document.close();
    printWin.focus();
    setTimeout(() => {
      printWin.print();
    }, 250);
  };

  return (
    <div className="space-y-6">
      <div className="p-6 rounded-xl bg-void-card border border-void-border space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="font-mono text-[11px] uppercase tracking-widest text-cyan-axon">
              INDUCTION PANEL WORKSPACE // CORE DESK
            </div>
            <h2 className="font-serif text-2xl font-bold text-ink mt-1">
              Interview Desk &amp; Candidate Evaluation
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
              Search applicants by Interview ID (AXN-INT-XXXX), conduct live interviews, assign directorates, print A4 dossiers, or send Google Calendar invites.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleRefreshFromServer}
              disabled={busyAction !== null}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-void-subtle border border-void-border text-xs font-mono text-ink hover:border-cyan-axon transition-colors"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${busyAction === "refresh" ? "animate-spin" : ""}`}
              />
              Refresh
            </button>
            <button
              type="button"
              onClick={handleDownloadCsv}
              disabled={pendingExportApplications.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-void-subtle border border-void-border text-xs font-mono text-ink hover:border-cyan-axon transition-colors disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5 text-cyan-axon" />
              Download Applicant CSV ({pendingExportApplications.length})
            </button>
            {rejectedCount > 0 && (
              <button
                type="button"
                onClick={handleCleanupRejected}
                disabled={busyAction !== null}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/30 text-xs font-mono text-red-500 hover:bg-red-500/20 transition-colors disabled:opacity-50"
              >
                <UserX className="w-3.5 h-3.5" />
                Clean Up Rejected ({rejectedCount})
              </button>
            )}
            <button
              type="button"
              onClick={() => handleSendInvites(bulkSelectedIds, false)}
              disabled={bulkSelectedIds.length === 0 || busyAction !== null}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-circuit-green text-white dark:text-[#07090E] text-xs font-mono font-bold uppercase tracking-wider disabled:opacity-40"
            >
              <Mail className="w-3.5 h-3.5" />
              Send Bulk Invite ({bulkSelectedIds.length})
            </button>
          </div>
        </div>

        {/* Search & Filter Row */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-6 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Lookup Interview ID (AXN-INT-XXXX), name, roll no, or university..."
              className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-void-input border border-void-border text-xs text-ink font-mono focus:outline-none focus:border-cyan-axon"
            />
          </div>
          <div className="md:col-span-3">
            <select
              value={wingFilter}
              onChange={(e) => setWingFilter(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg bg-void-input border border-void-border text-xs text-ink focus:outline-none focus:border-cyan-axon"
            >
              <option value="all">All Directorates</option>
              {wings.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-3">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg bg-void-input border border-void-border text-xs text-ink focus:outline-none focus:border-cyan-axon"
            >
              <option value="Pending">Pending / Scheduled Queue</option>
              <option value="Approved">Recently Inducted</option>
              <option value="all">All Intake Records</option>
            </select>
          </div>
        </div>

        {statusNotice && (
          <div
            className={`px-4 py-3 rounded-lg text-xs border font-mono ${
              statusNotice.type === "ok"
                ? "bg-emerald-500/10 border-emerald-500/40 text-emerald-700 dark:text-emerald-300"
                : "bg-red-500/10 border-red-500/40 text-red-600 dark:text-red-300"
            }`}
          >
            {statusNotice.text}
          </div>
        )}
      </div>

      {/* Split Pane: Applicant Queue + Live Dossier & Schedule */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 rounded-xl bg-void-card border border-void-border overflow-hidden">
          <div className="px-4 py-3 bg-void-subtle border-b border-void-border flex items-center justify-between">
            <button
              type="button"
              onClick={toggleSelectAllVisible}
              className="inline-flex items-center gap-2 font-mono text-[11px] uppercase text-ink hover:text-cyan-axon"
            >
              {filteredApplications.length > 0 &&
              filteredApplications.every((a) => selectedForBulk[a.id]) ? (
                <CheckSquare className="w-3.5 h-3.5 text-cyan-axon" />
              ) : (
                <Square className="w-3.5 h-3.5 text-slate-400" />
              )}
              Applicants ({filteredApplications.length})
            </button>
            <span className="font-mono text-[10px] text-slate-500">
              Click to inspect
            </span>
          </div>

          <div className="divide-y divide-void-border max-h-[680px] overflow-y-auto">
            {filteredApplications.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 font-mono">
                No applicants match the current filter.
              </div>
            ) : (
              filteredApplications.map((app) => {
                const isSelected = activeCandidate?.id === app.id;
                const isBulk = Boolean(selectedForBulk[app.id]);
                const wingName =
                  wingNameMap.get(app.preferredWing) || app.preferredWing;
                return (
                  <div
                    key={app.id}
                    className={`p-4 flex items-start gap-3 transition-colors cursor-pointer ${
                      isSelected
                        ? "bg-cyan-axon/10"
                        : "hover:bg-void-subtle/70"
                    }`}
                    onClick={() => selectCandidate(app)}
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleBulkId(app.id);
                      }}
                      aria-label={`Select ${app.name} for bulk email`}
                      className="mt-0.5 text-slate-400 hover:text-cyan-axon shrink-0"
                    >
                      {isBulk ? (
                        <CheckSquare className="w-4 h-4 text-cyan-axon" />
                      ) : (
                        <Square className="w-4 h-4" />
                      )}
                    </button>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-bold text-cyan-axon">
                          {app.applicationCode || app.id}
                        </span>
                        <span
                          className={`font-mono text-[10px] px-2 py-0.5 rounded uppercase ${
                            app.status === "Approved"
                              ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                              : app.status === "Rejected"
                              ? "bg-red-500/15 text-red-500"
                              : "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                          }`}
                        >
                          {app.status}
                        </span>
                      </div>

                      <div className="font-semibold text-sm text-ink truncate">
                        {app.name}
                      </div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-400 truncate">
                        {wingName} · {app.university}
                      </div>

                      {app.interviewDate && (
                        <div className="font-mono text-[10px] text-emerald-600 dark:text-emerald-400 flex items-center gap-1 pt-0.5">
                          <Calendar className="w-3 h-3" />
                          {app.interviewDate} ({app.interviewStartTime || "TBD"})
                          {app.interviewInviteSentAt ? " · Invited" : ""}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right Pane: Live Candidate Profile + Slot Controls */}
        <div className="lg:col-span-7">
          {!activeCandidate ? (
            <div className="p-10 rounded-xl bg-void-card border border-void-border text-center text-xs font-mono text-slate-500">
              Select a candidate from the queue to view full profile &amp; schedule interview.
            </div>
          ) : (
            <div className="p-6 rounded-xl bg-void-card border border-void-border space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-void-border">
                <div className="flex items-start gap-4">
                  <div className="w-14 h-14 rounded-xl bg-void-subtle border border-void-border overflow-hidden flex items-center justify-center shrink-0">
                    {activeCandidate.avatarUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={activeCandidate.avatarUrl}
                        alt={activeCandidate.name}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span className="font-mono font-bold text-lg text-cyan-axon">
                        {activeCandidate.name
                          .split(" ")
                          .slice(0, 2)
                          .map((p) => p[0])
                          .join("")
                          .toUpperCase()}
                      </span>
                    )}
                  </div>
                  <div>
                    <div className="font-mono text-xs font-bold text-cyan-axon">
                      {activeCandidate.applicationCode || activeCandidate.id}
                    </div>
                    <h3 className="font-serif text-2xl font-bold text-ink">
                      {activeCandidate.name}
                    </h3>
                    <div className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                      {activeCandidate.email} · {activeCandidate.university}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handlePrintDossier}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-void-subtle border border-void-border text-xs font-mono text-ink hover:border-cyan-axon transition-colors shrink-0"
                >
                  <Printer className="w-3.5 h-3.5 text-cyan-axon" />
                  Print / Save Dossier
                </button>
              </div>

              {/* Candidate Academic & Intake Details */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3 rounded-lg bg-void-subtle border border-void-border">
                  <div className="font-mono text-[10px] uppercase text-slate-500">
                    Roll Number / ID
                  </div>
                  <div className="font-semibold text-ink mt-0.5">
                    {activeCandidate.rollNumber || "N/A"}
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-void-subtle border border-void-border">
                  <div className="font-mono text-[10px] uppercase text-slate-500">
                    WhatsApp Contact
                  </div>
                  <div className="font-semibold text-ink mt-0.5 truncate">
                    {activeCandidate.whatsappNumber || "Not provided"}
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-void-subtle border border-void-border">
                  <div className="font-mono text-[10px] uppercase text-slate-500">
                    Semester / Role
                  </div>
                  <div className="font-semibold text-ink mt-0.5 truncate">
                    {activeCandidate.semesterOrRole || activeCandidate.department || "N/A"}
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-void-subtle border border-void-border">
                  <div className="font-mono text-[10px] uppercase text-slate-500">
                    Track &amp; Applied
                  </div>
                  <div className="font-semibold text-ink mt-0.5 truncate">
                    {activeCandidate.roleType}
                  </div>
                  <div className="font-mono text-[10px] text-ink-muted mt-0.5">
                    {(activeCandidate.createdAt || activeCandidate.submittedAt || "").slice(0, 10) || "Recent"}
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-void-subtle border border-void-border">
                  <div className="font-mono text-[10px] uppercase text-slate-500">
                    Experience Level
                  </div>
                  <div className="font-semibold text-ink mt-0.5 line-clamp-2">
                    {activeCandidate.experienceLevel || "Not specified"}
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-void-subtle border border-void-border">
                  <div className="font-mono text-[10px] uppercase text-slate-500">
                    Portfolio Links
                  </div>
                  <div className="flex flex-wrap items-center gap-2 mt-0.5">
                    {activeCandidate.githubUsername ? (
                      <a
                        href={
                          activeCandidate.githubUsername.startsWith("http")
                            ? activeCandidate.githubUsername
                            : `https://github.com/${activeCandidate.githubUsername}`
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-cyan-axon hover:underline inline-flex items-center gap-0.5 font-mono"
                      >
                        GitHub <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    ) : (
                      <span className="text-ink-muted">No GitHub</span>
                    )}
                    {activeCandidate.linkedin && (
                      <a
                        href={activeCandidate.linkedin}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-circuit-green hover:underline inline-flex items-center gap-0.5 font-mono"
                      >
                        LinkedIn <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    )}
                  </div>
                </div>
              </div>

              {((activeCandidate.skillDomains && activeCandidate.skillDomains.length > 0) ||
                activeCandidate.skillsInput) && (
                <div>
                  <div className="font-mono text-[10px] uppercase text-slate-500 mb-1.5">
                    Key Skill Domains &amp; Skills
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {Array.from(
                      new Set([
                        ...(activeCandidate.skillDomains || []),
                        ...(activeCandidate.skillsInput || "")
                          .split(",")
                          .map((s) => s.trim())
                          .filter(Boolean),
                      ])
                    ).map((skill) => (
                      <span
                        key={skill}
                        className="px-2.5 py-1 rounded bg-void-subtle border border-void-border font-mono text-[11px] text-ink"
                      >
                        {skill}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {activeCandidate.chapterNote && (
                <div>
                  <div className="font-mono text-[10px] uppercase text-slate-500 mb-1.5">
                    Chapter Note
                  </div>
                  <div className="p-3 rounded-lg bg-void-subtle border border-void-border text-xs text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
                    {activeCandidate.chapterNote}
                  </div>
                </div>
              )}

              <div>
                <div className="font-mono text-[10px] uppercase text-slate-500 mb-1.5">
                  Background &amp; Motivation
                </div>
                <div className="p-3.5 rounded-lg bg-void-subtle border border-void-border text-xs text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
                  {activeCandidate.statement}
                </div>
              </div>

              {/* Scheduling & Evaluation Form */}
              <div className="pt-4 border-t border-void-border space-y-4">
                <div className="font-mono text-xs uppercase text-cyan-axon font-bold">
                  Interview Slot &amp; Panel Controls
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-mono text-[10px] uppercase text-slate-500 mb-1">
                      Interview Date
                    </label>
                    <input
                      type="date"
                      value={interviewDate}
                      onChange={(e) => setInterviewDate(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-void-input border border-void-border text-xs text-ink font-mono focus:outline-none focus:border-cyan-axon"
                    />
                  </div>
                  <div>
                    <label className="block font-mono text-[10px] uppercase text-slate-500 mb-1">
                      Start Time (PKT)
                    </label>
                    <input
                      type="time"
                      value={startTime}
                      onChange={(e) => setStartTime(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-void-input border border-void-border text-xs text-ink font-mono focus:outline-none focus:border-cyan-axon"
                    />
                  </div>
                  <div>
                    <label className="block font-mono text-[10px] uppercase text-slate-500 mb-1">
                      End Time (PKT)
                    </label>
                    <input
                      type="time"
                      value={endTime}
                      onChange={(e) => setEndTime(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-void-input border border-void-border text-xs text-ink font-mono focus:outline-none focus:border-cyan-axon"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-mono text-[10px] uppercase text-slate-500 mb-1">
                      Venue / Meeting Link
                    </label>
                    <input
                      type="text"
                      value={venue}
                      onChange={(e) => setVenue(e.target.value)}
                      placeholder="IMAC Lab / Google Meet URL"
                      className="w-full px-3 py-2 rounded-lg bg-void-input border border-void-border text-xs text-ink focus:outline-none focus:border-cyan-axon"
                    />
                  </div>
                  <div>
                    <label className="block font-mono text-[10px] uppercase text-slate-500 mb-1">
                      Interviewer / Panel Lead
                    </label>
                    <input
                      type="text"
                      value={interviewer}
                      onChange={(e) => setInterviewer(e.target.value)}
                      placeholder="Panel lead name"
                      className="w-full px-3 py-2 rounded-lg bg-void-input border border-void-border text-xs text-ink focus:outline-none focus:border-cyan-axon"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-mono text-[10px] uppercase text-slate-500 mb-1">
                      Directorate Assignment (Reassignable)
                    </label>
                    <select
                      value={draftWing}
                      onChange={(e) => setDraftWing(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-void-input border border-void-border text-xs text-ink focus:outline-none focus:border-cyan-axon"
                    >
                      {wings.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-mono text-[10px] uppercase text-slate-500 mb-1">
                      Induction Role Tier (On Approve)
                    </label>
                    <select
                      value={draftRole}
                      onChange={(e) => setDraftRole(e.target.value as PortalRole)}
                      className="w-full px-3 py-2 rounded-lg bg-void-input border border-void-border text-xs text-ink focus:outline-none focus:border-cyan-axon"
                    >
                      <option value="APPROVED_MEMBER">Approved Member</option>
                      <option value="CO_DIRECTOR">Co-Director</option>
                      <option value="DIRECTOR">Wing Director</option>
                      <option value="CORE_LEAD">Core Team Lead</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block font-mono text-[10px] uppercase text-slate-500 mb-1">
                    Interview Notes &amp; Remarks
                  </label>
                  <textarea
                    rows={3}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Record live technical scoring, strengths, and panel remarks..."
                    className="w-full px-3 py-2 rounded-lg bg-void-input border border-void-border text-xs text-ink focus:outline-none focus:border-cyan-axon"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleSaveSchedule(false)}
                      disabled={busyAction !== null}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-void-subtle border border-void-border text-xs font-mono font-bold text-ink hover:border-cyan-axon transition-colors disabled:opacity-50"
                    >
                      <Save className="w-3.5 h-3.5 text-cyan-axon" />
                      Save Schedule &amp; Notes
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleSendInvites([activeCandidate.id], true)
                      }
                      disabled={busyAction !== null}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-axon text-white dark:text-[#07090E] text-xs font-mono font-bold uppercase tracking-wider disabled:opacity-50"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      Send Interview Invite
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleDecision("Rejected")}
                      disabled={busyAction !== null}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-red-500/10 border border-red-500/40 text-xs font-mono font-bold text-red-600 dark:text-red-400 hover:bg-red-500/20 disabled:opacity-50"
                    >
                      <UserX className="w-3.5 h-3.5" />
                      Reject
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDecision("Approved")}
                      disabled={busyAction !== null}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-mono font-bold disabled:opacity-50"
                    >
                      {activeCandidate.status === "Approved" ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : (
                        <UserCheck className="w-3.5 h-3.5" />
                      )}
                      {activeCandidate.status === "Approved"
                        ? "Re-Sync Approval"
                        : "Approve & Induct"}
                    </button>
                  </div>
                </div>

                {activeCandidate.status === "Approved" &&
                  activeCandidate.generatedUsername && (
                    <div className="pt-4 border-t border-void-border space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-mono text-emerald-600 dark:text-emerald-400">
                          Member Activated: @{activeCandidate.generatedUsername} ({activeCandidate.generatedMemberId || "Active"})
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setShowOnboardingTaskForm((prev) => !prev)
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-circuit-green/15 border border-circuit-green/40 text-circuit-green font-mono text-xs font-bold hover:bg-circuit-green/25"
                        >
                          <ClipboardPlus className="w-3.5 h-3.5" />
                          <span>
                            {showOnboardingTaskForm
                              ? "Hide Initial Task Form"
                              : "Assign Initial Task"}
                          </span>
                        </button>
                      </div>

                      {showOnboardingTaskForm && (
                        <form
                          onSubmit={handleAssignInitialTask}
                          className="p-4 rounded-xl bg-void-subtle border border-circuit-green/40 space-y-3"
                        >
                          <div className="font-mono text-[10px] uppercase text-circuit-green font-bold">
                            Quick Onboarding Deliverable -&gt; @{activeCandidate.generatedUsername}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <input
                              type="text"
                              required
                              minLength={3}
                              value={taskTitle}
                              onChange={(e) => setTaskTitle(e.target.value)}
                              placeholder="Initial task title"
                              className="sm:col-span-2 px-3 py-2 rounded-lg bg-void-input border border-void-border text-xs text-ink"
                            />
                            <select
                              value={taskPriority}
                              onChange={(e) =>
                                setTaskPriority(e.target.value as TaskPriority)
                              }
                              className="px-3 py-2 rounded-lg bg-void-input border border-void-border text-xs text-ink font-mono"
                            >
                              <option value="Low">Priority: Low</option>
                              <option value="Medium">Priority: Medium</option>
                              <option value="High">Priority: High</option>
                              <option value="Urgent">Priority: Urgent</option>
                            </select>
                            <input
                              type="date"
                              required
                              value={taskDueDate}
                              onChange={(e) => setTaskDueDate(e.target.value)}
                              className="px-3 py-2 rounded-lg bg-void-input border border-void-border text-xs text-ink font-mono"
                            />
                            <input
                              type="text"
                              value={taskDesc}
                              onChange={(e) => setTaskDesc(e.target.value)}
                              placeholder="Task description / onboarding brief..."
                              className="sm:col-span-2 px-3 py-2 rounded-lg bg-void-input border border-void-border text-xs text-ink"
                            />
                          </div>
                          <div className="flex justify-end">
                            <button
                              type="submit"
                              disabled={assigningTask}
                              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-circuit-green text-white dark:text-[#07090E] text-xs font-mono font-bold uppercase disabled:opacity-50"
                            >
                              <Send className="w-3.5 h-3.5" />
                              <span>
                                {assigningTask
                                  ? "Assigning & Emailing..."
                                  : "Assign & Email Member"}
                              </span>
                            </button>
                          </div>
                        </form>
                      )}
                    </div>
                  )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
