"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ShieldCheck,
  UserCheck,
  Award,
  Layers,
  CheckCircle2,
  FileText,
  Mail,
  BadgeCheck,
  Ban,
  Calendar,
  Upload,
  Download,
  ClipboardList,
  Wallet,
  AlertCircle,
  KeyRound,
  Search,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Eye,
  EyeOff,
  Trash2,
  Pencil,
  X,
  ExternalLink,
} from "lucide-react";
import { buildLinkedInUrlFromCertificate } from "@/lib/linkedin";
import AdminGovernancePanel from "@/components/AdminGovernancePanel";
import InterviewDeskWorkspace from "@/components/InterviewDeskWorkspace";
import LogoutButton from "@/components/LogoutButton";
import TaskBoardWorkspace from "@/components/TaskBoardWorkspace";
import ThemeToggle from "@/components/ThemeToggle";
import type {
  AuditLog,
  AxonEvent,
  BackgroundJob,
  BlogPost,
  ContactInquiry,
  FinanceRecord,
  MembershipApplication,
  OrganizationSettings,
  PortalRole,
  Project,
  RoleHistoryEntry,
  SafeSessionMember,
  SessionUser,
  UserFeaturePermissions,
  VerifiedCertificate,
  Wing,
  WingTask,
} from "@/lib/types";
import {
  canAccessAdmin,
  canApproveApplications,
  canApproveEventsAndContent,
  canCreateEventProposal,
  canEndorseMembers,
  canManageBlogs,
  canManageEvents,
  canManageProjects,
  canOpenInterviewDesk,
  canResetPasswords,
  canUploadCertificateCsv,
  canViewFinanceAndAudit,
  formatRbacLabel,
  isSuperAdmin,
} from "@/lib/rbac";

interface AdminPanelClientProps {
  sessionUser: SessionUser;
  currentMember: SafeSessionMember;
  userPermissions: UserFeaturePermissions;
  organizationSettings: OrganizationSettings;
  initialRoleHistory: RoleHistoryEntry[];
  initialApplications: MembershipApplication[];
  initialCertificates: VerifiedCertificate[];
  initialProjects: Project[];
  initialBlogs: BlogPost[];
  initialEvents: AxonEvent[];
  initialTasks: WingTask[];
  initialFinance: FinanceRecord[];
  initialAuditLogs: AuditLog[];
  initialInquiries: ContactInquiry[];
  initialJobs: BackgroundJob[];
  membersList: SafeSessionMember[];
  assignableTargets: SafeSessionMember[];
  allWings: Wing[];
  scopedWings: Wing[];
}

type AdminTab =
  | "applications"
  | "events"
  | "certificates"
  | "moderation"
  | "tasks"
  | "finance"
  | "endorsements"
  | "users"
  | "wings";

export default function AdminPanelClient({
  sessionUser,
  currentMember,
  userPermissions,
  organizationSettings: initialOrgSettings,
  initialRoleHistory,
  initialApplications,
  initialCertificates,
  initialProjects,
  initialBlogs,
  initialEvents,
  initialTasks,
  initialFinance,
  initialAuditLogs,
  initialInquiries,
  initialJobs,
  membersList: initialMembersList,
  assignableTargets,
  allWings: initialAllWings,
  scopedWings: initialScopedWings,
}: AdminPanelClientProps) {
  const [orgSettings, setOrgSettings] =
    useState<OrganizationSettings>(initialOrgSettings);
  const [roleHistory, setRoleHistory] =
    useState<RoleHistoryEntry[]>(initialRoleHistory);
  const [membersList, setMembersList] =
    useState<SafeSessionMember[]>(initialMembersList);
  const [allWingsState, setAllWingsState] = useState<Wing[]>(initialAllWings);

  const isSuper = isSuperAdmin(sessionUser.rbacRole);
  const canOpenAppsAndInterviews = canOpenInterviewDesk(
    sessionUser.rbacRole,
    userPermissions
  );
  const canApproveApps =
    canOpenAppsAndInterviews ||
    canApproveApplications(sessionUser.rbacRole, userPermissions);
  const canManagePasswords = canResetPasswords(sessionUser.rbacRole);
  const canApproveAll = canApproveEventsAndContent(
    sessionUser.rbacRole,
    userPermissions
  );
  const canManageEventsFlag = canManageEvents(
    sessionUser.rbacRole,
    userPermissions
  );
  const canManageBlogsFlag = canManageBlogs(
    sessionUser.rbacRole,
    userPermissions
  );
  const canManageProjectsFlag = canManageProjects(
    sessionUser.rbacRole,
    userPermissions
  );
  const canManageContentFlag = canManageBlogsFlag || canManageProjectsFlag;
  const canProposeEvent = canCreateEventProposal(
    sessionUser.rbacRole,
    userPermissions
  );
  const canUploadCsv = canUploadCertificateCsv(
    sessionUser.rbacRole,
    sessionUser.wingId,
    userPermissions
  );
  const canSeeFinance = canViewFinanceAndAudit(
    sessionUser.rbacRole,
    userPermissions
  );
  const canAssignTasks = userPermissions.can_assign_tasks;
  const scopedWings = isSuper ? allWingsState : initialScopedWings;
  const allWings = allWingsState;

  const defaultTab: AdminTab =
    sessionUser.rbacRole === "CORE_AUDITOR"
      ? "finance"
      : canOpenAppsAndInterviews
      ? "applications"
      : canUploadCsv
      ? "certificates"
      : canManageEventsFlag
      ? "events"
      : canManageContentFlag
      ? "moderation"
      : canAssignTasks || initialTasks.length > 0
      ? "tasks"
      : canEndorseMembers(sessionUser.rbacRole)
      ? "endorsements"
      : "wings";
  const [activeTab, setActiveTab] = useState<AdminTab>(defaultTab);

  // Applications (debounced search + server-side pagination)
  const [applications, setApplications] =
    useState<MembershipApplication[]>(initialApplications);
  const [appSearch, setAppSearch] = useState("");
  const [debouncedAppSearch, setDebouncedAppSearch] = useState("");
  const [appPage, setAppPage] = useState(1);
  const [appTotalPages, setAppTotalPages] = useState(
    Math.max(1, Math.ceil(initialApplications.length / 8))
  );
  const [appTotal, setAppTotal] = useState(initialApplications.length);
  const [roleChoices, setRoleChoices] = useState<Record<string, PortalRole>>({});
  const [wingChoices, setWingChoices] = useState<Record<string, string>>({});
  const [onboardingNotice, setOnboardingNotice] = useState<string | null>(null);
  const appMountRef = useRef(false);

  // Events
  const [events, setEvents] = useState<AxonEvent[]>(initialEvents);
  const [evtTitle, setEvtTitle] = useState("");
  const [evtCategory, setEvtCategory] =
    useState<AxonEvent["category"]>("Technical Workshop");
  const [evtDate, setEvtDate] = useState("2026-12-10");
  const [evtTime, setEvtTime] = useState("18:00 PKT");
  const [evtLocation, setEvtLocation] = useState(
    "IMAC Hall, UET Lahore & Live Stream"
  );
  const [evtWing, setEvtWing] = useState(
    scopedWings[0]?.id || "technical"
  );
  const [evtPosterImage, setEvtPosterImage] = useState("/assets/poster-launch.png");
  const [evtGalleryUrls, setEvtGalleryUrls] = useState("");
  const [uploadingGallery, setUploadingGallery] = useState(false);
  const [evtExternalUrl, setEvtExternalUrl] = useState("");
  const [evtScheduleInput, setEvtScheduleInput] = useState(
    "18:00 PKT | Opening Briefing & Architecture | " + sessionUser.name
  );
  const [evtSpeakerName, setEvtSpeakerName] = useState(sessionUser.name);
  const [evtSpeakerTitle, setEvtSpeakerTitle] = useState("AXON Directorate");
  const [evtDescription, setEvtDescription] = useState("");
  const [evtCurriculum, setEvtCurriculum] = useState(
    "Session Foundations & Live Walkthrough\nHands-on Implementation & Q&A"
  );
  const [evtRegistrationOpen, setEvtRegistrationOpen] = useState(true);
  const [evtNotice, setEvtNotice] = useState<string | null>(null);
  const [evtError, setEvtError] = useState<string | null>(null);

  // Certificates, Background Jobs & Technical CSV Hub
  const [certificates, setCertificates] =
    useState<VerifiedCertificate[]>(initialCertificates);
  const [jobs, setJobs] = useState<BackgroundJob[]>(initialJobs);
  const [certSearch, setCertSearch] = useState("");
  const [debouncedCertSearch, setDebouncedCertSearch] = useState("");
  const [certPage, setCertPage] = useState(1);
  const [certTotalPages, setCertTotalPages] = useState(
    Math.max(1, Math.ceil(initialCertificates.length / 8))
  );
  const certMountRef = useRef(false);
  const [certRecipient, setCertRecipient] = useState("");
  const [certRecipientEmail, setCertRecipientEmail] = useState("");
  const [certMemberId, setCertMemberId] = useState("");
  const [certCustomCode, setCertCustomCode] = useState("");
  const [certCodePrefix, setCertCodePrefix] = useState<"AXN-CERT" | "AXN-26">(
    "AXN-CERT"
  );
  const [certRole, setCertRole] = useState("");
  const [certType, setCertType] =
    useState<VerifiedCertificate["type"]>("Technical Distinction");
  const [certIssuedSuccess, setCertIssuedSuccess] = useState<string | null>(null);
  const [certIssuedEmailNote, setCertIssuedEmailNote] = useState<string | null>(
    null
  );
  const [csvPaste, setCsvPaste] = useState(
    'recipientName,eventOrRole,issueDate,certCode,type,memberId\n"Bilal Raza","Technical Track Workshop Certificate","2026-11-28","AXN-CERT-9601","Event Attendance",""'
  );
  const [csvUploadStatus, setCsvUploadStatus] = useState<string | null>(null);
  const [csvUploadError, setCsvUploadError] = useState<string | null>(null);

  // Moderation & Finance
  const [projects, setProjects] = useState<Project[]>(initialProjects);
  const [blogs, setBlogs] = useState<BlogPost[]>(initialBlogs);
  const [financeList, setFinanceList] = useState<FinanceRecord[]>(initialFinance);

  // Certificate Inline Editing (SUPER_ADMIN Only)
  const [editingCertCode, setEditingCertCode] = useState<string | null>(null);
  const [editCertRecipient, setEditCertRecipient] = useState("");
  const [editCertRole, setEditCertRole] = useState("");
  const [editCertMemberId, setEditCertMemberId] = useState("");
  const [editCertDate, setEditCertDate] = useState("");
  const [editCertType, setEditCertType] = useState<VerifiedCertificate["type"]>(
    "Technical Distinction"
  );
  const [certEditBusy, setCertEditBusy] = useState(false);
  const [certEditError, setCertEditError] = useState<string | null>(null);

  // Finance Ledger Creation (SUPER_ADMIN Only)
  const [finTitle, setFinTitle] = useState("");
  const [finWing, setFinWing] = useState(allWings[0]?.id || "core");
  const [finCategory, setFinCategory] =
    useState<FinanceRecord["category"]>("Budget Allocation");
  const [finAmountPkr, setFinAmountPkr] = useState("");
  const [finDate, setFinDate] = useState("2026-12-01");
  const [finStatus, setFinStatus] =
    useState<FinanceRecord["status"]>("Pending Audit");
  const [finBusy, setFinBusy] = useState(false);
  const [finNotice, setFinNotice] = useState<string | null>(null);
  const [finError, setFinError] = useState<string | null>(null);
  const [editingFinId, setEditingFinId] = useState<string | null>(null);
  const [editFinTitle, setEditFinTitle] = useState("");
  const [editFinWing, setEditFinWing] = useState("");
  const [editFinCategory, setEditFinCategory] =
    useState<FinanceRecord["category"]>("Budget Allocation");
  const [editFinAmountPkr, setEditFinAmountPkr] = useState("");
  const [editFinDate, setEditFinDate] = useState("");
  const [editFinStatus, setEditFinStatus] =
    useState<FinanceRecord["status"]>("Pending Audit");

  // Password Governance (SUPER_ADMIN Only)
  const [userSearch, setUserSearch] = useState("");
  const [resetUsername, setResetUsername] = useState(
    membersList[0]?.username || "afeef"
  );
  const [newPasswordInput, setNewPasswordInput] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [passwordStatus, setPasswordStatus] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const actionLockRef = useRef(false);

  // Tasks & Endorsements
  const [tasks, setTasks] = useState<WingTask[]>(initialTasks);

  const [endorseTarget, setEndorseTarget] = useState(
    membersList[0]?.username || "afeef"
  );
  const [endorseBadge, setEndorseBadge] = useState("");
  const [endorseNote, setEndorseNote] = useState("");
  const [endorseSuccess, setEndorseSuccess] = useState<string | null>(null);

  // 300ms Debounce for Applications Table
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedAppSearch(appSearch);
      setAppPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [appSearch]);

  useEffect(() => {
    if (!canOpenAppsAndInterviews) return;
    if (!appMountRef.current) {
      appMountRef.current = true;
      return;
    }
    const controller = new AbortController();
    const params = new URLSearchParams({
      q: debouncedAppSearch.trim(),
      page: String(appPage),
      limit: "8",
    });
    fetch(`/api/applications?${params.toString()}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then((res) => res.json())
      .then(
        (data: {
          applications?: MembershipApplication[];
          total?: number;
          totalPages?: number;
        }) => {
          if (Array.isArray(data.applications)) {
            setApplications(data.applications);
            setAppTotal(data.total ?? data.applications.length);
            setAppTotalPages(data.totalPages ?? 1);
          }
        }
      )
      .catch(() => {});
    return () => controller.abort();
  }, [debouncedAppSearch, appPage, canOpenAppsAndInterviews]);

  // 300ms Debounce for Certificates Table
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedCertSearch(certSearch);
      setCertPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [certSearch]);

  useEffect(() => {
    if (!certMountRef.current) {
      certMountRef.current = true;
      return;
    }
    const controller = new AbortController();
    const params = new URLSearchParams({
      q: debouncedCertSearch.trim(),
      page: String(certPage),
      limit: "8",
    });
    fetch(`/api/verify?${params.toString()}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then((res) => res.json())
      .then(
        (data: {
          matches?: VerifiedCertificate[];
          totalPages?: number;
        }) => {
          if (Array.isArray(data.matches)) {
            setCertificates(data.matches);
            setCertTotalPages(data.totalPages ?? 1);
          }
        }
      )
      .catch(() => {});
    return () => controller.abort();
  }, [debouncedCertSearch, certPage]);

  const refreshJobs = async () => {
    try {
      const res = await fetch("/api/jobs?limit=20", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as { jobs?: BackgroundJob[] };
        if (data.jobs) setJobs(data.jobs);
      }
    } catch {
      // ignore
    }
  };

  const handleReviewApp = async (
    id: string,
    decision: "Approved" | "Rejected"
  ) => {
    if (!canApproveApps || actionLockRef.current) return;
    actionLockRef.current = true;
    try {
      const res = await fetch("/api/applications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id,
          decision,
          assignedWing: wingChoices[id],
          assignedRole: roleChoices[id] || "APPROVED_MEMBER",
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          application: MembershipApplication;
          emailStatus?: { sent?: boolean; provider?: string; error?: string };
        };
        if (decision === "Rejected") {
          setApplications((prev) => prev.filter((a) => a.id !== id));
          setOnboardingNotice(
            `Application for ${data.application.name} was rejected and removed from the queue.`
          );
        } else {
          setApplications(
            applications.map((a) => (a.id === id ? data.application : a))
          );
          if (data.application.generatedMemberId) {
            const emailNote = data.emailStatus?.sent
              ? `Welcome email ("Now You Are a Member") sent to ${data.application.email}.`
              : `Welcome email status: ${data.emailStatus?.error || data.emailStatus?.provider || "queued"}.`;
            setOnboardingNotice(
              `Approved ${data.application.name}: Assigned Member ID ${data.application.generatedMemberId}, editorial portfolio /portfolio/${data.application.generatedUsername}. ${emailNote}`
            );
            void refreshJobs();
          }
        }
      }
    } finally {
      actionLockRef.current = false;
    }
  };

  const handleUploadEventGallery = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadingGallery(true);
    setEvtError(null);
    const uploaded: string[] = [];
    try {
      const batch = Array.from(files).slice(0, 12);
      for (const file of batch) {
        const fd = new FormData();
        fd.append("bucket", "event-galleries");
        fd.append("file", file);
        const res = await fetch("/api/upload", {
          method: "POST",
          body: fd,
        });
        const data = (await res.json()) as { url?: string; error?: string };
        if (res.ok && data.url) {
          uploaded.push(data.url);
        } else {
          setEvtError(data.error || `Failed uploading ${file.name}`);
        }
      }
      if (uploaded.length > 0) {
        setEvtGalleryUrls((prev) => {
          const existing = prev
            .split(/[\n,]+/)
            .map((u) => u.trim())
            .filter(Boolean);
          return Array.from(new Set([...existing, ...uploaded])).join("\n");
        });
      }
    } catch {
      setEvtError("Network error uploading event gallery photos.");
    } finally {
      setUploadingGallery(false);
    }
  };

  const handleCreateEventProposal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (actionLockRef.current) return;
    actionLockRef.current = true;
    setEvtNotice(null);
    setEvtError(null);
    const curriculumLines = evtCurriculum
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    const scheduleItems = evtScheduleInput
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .map((line) => {
        const [time = "18:00 PKT", topic = "", speaker = evtSpeakerName] =
          line.split("|").map((p) => p.trim());
        return { time, topic: topic || evtTitle, speaker };
      });

    try {
      const res = await fetch("/api/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: evtTitle,
          category: evtCategory,
          date: evtDate,
          time: evtTime,
          location: evtLocation,
          isVirtual: true,
          wingId: evtWing,
          capacity: 200,
          posterImage: evtPosterImage.trim() || "/assets/poster-launch.png",
          galleryUrls: evtGalleryUrls
            .split(/[\n,]+/)
            .map((u) => u.trim())
            .filter(Boolean),
          externalRegistrationUrl: evtExternalUrl.trim() || undefined,
          schedule: scheduleItems,
          speakerName: evtSpeakerName,
          speakerTitle: evtSpeakerTitle,
          speakerOrg: "AXON IMAC Chapter",
          description: evtDescription,
          curriculum:
            curriculumLines.length > 0
              ? curriculumLines
              : ["Core Workshop Track"],
          registrationOpen: evtRegistrationOpen,
        }),
      });
      const data = (await res.json()) as { event?: AxonEvent; error?: string };
      if (!res.ok || !data.event) {
        setEvtError(data.error || "Unable to submit event proposal.");
        return;
      }
      setEvents([data.event, ...events]);
      setEvtTitle("");
      setEvtDescription("");
      setEvtGalleryUrls("");
      setEvtRegistrationOpen(true);
      setEvtNotice(
        `Event "${data.event.title}" logged as "${data.event.status}". Super Admin approval publishes /events/${data.event.slug} and triggers the live visitor banner.`
      );
    } finally {
      actionLockRef.current = false;
    }
  };

  const handleModerateEvent = async (
    id: string,
    status: "Registrations Open" | "Cancelled" | "Archived" | "Rejected"
  ) => {
    const res = await fetch(`/api/events/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      const data = (await res.json()) as { event: AxonEvent };
      setEvents(events.map((evt) => (evt.id === id ? data.event : evt)));
      window.dispatchEvent(new Event("axon-events-changed"));
      void refreshJobs();
    }
  };

  const handleToggleEventRegistration = async (evt: AxonEvent) => {
    const currentlyOpen = evt.registrationOpen !== false;
    const res = await fetch(`/api/events/${encodeURIComponent(evt.id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ registrationOpen: !currentlyOpen }),
    });
    if (res.ok) {
      const data = (await res.json()) as { event: AxonEvent };
      setEvents(events.map((row) => (row.id === evt.id ? data.event : row)));
      window.dispatchEvent(new Event("axon-events-changed"));
    }
  };

  const startCertEdit = (cert: VerifiedCertificate) => {
    setEditingCertCode(cert.certCode);
    setEditCertRecipient(cert.recipientName);
    setEditCertRole(cert.eventOrRole);
    setEditCertMemberId(cert.memberId || "");
    setEditCertDate(cert.issueDate);
    setEditCertType(cert.type);
    setCertEditError(null);
  };

  const handleSaveCertificateEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      sessionUser.rbacRole !== "SUPER_ADMIN" ||
      !editingCertCode ||
      actionLockRef.current
    ) {
      return;
    }
    actionLockRef.current = true;
    setCertEditBusy(true);
    setCertEditError(null);
    try {
      const res = await fetch("/api/certificates", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          certCode: editingCertCode,
          recipientName: editCertRecipient.trim(),
          eventOrRole: editCertRole.trim(),
          memberId: editCertMemberId.trim(),
          issueDate: editCertDate.trim(),
          type: editCertType,
        }),
      });
      const data = (await res.json()) as {
        certificate?: VerifiedCertificate;
        error?: string;
      };
      if (!res.ok || !data.certificate) {
        setCertEditError(data.error || "Failed to update certificate metadata.");
        return;
      }
      setCertificates(
        certificates.map((c) =>
          c.certCode === editingCertCode ? data.certificate! : c
        )
      );
      setEditingCertCode(null);
    } finally {
      setCertEditBusy(false);
      actionLockRef.current = false;
    }
  };

  const handleCreateFinanceRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sessionUser.rbacRole !== "SUPER_ADMIN" || actionLockRef.current) return;
    actionLockRef.current = true;
    setFinBusy(true);
    setFinNotice(null);
    setFinError(null);
    try {
      const res = await fetch("/api/finance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: finTitle.trim(),
          wingId: finWing,
          category: finCategory,
          amountPkr: Number(finAmountPkr),
          status: finStatus,
          date: finDate.trim() || undefined,
        }),
      });
      const data = (await res.json()) as {
        record?: FinanceRecord;
        error?: string;
      };
      if (!res.ok || !data.record) {
        setFinError(data.error || "Failed to record ledger entry.");
        return;
      }
      setFinanceList([data.record, ...financeList]);
      setFinTitle("");
      setFinAmountPkr("");
      setFinNotice(`Recorded immutable finance entry "${data.record.title}".`);
    } finally {
      setFinBusy(false);
      actionLockRef.current = false;
    }
  };

  const handleIssueCertificate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!certRecipient.trim() || !certRole.trim() || actionLockRef.current)
      return;
    actionLockRef.current = true;
    setCertIssuedSuccess(null);
    setCertIssuedEmailNote(null);
    try {
      const res = await fetch("/api/certificates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recipientName: certRecipient,
          recipientEmail: certRecipientEmail.trim() || undefined,
          memberId: certMemberId.trim() || undefined,
          certCode: certCustomCode.trim() || undefined,
          codePrefix: certCodePrefix,
          eventOrRole: certRole,
          type: certType,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          certificate: VerifiedCertificate;
          emailStatus?: { sent?: boolean; provider?: string; error?: string };
        };
        setCertificates([data.certificate, ...certificates]);
        setCertIssuedSuccess(data.certificate.certCode);
        if (data.emailStatus) {
          setCertIssuedEmailNote(
            data.emailStatus.sent
              ? "Confirmation & 1-click Add to LinkedIn email sent."
              : `Email status: ${data.emailStatus.error || data.emailStatus.provider || "not configured"}.`
          );
        }
        setCertRecipient("");
        setCertRecipientEmail("");
        setCertMemberId("");
        setCertCustomCode("");
        setCertRole("");
      }
    } finally {
      actionLockRef.current = false;
    }
  };

  const handleCsvFileUpload = async (file: File | undefined) => {
    if (!file) return;
    setCsvUploadError(null);
    setCsvUploadStatus(null);
    const formData = new FormData();
    formData.append("file", file);
    const res = await fetch("/api/certificates/csv", {
      method: "POST",
      body: formData,
    });
    const data = (await res.json()) as {
      queued?: boolean;
      count?: number;
      job?: BackgroundJob;
      message?: string;
      error?: string;
    };
    if (!res.ok) {
      setCsvUploadError(data.error || "Failed to process CSV upload.");
      return;
    }
    if (data.job) {
      setJobs((prev) => [data.job!, ...prev]);
    }
    setCsvUploadStatus(
      data.message ||
        `Queued ${data.count} verified certificates in background worker.`
    );
    window.setTimeout(() => {
      void refreshJobs();
      setCertPage(1);
    }, 350);
  };

  const handleCsvPasteUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (actionLockRef.current) return;
    actionLockRef.current = true;
    setCsvUploadError(null);
    setCsvUploadStatus(null);
    try {
      const res = await fetch("/api/certificates/csv", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ csvText: csvPaste }),
      });
      const data = (await res.json()) as {
        queued?: boolean;
        count?: number;
        job?: BackgroundJob;
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        setCsvUploadError(data.error || "Failed to parse pasted CSV rows.");
        return;
      }
      if (data.job) {
        setJobs((prev) => [data.job!, ...prev]);
      }
      setCsvUploadStatus(
        data.message ||
          `Queued ${data.count} certificate records into background worker.`
      );
      window.setTimeout(() => {
        void refreshJobs();
        setCertPage(1);
      }, 350);
    } finally {
      actionLockRef.current = false;
    }
  };

  const handleResetUserPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManagePasswords || actionLockRef.current) return;
    actionLockRef.current = true;
    setPasswordStatus(null);
    setPasswordError(null);

    try {
      const res = await fetch("/api/admin/users/password", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: resetUsername,
          newPassword: newPasswordInput,
        }),
      });
      const data = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) {
        setPasswordError(data.error || "Unable to update user password.");
        return;
      }
      setPasswordStatus(
        data.message || `Password reset completed for @${resetUsername}.`
      );
      setNewPasswordInput("");
    } catch {
      setPasswordError("Network error while resetting password.");
    } finally {
      actionLockRef.current = false;
    }
  };

  const handleModerateFinance = async (
    id: string,
    status: FinanceRecord["status"]
  ) => {
    if (sessionUser.rbacRole !== "SUPER_ADMIN") return;
    const res = await fetch("/api/finance", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status }),
    });
    if (res.ok) {
      const data = (await res.json()) as { record: FinanceRecord };
      setFinanceList((prev) =>
        prev.map((item) => (item.id === id ? data.record : item))
      );
    }
  };

  const startEditFinance = (rec: FinanceRecord) => {
    setEditingFinId(rec.id);
    setEditFinTitle(rec.title);
    setEditFinWing(rec.wingId);
    setEditFinCategory(rec.category);
    setEditFinAmountPkr(String(rec.amountPkr));
    setEditFinDate(rec.date);
    setEditFinStatus(rec.status);
    setFinError(null);
    setFinNotice(null);
  };

  const handleSaveFinanceEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sessionUser.rbacRole !== "SUPER_ADMIN" || !editingFinId) return;
    setFinBusy(true);
    setFinError(null);
    try {
      const res = await fetch("/api/finance", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingFinId,
          title: editFinTitle.trim(),
          wingId: editFinWing,
          category: editFinCategory,
          amountPkr: Number(editFinAmountPkr),
          date: editFinDate.trim(),
          status: editFinStatus,
        }),
      });
      const data = (await res.json()) as {
        record?: FinanceRecord;
        error?: string;
      };
      if (!res.ok || !data.record) {
        setFinError(data.error || "Failed to update finance entry.");
        return;
      }
      setFinanceList((prev) =>
        prev.map((item) => (item.id === editingFinId ? data.record! : item))
      );
      setEditingFinId(null);
      setFinNotice(`Updated finance record "${data.record.title}".`);
    } finally {
      setFinBusy(false);
    }
  };

  const handleDeleteFinance = async (rec: FinanceRecord) => {
    if (sessionUser.rbacRole !== "SUPER_ADMIN") return;
    if (!window.confirm(`Delete finance entry "${rec.title}" (PKR ${rec.amountPkr.toLocaleString()})?`)) {
      return;
    }
    setFinBusy(true);
    setFinError(null);
    try {
      const res = await fetch(`/api/finance?id=${encodeURIComponent(rec.id)}`, {
        method: "DELETE",
      });
      const data = (await res.json()) as { deleted?: boolean; error?: string };
      if (!res.ok || !data.deleted) {
        setFinError(data.error || "Failed to delete finance record.");
        return;
      }
      setFinanceList((prev) => prev.filter((item) => item.id !== rec.id));
      setFinNotice(`Deleted finance entry "${rec.title}".`);
    } finally {
      setFinBusy(false);
    }
  };

  const handleToggleCertificate = async (certCode: string) => {
    const res = await fetch("/api/certificates", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ certCode }),
    });
    if (res.ok) {
      const data = (await res.json()) as { certificate: VerifiedCertificate };
      setCertificates(
        certificates.map((c) =>
          c.certCode === certCode ? data.certificate : c
        )
      );
    }
  };

  const handleModerateProject = async (
    id: string,
    status: Project["status"]
  ) => {
    const res = await fetch("/api/projects", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status }),
    });
    if (res.ok) {
      const data = await res.json();
      setProjects(projects.map((p) => (p.id === id ? data.project : p)));
    }
  };

  const handleModerateBlog = async (
    id: string,
    status: BlogPost["status"]
  ) => {
    const res = await fetch("/api/blogs", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status }),
    });
    if (res.ok) {
      const data = await res.json();
      setBlogs(blogs.map((b) => (b.id === id ? data.blog : b)));
    }
  };

  const handleAwardEndorsement = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/endorsements", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        recipientUsername: endorseTarget,
        badgeTitle: endorseBadge,
        note: endorseNote,
      }),
    });
    if (res.ok) {
      setEndorseSuccess(
        `Endorsement badge "${endorseBadge}" awarded to /portfolio/${endorseTarget}.`
      );
      setEndorseBadge("");
      setEndorseNote("");
    }
  };

  const availableTabs: Array<{
    id: AdminTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    ...(canOpenAppsAndInterviews
      ? [
          {
            id: "applications" as const,
            label: `Applications & Interviews (${applications.filter((a) => a.status === "Pending").length})`,
            icon: UserCheck,
          },
        ]
      : []),
    ...(sessionUser.rbacRole !== "CORE_AUDITOR" && canManageEventsFlag
      ? [
          {
            id: "events" as const,
            label: `Events (${events.filter((e) => e.status === "Pending Approval").length} pending)`,
            icon: Calendar,
          },
        ]
      : []),
    ...(canUploadCsv
      ? [
          {
            id: "certificates" as const,
            label: "Certificate & CSV Hub",
            icon: Award,
          },
        ]
      : []),
    ...(sessionUser.rbacRole !== "CORE_AUDITOR" && canManageContentFlag
      ? [
          {
            id: "moderation" as const,
            label: "Content Review",
            icon: FileText,
          },
        ]
      : []),
    ...(sessionUser.rbacRole !== "CORE_AUDITOR" &&
    (canAssignTasks || tasks.length > 0)
      ? [
          {
            id: "tasks" as const,
            label: canAssignTasks ? `Task Board (${tasks.length})` : "My Tasks",
            icon: ClipboardList,
          },
        ]
      : []),
    ...(canSeeFinance
      ? [
          {
            id: "finance" as const,
            label: "Finance & Audit Logs",
            icon: Wallet,
          },
        ]
      : []),
    ...(canEndorseMembers(sessionUser.rbacRole)
      ? [
          {
            id: "endorsements" as const,
            label: "Endorsements & Inquiries",
            icon: BadgeCheck,
          },
        ]
      : []),
    ...(canManagePasswords
      ? [
          {
            id: "users" as const,
            label: `Users, Roles & Toggles (${membersList.length})`,
            icon: KeyRound,
          },
        ]
      : []),
    {
      id: "wings" as const,
      label: isSuper ? "Hierarchy, Titles & Wings" : "Governance Hierarchy",
      icon: Layers,
    },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 font-mono text-xs">
      {/* Top Banner */}
      <div className="border-b border-void-border pb-6 mb-8 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-cyan-axon text-[11px] mb-1">
            <span className="w-2 h-2 rounded-full bg-circuit-green"></span>
            <span>
              INTERNAL PORTAL //{" "}
              {formatRbacLabel(sessionUser.rbacRole, orgSettings).toUpperCase()}
            </span>
          </div>
          <h1 className="font-serif text-2xl sm:text-3xl font-bold text-ink font-sans">
            Executive Council &amp; Wing Portal
          </h1>
          <p className="text-ink-muted text-xs mt-0.5">
            Signed in as{" "}
            <strong className="text-ink">{sessionUser.name}</strong> (
            {sessionUser.memberId}) — Scope:{" "}
            <span className="text-cyan-axon">
              {isSuper
                ? `Full Organization (${allWings.length} Directorates)`
                : sessionUser.rbacRole === "CORE_LEAD"
                ? `Core Lead (Allotted Directors: ${scopedWings.map((w) => w.lead).join(", ")})`
                : sessionUser.rbacRole === "CORE_AUDITOR"
                ? "Independent Audit Line (Budgets, Sponsorships & Logs)"
                : sessionUser.rbacRole === "ADVISOR"
                ? "Faculty Patron Overview"
                : canAssignTasks
                ? `${sessionUser.wing} Directorate (${assignableTargets.length} team)`
                : `${sessionUser.wing} Directorate`}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <ThemeToggle compact />
          <Link
            href="/dashboard"
            className="px-4 py-2 bg-void-subtle border border-void-border hover:border-cyan-axon text-ink rounded"
          >
            Member Workspace
          </Link>
          <Link
            href="/verify"
            className="px-4 py-2 bg-void-card border border-void-border hover:border-cyan-axon text-ink rounded flex items-center gap-1.5 transition-colors"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-cyan-axon" />
            <span>Public Verifier</span>
          </Link>
          <LogoutButton />
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-void-border mb-8 overflow-x-auto">
        {availableTabs.map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-3 border-b-2 font-medium flex items-center gap-2 whitespace-nowrap transition-colors ${
                activeTab === tab.id
                  ? "border-cyan-axon text-cyan-axon"
                  : "border-transparent text-ink-muted hover:text-ink"
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab: Applications & Unified Interview Desk */}
      {activeTab === "applications" && canOpenAppsAndInterviews && (
        <div className="space-y-8">
          <InterviewDeskWorkspace
            currentUser={currentMember}
            initialApplications={applications}
            wings={allWings}
            onApplicationUpdated={(updated) =>
              setApplications((prev) =>
                prev.map((a) => (a.id === updated.id ? updated : a))
              )
            }
            onApplicationRemoved={(removedId) =>
              setApplications((prev) => prev.filter((a) => a.id !== removedId))
            }
            onApplicationsReplaced={setApplications}
            onTaskCreated={(newTask) => setTasks((prev) => [newTask, ...prev])}
          />

          <div className="pt-4 border-t border-void-border space-y-4">
            <div className="font-mono text-[11px] uppercase tracking-wider text-ink-muted">
              Quick Ledger Table // Induction Applications
            </div>

          {onboardingNotice && (
            <div className="p-4 rounded-lg bg-circuit-green/10 border border-circuit-green/40 text-circuit-green flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{onboardingNotice}</span>
            </div>
          )}

          {/* Debounced Search Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative min-w-[260px]">
              <input
                aria-label="Search applications"
                type="search"
                value={appSearch}
                onChange={(e) => setAppSearch(e.target.value)}
                placeholder="Search name, email, roll no, university..."
                className="w-full bg-void-card border border-void-border rounded px-3 py-2 pl-8 text-xs text-ink placeholder-slate-500 focus:outline-none focus:border-cyan-axon"
              />
              <Search className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-2.5" />
            </div>
            <div className="text-[11px] text-ink-muted">
              Showing {applications.length} of {appTotal} applications • Page {appPage} / {appTotalPages}
            </div>
          </div>

          <div className="overflow-x-auto border border-void-border rounded-xl">
            <table className="w-full text-left bg-void-card border-collapse">
              <thead>
                <tr className="border-b border-void-border bg-void-subtle text-ink-muted text-[11px] uppercase">
                  <th className="p-4">Candidate</th>
                  <th className="p-4">University / Roll No.</th>
                  <th className="p-4">Wing Assignment</th>
                  <th className="p-4">Role Assignment</th>
                  <th className="p-4">Status</th>
                  <th className="p-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-void-border text-xs">
                {applications.map((app) => (
                  <tr key={app.id} className="hover:bg-void-subtle/50">
                    <td className="p-4">
                      <div className="font-semibold text-ink font-sans">
                        {app.name}
                      </div>
                      <div className="text-[11px] text-ink-muted">
                        {app.email}
                      </div>
                    </td>
                    <td className="p-4 text-slate-700 dark:text-slate-300 font-sans">
                      <div>{app.university}</div>
                      {(app.rollNumber || app.department) && (
                        <div className="text-[10px] font-mono text-ink-muted mt-0.5">
                          {[app.rollNumber, app.department].filter(Boolean).join(" • ")}
                        </div>
                      )}
                    </td>
                    <td className="p-4">
                      {app.status === "Pending" && canApproveApps ? (
                        <select
                          aria-label="Assign wing"
                          value={wingChoices[app.id] || app.preferredWing}
                          onChange={(e) =>
                            setWingChoices({
                              ...wingChoices,
                              [app.id]: e.target.value,
                            })
                          }
                          className="bg-void-400 border border-void-border rounded px-2 py-1 text-cyan-axon text-[11px]"
                        >
                          {allWings.map((w) => (
                            <option key={w.id} value={w.id}>
                              {w.name}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="px-2 py-0.5 rounded bg-void-subtle border border-void-border text-cyan-axon text-[10px]">
                          {app.preferredWing}
                        </span>
                      )}
                    </td>
                    <td className="p-4">
                      {app.status === "Pending" && canApproveApps ? (
                        <select
                          aria-label="Assign role"
                          value={roleChoices[app.id] || "APPROVED_MEMBER"}
                          onChange={(e) =>
                            setRoleChoices({
                              ...roleChoices,
                              [app.id]: e.target.value as PortalRole,
                            })
                          }
                          className="bg-void-400 border border-void-border rounded px-2 py-1 text-ink text-[11px]"
                        >
                          <option value="APPROVED_MEMBER">Approved Member</option>
                          <option value="CO_DIRECTOR">Co-Director</option>
                          <option value="DIRECTOR">Director</option>
                          <option value="CORE_LEAD">Core Team Lead</option>
                          <option value="CORE_AUDITOR">Core Auditor</option>
                          <option value="ADVISOR">Advisor</option>
                          <option value="SUPER_ADMIN">Super Admin</option>
                        </select>
                      ) : (
                        <span className="text-slate-700 dark:text-slate-300 text-[11px]">
                          {app.roleType}
                        </span>
                      )}
                    </td>
                    <td className="p-4">
                      {app.status === "Approved" ? (
                        <div className="space-y-0.5">
                          <span className="px-2 py-0.5 rounded bg-circuit-green/20 text-circuit-green font-bold text-[10px]">
                            APPROVED
                          </span>
                          <div className="text-[10px] text-ink">
                            {app.generatedMemberId}
                          </div>
                        </div>
                      ) : app.status === "Rejected" ? (
                        <span className="px-2 py-0.5 rounded bg-red-500/20 text-red-500 font-bold text-[10px]">
                          REJECTED
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-600 dark:text-amber-400 font-bold text-[10px]">
                          PENDING
                        </span>
                      )}
                    </td>
                    <td className="p-4 text-right">
                      {app.status === "Pending" && canApproveApps ? (
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => handleReviewApp(app.id, "Approved")}
                            className="px-3 py-1.5 bg-circuit-green text-white dark:text-[#07090E] font-bold uppercase rounded text-[10px]"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => handleReviewApp(app.id, "Rejected")}
                            className="px-3 py-1.5 bg-void-subtle border border-void-border text-ink-muted hover:text-red-500 rounded text-[10px]"
                          >
                            Reject
                          </button>
                        </div>
                      ) : app.status === "Pending" ? (
                        <span className="text-ink-muted text-[10px]">
                          Super Admin Only
                        </span>
                      ) : (
                        <span className="text-ink-muted text-[11px]">
                          Processed
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {appTotalPages > 1 && (
            <div className="flex items-center justify-between text-xs pt-2">
              <button
                type="button"
                disabled={appPage <= 1}
                onClick={() => setAppPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-void-border text-ink disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Prev</span>
              </button>
              <span className="text-ink-muted">
                Page {appPage} of {appTotalPages}
              </span>
              <button
                type="button"
                disabled={appPage >= appTotalPages}
                onClick={() => setAppPage((p) => Math.min(appTotalPages, p + 1))}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-void-border text-ink disabled:opacity-40"
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          </div>
        </div>
      )}

      {/* Tab: Events Workflow */}
      {activeTab === "events" && (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-8">
          {canProposeEvent && (
            <form
              onSubmit={handleCreateEventProposal}
              className="lg:col-span-2 p-6 rounded-xl bg-void-card border border-void-border space-y-4 h-fit"
            >
              <h2 className="font-serif text-xl font-bold text-ink font-sans">
                Submit Event Proposal
              </h2>
              <p className="text-ink-muted text-xs">
                Core Team proposals enter{" "}
                <strong className="text-amber-600 dark:text-amber-400">Pending Approval</strong> and
                go live after Super Admin confirmation.
              </p>

              {evtError && (
                <div className="p-3 rounded bg-red-500/10 border border-red-500/40 text-red-500 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{evtError}</span>
                </div>
              )}
              {evtNotice && (
                <div className="p-3 rounded bg-circuit-green/10 border border-circuit-green/40 text-circuit-green">
                  {evtNotice}
                </div>
              )}

              <div>
                <label className="block text-slate-700 dark:text-slate-300 mb-1 uppercase text-[10px]">
                  Event Title *
                </label>
                <input
                  type="text"
                  required
                  value={evtTitle}
                  onChange={(e) => setEvtTitle(e.target.value)}
                  className="w-full bg-void-400 border border-void-border rounded px-3 py-2 text-ink"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1 uppercase text-[10px]">
                    Wing
                  </label>
                  <select
                    value={evtWing}
                    onChange={(e) => setEvtWing(e.target.value)}
                    className="w-full bg-void-400 border border-void-border rounded px-3 py-2 text-ink"
                  >
                    {scopedWings.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1 uppercase text-[10px]">
                    Category
                  </label>
                  <select
                    value={evtCategory}
                    onChange={(e) =>
                      setEvtCategory(e.target.value as AxonEvent["category"])
                    }
                    className="w-full bg-void-400 border border-void-border rounded px-3 py-2 text-ink"
                  >
                    <option value="Technical Workshop">Technical Workshop</option>
                    <option value="Bootcamp">Bootcamp</option>
                    <option value="Webinar">Webinar</option>
                    <option value="Symposium">Symposium</option>
                    <option value="Launch Event">Launch Event</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1 uppercase text-[10px]">
                    Date (YYYY-MM-DD)
                  </label>
                  <input
                    type="text"
                    required
                    value={evtDate}
                    onChange={(e) => setEvtDate(e.target.value)}
                    className="w-full bg-void-400 border border-void-border rounded px-3 py-2 text-ink"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1 uppercase text-[10px]">
                    Time
                  </label>
                  <input
                    type="text"
                    required
                    value={evtTime}
                    onChange={(e) => setEvtTime(e.target.value)}
                    className="w-full bg-void-400 border border-void-border rounded px-3 py-2 text-ink"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-700 dark:text-slate-300 mb-1 uppercase text-[10px]">
                  Location
                </label>
                <input
                  type="text"
                  required
                  value={evtLocation}
                  onChange={(e) => setEvtLocation(e.target.value)}
                  className="w-full bg-void-400 border border-void-border rounded px-3 py-2 text-ink"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1 uppercase text-[10px]">
                    Speaker Name
                  </label>
                  <input
                    type="text"
                    required
                    value={evtSpeakerName}
                    onChange={(e) => setEvtSpeakerName(e.target.value)}
                    className="w-full bg-void-400 border border-void-border rounded px-3 py-2 text-ink"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1 uppercase text-[10px]">
                    Speaker Title
                  </label>
                  <input
                    type="text"
                    required
                    value={evtSpeakerTitle}
                    onChange={(e) => setEvtSpeakerTitle(e.target.value)}
                    className="w-full bg-void-400 border border-void-border rounded px-3 py-2 text-ink"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-700 dark:text-slate-300 mb-1 uppercase text-[10px]">
                  Description (min 15 chars) *
                </label>
                <textarea
                  rows={3}
                  required
                  value={evtDescription}
                  onChange={(e) => setEvtDescription(e.target.value)}
                  className="w-full bg-void-400 border border-void-border rounded px-3 py-2 text-ink font-sans"
                />
              </div>

              <div>
                <label className="block text-slate-700 dark:text-slate-300 mb-1 uppercase text-[10px]">
                  Official Registration / Joining Link (Optional)
                </label>
                <input
                  type="url"
                  value={evtExternalUrl}
                  onChange={(e) => setEvtExternalUrl(e.target.value)}
                  placeholder="https://meet.askme.pk/session"
                  className="w-full bg-void-400 border border-void-border rounded px-3 py-2 text-ink"
                />
              </div>

              <div>
                <label className="block text-slate-700 dark:text-slate-300 mb-1 uppercase text-[10px]">
                  Event Poster Asset
                </label>
                <select
                  value={evtPosterImage}
                  onChange={(e) => setEvtPosterImage(e.target.value)}
                  className="w-full bg-void-400 border border-void-border rounded px-3 py-2 text-ink"
                >
                  <option value="/assets/poster-launch.png">Launch Symposium Plate</option>
                  <option value="/assets/poster-systems.png">Distributed Systems Plate</option>
                  <option value="/assets/poster-design.png">Design Systems Plate</option>
                  <option value="/assets/poster-hardware.png">Hardware / RTL Plate</option>
                </select>
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-slate-700 dark:text-slate-300 uppercase text-[10px]">
                    Event Photo Gallery (Upload Images or Paste URLs)
                  </label>
                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-cyan-axon/15 border border-cyan-axon/40 text-cyan-axon text-[10px] font-bold cursor-pointer hover:bg-cyan-axon/25">
                    <Upload className="w-3 h-3" />
                    <span>{uploadingGallery ? "Uploading..." : "Upload Photos"}</span>
                    <input
                      type="file"
                      multiple
                      accept="image/png,image/jpeg,image/webp"
                      className="sr-only"
                      disabled={uploadingGallery}
                      onChange={(e) => {
                        void handleUploadEventGallery(e.target.files);
                        e.target.value = "";
                      }}
                    />
                  </label>
                </div>
                <textarea
                  rows={2}
                  value={evtGalleryUrls}
                  onChange={(e) => setEvtGalleryUrls(e.target.value)}
                  placeholder="https://... (comma or newline separated)"
                  className="w-full bg-void-400 border border-void-border rounded px-3 py-2 text-ink"
                />
                {evtGalleryUrls.trim() && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {evtGalleryUrls
                      .split(/[\n,]+/)
                      .map((u) => u.trim())
                      .filter(Boolean)
                      .map((url) => (
                        <div
                          key={url}
                          className="relative w-14 h-14 rounded border border-void-border overflow-hidden bg-void-subtle group"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={url}
                            alt="Gallery preview"
                            className="w-full h-full object-cover"
                          />
                          <button
                            type="button"
                            aria-label="Remove photo"
                            onClick={() =>
                              setEvtGalleryUrls((prev) =>
                                prev
                                  .split(/[\n,]+/)
                                  .map((item) => item.trim())
                                  .filter((item) => item && item !== url)
                                  .join("\n")
                              )
                            }
                            className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-black/80 text-white flex items-center justify-center opacity-80 hover:opacity-100"
                          >
                            <X className="w-2.5 h-2.5" />
                          </button>
                        </div>
                      ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-slate-700 dark:text-slate-300 mb-1 uppercase text-[10px]">
                  Event Schedule (Time | Topic | Speaker per line)
                </label>
                <textarea
                  rows={2}
                  value={evtScheduleInput}
                  onChange={(e) => setEvtScheduleInput(e.target.value)}
                  className="w-full bg-void-400 border border-void-border rounded px-3 py-2 text-ink"
                />
              </div>

              <div>
                <label className="block text-slate-700 dark:text-slate-300 mb-1 uppercase text-[10px]">
                  Syllabus Topics (one per line)
                </label>
                <textarea
                  rows={2}
                  value={evtCurriculum}
                  onChange={(e) => setEvtCurriculum(e.target.value)}
                  className="w-full bg-void-400 border border-void-border rounded px-3 py-2 text-ink"
                />
              </div>

              <label className="flex items-center gap-2.5 p-2.5 rounded bg-void-400 border border-void-border cursor-pointer">
                <input
                  type="checkbox"
                  checked={evtRegistrationOpen}
                  onChange={(e) => setEvtRegistrationOpen(e.target.checked)}
                  className="accent-cyan-axon"
                />
                <span className="text-ink text-[11px]">
                  Open Registrations Upon Approval (uncheck to show &ldquo;Registrations Closed&rdquo;)
                </span>
              </label>

              <button
                type="submit"
                className="w-full py-2.5 bg-cyan-axon text-white dark:text-[#07090E] font-bold uppercase rounded hover:opacity-90"
              >
                Submit Proposal (Pending Approval)
              </button>
            </form>
          )}

          <div
            className={`${canProposeEvent ? "lg:col-span-3" : "lg:col-span-5"} space-y-3`}
          >
            <div className="text-ink font-semibold uppercase text-[11px]">
              Events &amp; Proposals ({events.length})
            </div>
            {events.map((evt) => {
              const isRegOpen = evt.registrationOpen !== false;
              return (
                <div
                  key={evt.id}
                  className="p-4 rounded-xl bg-void-card border border-void-border flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <span
                        className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                          evt.status === "Pending Approval"
                            ? "bg-amber-500/20 text-amber-600 dark:text-amber-400"
                            : evt.status === "Rejected" || evt.status === "Cancelled"
                            ? "bg-red-500/20 text-red-500"
                            : "bg-circuit-green/20 text-circuit-green"
                        }`}
                      >
                        {evt.status.toUpperCase()}
                      </span>
                      {!isRegOpen && (
                        <span className="px-2 py-0.5 rounded font-bold text-[10px] bg-red-500/15 text-red-500 border border-red-500/30">
                          REGISTRATIONS CLOSED
                        </span>
                      )}
                      <span className="text-ink-muted">{evt.date}</span>
                      <span className="text-cyan-axon">({evt.wingId})</span>
                    </div>
                    <div className="font-serif text-base font-bold text-ink font-sans">
                      {evt.title}
                    </div>
                    <div className="text-[11px] text-ink-muted">
                      Proposed by {evt.submittedBy} • {evt.attendeeCount} attendees
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {canManageEventsFlag &&
                      evt.status !== "Rejected" &&
                      evt.status !== "Archived" && (
                        <button
                          type="button"
                          onClick={() => handleToggleEventRegistration(evt)}
                          className={`px-3 py-1.5 rounded text-[10px] uppercase font-bold border transition-colors ${
                            isRegOpen
                              ? "bg-void-subtle border-amber-500/40 text-amber-500 hover:bg-amber-500/10"
                              : "bg-circuit-green/15 border-circuit-green/40 text-circuit-green hover:bg-circuit-green/25"
                          }`}
                        >
                          {isRegOpen ? "Close Registration" : "Open Registration"}
                        </button>
                      )}
                    {canApproveAll && evt.status === "Pending Approval" && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            handleModerateEvent(evt.id, "Registrations Open")
                          }
                          className="px-3 py-1.5 bg-circuit-green text-white dark:text-[#07090E] font-bold uppercase rounded text-[10px]"
                        >
                          Approve &amp; Publish
                        </button>
                        <button
                          type="button"
                          onClick={() => handleModerateEvent(evt.id, "Rejected")}
                          className="px-3 py-1.5 bg-void-subtle border border-void-border text-red-500 rounded text-[10px]"
                        >
                          Reject
                        </button>
                      </>
                    )}
                    {canApproveAll &&
                      evt.status !== "Pending Approval" &&
                      evt.status !== "Archived" && (
                        <>
                          {evt.status !== "Cancelled" && (
                            <button
                              type="button"
                              onClick={() =>
                                handleModerateEvent(evt.id, "Cancelled")
                              }
                              className="px-3 py-1.5 bg-void-subtle border border-void-border text-amber-500 hover:border-amber-500 rounded text-[10px] uppercase font-bold"
                            >
                              Cancel
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleModerateEvent(evt.id, "Archived")}
                            className="px-3 py-1.5 bg-void-subtle border border-void-border text-slate-600 dark:text-slate-300 hover:border-cyan-axon rounded text-[10px] uppercase font-bold"
                          >
                            Archive
                          </button>
                        </>
                      )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Tab: Certificate & CSV Hub (Technical Wing + Super Admin) */}
      {activeTab === "certificates" && canUploadCsv && (
        <div className="space-y-8">
          {/* Bulk CSV Uploader */}
          <div className="p-6 rounded-xl bg-void-card border border-cyan-axon/40 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-void-border pb-4">
              <div>
                <h2 className="font-serif text-xl font-bold text-ink font-sans">
                  Technical Wing — Bulk CSV Certificate Uploader
                </h2>
                <p className="text-ink-muted text-xs">
                  Download the template CSV, populate attendee names &amp; serial IDs,
                  and bulk publish into the{" "}
                  <code className="text-cyan-axon">/verify</code> database.
                </p>
              </div>
              <a
                href="/api/certificates/csv"
                className="px-4 py-2 bg-void-subtle border border-cyan-axon text-cyan-axon hover:bg-cyan-axon hover:text-white dark:hover:text-[#07090E] rounded font-bold uppercase flex items-center gap-2 shrink-0 transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>Download CSV Template</span>
              </a>
            </div>

            {csvUploadError && (
              <div className="p-3 rounded bg-red-500/10 border border-red-500/40 text-red-500 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{csvUploadError}</span>
              </div>
            )}
            {csvUploadStatus && (
              <div className="p-3 rounded bg-circuit-green/10 border border-circuit-green/40 text-circuit-green flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{csvUploadStatus}</span>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div>
                <label className="block text-slate-700 dark:text-slate-300 mb-2 uppercase text-[11px]">
                  Upload Filled CSV File
                </label>
                <label className="flex items-center justify-center gap-2 p-6 border-2 border-dashed border-void-border hover:border-cyan-axon rounded-lg bg-void-subtle cursor-pointer text-ink transition-colors">
                  <Upload className="w-5 h-5 text-cyan-axon" />
                  <span>Select .csv Certificate Sheet to Import</span>
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    className="hidden"
                    onChange={(e) => handleCsvFileUpload(e.target.files?.[0])}
                  />
                </label>
              </div>

              <form onSubmit={handleCsvPasteUpload} className="space-y-2">
                <label className="block text-slate-700 dark:text-slate-300 uppercase text-[11px]">
                  Or Paste CSV Rows Directly
                </label>
                <textarea
                  rows={4}
                  value={csvPaste}
                  onChange={(e) => setCsvPaste(e.target.value)}
                  className="w-full bg-void-400 border border-void-border rounded px-3 py-2 text-ink text-[11px] font-mono"
                />
                <button
                  type="submit"
                  className="px-4 py-2 bg-cyan-axon text-white dark:text-[#07090E] font-bold uppercase rounded hover:opacity-90"
                >
                  Import CSV Rows
                </button>
              </form>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-5 gap-8">
            <div className="lg:col-span-2 p-6 rounded-xl bg-void-card border border-void-border space-y-4 h-fit">
              <h3 className="font-serif text-lg font-bold text-ink font-sans">
                Issue Single Certificate
              </h3>
              {certIssuedSuccess && (
                <div className="p-3 rounded bg-circuit-green/10 border border-circuit-green/40 text-circuit-green text-xs space-y-1">
                  <div>
                    Anchored:{" "}
                    <strong className="text-ink">{certIssuedSuccess}</strong>
                  </div>
                  {certIssuedEmailNote && (
                    <div className="text-[11px] text-ink-muted">
                      {certIssuedEmailNote}
                    </div>
                  )}
                </div>
              )}
              <form onSubmit={handleIssueCertificate} className="space-y-3">
                <input
                  type="text"
                  required
                  value={certRecipient}
                  onChange={(e) => setCertRecipient(e.target.value)}
                  placeholder="Recipient Full Name *"
                  className="w-full bg-void-400 border border-void-border rounded px-3 py-2 text-ink"
                />
                <input
                  type="email"
                  value={certRecipientEmail}
                  onChange={(e) => setCertRecipientEmail(e.target.value)}
                  placeholder="Recipient Email (optional — auto-sends LinkedIn link)"
                  className="w-full bg-void-400 border border-void-border rounded px-3 py-2 text-ink"
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <select
                    aria-label="Credential serial format"
                    value={certCodePrefix}
                    onChange={(e) =>
                      setCertCodePrefix(
                        e.target.value as "AXN-CERT" | "AXN-26"
                      )
                    }
                    className="bg-void-400 border border-void-border rounded px-3 py-2 text-ink text-xs"
                  >
                    <option value="AXN-CERT">Auto Serial: AXN-CERT-XXXX</option>
                    <option value="AXN-26">Auto Role Serial: AXN-26-XXX</option>
                  </select>
                  <input
                    type="text"
                    value={certCustomCode}
                    onChange={(e) => setCertCustomCode(e.target.value)}
                    placeholder="Custom Code (optional)"
                    className="bg-void-400 border border-void-border rounded px-3 py-2 text-ink text-xs"
                  />
                </div>
                <input
                  type="text"
                  value={certMemberId}
                  onChange={(e) => setCertMemberId(e.target.value)}
                  placeholder="Member ID e.g. AXN-26-313 (optional)"
                  className="w-full bg-void-400 border border-void-border rounded px-3 py-2 text-ink text-xs"
                />
                <select
                  value={certType}
                  onChange={(e) =>
                    setCertType(e.target.value as VerifiedCertificate["type"])
                  }
                  className="w-full bg-void-400 border border-void-border rounded px-3 py-2 text-ink"
                >
                  <option value="Technical Distinction">
                    Technical Distinction
                  </option>
                  <option value="Event Attendance">Event Attendance</option>
                  <option value="Workshop Speaker">Workshop Speaker</option>
                  <option value="Hackathon Winner">Hackathon Winner</option>
                  <option value="Leadership Appointment">
                    Leadership Appointment
                  </option>
                </select>
                <input
                  type="text"
                  required
                  value={certRole}
                  onChange={(e) => setCertRole(e.target.value)}
                  placeholder="Citation / Event / Role *"
                  className="w-full bg-void-400 border border-void-border rounded px-3 py-2 text-ink"
                />
                <button
                  type="submit"
                  className="w-full py-2.5 bg-cyan-axon text-white dark:text-[#07090E] font-bold uppercase rounded"
                >
                  Anchor Single Certificate
                </button>
              </form>
            </div>

            <div className="lg:col-span-3 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="text-ink font-semibold uppercase text-[11px]">
                  Verified Certificate Registry (Page {certPage} / {certTotalPages})
                </div>
                <div className="relative">
                  <input
                    aria-label="Search issued certificates"
                    type="search"
                    value={certSearch}
                    onChange={(e) => setCertSearch(e.target.value)}
                    placeholder="Search serial or recipient..."
                    className="bg-void-card border border-void-border rounded px-3 py-1.5 pl-7 text-[11px] text-ink"
                  />
                  <Search className="w-3 h-3 text-ink-muted absolute left-2 top-2" />
                </div>
              </div>
              {certificates.slice(0, 12).map((cert) => (
                <div
                  key={cert.certCode}
                  className="p-4 rounded-lg bg-void-card border border-void-border space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 mb-1">
                        <span
                          className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                            cert.status === "Active"
                              ? "bg-circuit-green/20 text-circuit-green"
                              : "bg-red-500/20 text-red-500"
                          }`}
                        >
                          {cert.status.toUpperCase()}
                        </span>
                        <Link
                          href={`/verify?code=${encodeURIComponent(cert.certCode)}`}
                          className="text-cyan-axon font-bold hover:underline"
                        >
                          {cert.certCode}
                        </Link>
                      </div>
                      <div className="font-serif text-sm font-bold text-ink font-sans">
                        {cert.recipientName} — {cert.eventOrRole}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {cert.status === "Active" && (
                        <a
                          href={buildLinkedInUrlFromCertificate(cert)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-1.5 rounded bg-[#0A66C2] text-white hover:opacity-90 text-[10px] font-sans font-semibold inline-flex items-center gap-1"
                        >
                          <span>LinkedIn</span>
                          <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      )}
                      {sessionUser.rbacRole === "SUPER_ADMIN" && (
                        <button
                          type="button"
                          onClick={() =>
                            editingCertCode === cert.certCode
                              ? setEditingCertCode(null)
                              : startCertEdit(cert)
                          }
                          className="px-3 py-1.5 rounded border border-void-border text-cyan-axon hover:border-cyan-axon text-[10px] uppercase font-bold"
                        >
                          {editingCertCode === cert.certCode ? "Close" : "Edit"}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleToggleCertificate(cert.certCode)}
                        className="px-3 py-1.5 rounded border border-void-border text-ink hover:border-cyan-axon text-[10px] uppercase flex items-center gap-1"
                      >
                        <Ban className="w-3 h-3" />
                        <span>
                          {cert.status === "Active" ? "Revoke" : "Restore"}
                        </span>
                      </button>
                    </div>
                  </div>
                  {sessionUser.rbacRole === "SUPER_ADMIN" &&
                    editingCertCode === cert.certCode && (
                      <form
                        onSubmit={handleSaveCertificateEdit}
                        className="pt-3 border-t border-void-border grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs"
                      >
                        <input
                          required
                          value={editCertRecipient}
                          onChange={(e) => setEditCertRecipient(e.target.value)}
                          placeholder="Recipient Name"
                          className="bg-void-400 border border-void-border rounded px-2.5 py-1.5 text-ink"
                        />
                        <input
                          required
                          value={editCertRole}
                          onChange={(e) => setEditCertRole(e.target.value)}
                          placeholder="Event or Leadership Role"
                          className="bg-void-400 border border-void-border rounded px-2.5 py-1.5 text-ink"
                        />
                        <input
                          value={editCertMemberId}
                          onChange={(e) => setEditCertMemberId(e.target.value)}
                          placeholder="Member ID (optional)"
                          className="bg-void-400 border border-void-border rounded px-2.5 py-1.5 text-ink"
                        />
                        <input
                          required
                          value={editCertDate}
                          onChange={(e) => setEditCertDate(e.target.value)}
                          placeholder="YYYY-MM-DD"
                          className="bg-void-400 border border-void-border rounded px-2.5 py-1.5 text-ink"
                        />
                        <select
                          value={editCertType}
                          onChange={(e) =>
                            setEditCertType(
                              e.target.value as VerifiedCertificate["type"]
                            )
                          }
                          className="bg-void-400 border border-void-border rounded px-2.5 py-1.5 text-ink sm:col-span-2"
                        >
                          <option value="Technical Distinction">
                            Technical Distinction
                          </option>
                          <option value="Leadership Appointment">
                            Leadership Appointment
                          </option>
                          <option value="Workshop Speaker">
                            Workshop Speaker
                          </option>
                          <option value="Hackathon Winner">
                            Hackathon Winner
                          </option>
                          <option value="Event Attendance">
                            Event Attendance
                          </option>
                        </select>
                        {certEditError && (
                          <div className="sm:col-span-2 text-red-500 font-mono text-[11px]">
                            {certEditError}
                          </div>
                        )}
                        <div className="sm:col-span-2 flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingCertCode(null)}
                            className="px-3 py-1.5 rounded border border-void-border text-ink text-[10px] uppercase"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            disabled={certEditBusy}
                            className="px-3 py-1.5 rounded bg-cyan-axon text-white dark:text-[#07090E] font-bold text-[10px] uppercase disabled:opacity-60"
                          >
                            {certEditBusy ? "Saving..." : "Save Changes"}
                          </button>
                        </div>
                      </form>
                    )}
                </div>
              ))}
              {certTotalPages > 1 && (
                <div className="flex items-center justify-between pt-2">
                  <button
                    type="button"
                    disabled={certPage <= 1}
                    onClick={() => setCertPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1 rounded border border-void-border text-ink disabled:opacity-40"
                  >
                    Prev
                  </button>
                  <button
                    type="button"
                    disabled={certPage >= certTotalPages}
                    onClick={() => setCertPage((p) => Math.min(certTotalPages, p + 1))}
                    className="px-3 py-1 rounded border border-void-border text-ink disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              )}

              {/* Background Job Queue Monitor */}
              <div className="mt-6 p-4 rounded-xl bg-void-subtle border border-void-border space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] uppercase text-cyan-axon font-bold">
                    Background Job Queue Telemetry ({jobs.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => void refreshJobs()}
                    className="inline-flex items-center gap-1 text-[10px] text-ink-muted hover:text-ink"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Refresh
                  </button>
                </div>
                {jobs.length === 0 ? (
                  <p className="text-[11px] text-ink-muted">
                    No background CSV or email jobs queued in this session yet.
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {jobs.slice(0, 6).map((j) => (
                      <div
                        key={j.id}
                        className="p-2 rounded bg-void-card border border-void-border flex items-center justify-between text-[11px]"
                      >
                        <span className="text-ink truncate mr-2">
                          {j.summary}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] uppercase shrink-0 ${
                            j.status === "completed"
                              ? "bg-circuit-green/15 text-circuit-green"
                              : j.status === "failed"
                              ? "bg-red-500/15 text-red-500"
                              : "bg-cyan-axon/15 text-cyan-axon"
                          }`}
                        >
                          {j.status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab: Projects & Blogs Moderation */}
      {activeTab === "moderation" && canManageContentFlag && (
        <div
          className={`grid grid-cols-1 ${
            canManageProjectsFlag && canManageBlogsFlag ? "lg:grid-cols-2" : ""
          } gap-8`}
        >
          {canManageProjectsFlag && (
            <div className="space-y-4">
              <h2 className="font-serif text-xl font-bold text-ink font-sans">
                Member Projects ({projects.length})
              </h2>
              {projects.map((p) => (
                <div
                  key={p.id}
                  className="p-4 rounded-xl bg-void-card border border-void-border space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        p.status === "Verified & Active"
                          ? "bg-circuit-green/20 text-circuit-green"
                          : "bg-amber-500/20 text-amber-600 dark:text-amber-400"
                      }`}
                    >
                      {p.status}
                    </span>
                    <span className="text-ink-muted">{p.author.name}</span>
                  </div>
                  <div className="font-serif font-bold text-ink text-base font-sans">
                    {p.title}
                  </div>
                  <div className="flex gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() =>
                        handleModerateProject(p.id, "Verified & Active")
                      }
                      className="px-3 py-1 bg-circuit-green/15 text-circuit-green border border-circuit-green/40 rounded text-[10px]"
                    >
                      Approve &amp; Publish
                    </button>
                    <button
                      type="button"
                      onClick={() => handleModerateProject(p.id, "Rejected")}
                      className="px-3 py-1 bg-red-500/10 text-red-500 border border-red-500/30 rounded text-[10px]"
                    >
                      Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {canManageBlogsFlag && (
            <div className="space-y-4">
              <h2 className="font-serif text-xl font-bold text-ink font-sans">
                Member Blog Posts ({blogs.length})
              </h2>
              {blogs.map((b) => (
                <div
                  key={b.id}
                  className="p-4 rounded-xl bg-void-card border border-void-border space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        b.status === "Published"
                          ? "bg-circuit-green/20 text-circuit-green"
                          : "bg-amber-500/20 text-amber-600 dark:text-amber-400"
                      }`}
                    >
                      {b.status}
                    </span>
                    <span className="text-ink-muted">{b.author.name}</span>
                  </div>
                  <div className="font-serif font-bold text-ink text-base font-sans">
                    {b.title}
                  </div>
                  <div className="flex gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => handleModerateBlog(b.id, "Published")}
                      className="px-3 py-1 bg-circuit-green/15 text-circuit-green border border-circuit-green/40 rounded text-[10px]"
                    >
                      Approve &amp; Publish
                    </button>
                    <button
                      type="button"
                      onClick={() => handleModerateBlog(b.id, "Rejected")}
                      className="px-3 py-1 bg-red-500/10 text-red-500 border border-red-500/30 rounded text-[10px]"
                    >
                      Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab: Wing Tasks & Internal Supervision */}
      {activeTab === "tasks" && (
        <TaskBoardWorkspace
          currentUser={currentMember}
          initialTasks={tasks}
          assignableTargets={assignableTargets}
          wings={allWings}
          canAssignTasks={canAssignTasks}
          onTasksChange={setTasks}
        />
      )}

      {/* Tab: Finance & Audit Logs */}
      {activeTab === "finance" && canSeeFinance && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <div className="space-y-3">
            <h2 className="font-serif text-xl font-bold text-ink font-sans">
              Budgets, Sponsorships &amp; Expense Ledger
            </h2>
            {sessionUser.rbacRole === "SUPER_ADMIN" ? (
              <form
                onSubmit={handleCreateFinanceRecord}
                className="p-4 rounded-lg bg-void-card border border-void-border space-y-3 font-mono text-xs"
              >
                <div className="text-[10px] uppercase tracking-wider text-cyan-axon font-bold">
                  Record New Ledger Entry (Super Admin Only — Immutable)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    required
                    value={finTitle}
                    onChange={(e) => setFinTitle(e.target.value)}
                    placeholder="Entry Title (e.g., IMAC Lab Server Grant)"
                    className="bg-void-400 border border-void-border rounded px-3 py-2 text-ink sm:col-span-2"
                  />
                  <select
                    value={finWing}
                    onChange={(e) => setFinWing(e.target.value)}
                    className="bg-void-400 border border-void-border rounded px-3 py-2 text-ink"
                  >
                    <option value="core">Executive Core</option>
                    {allWings.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={finCategory}
                    onChange={(e) =>
                      setFinCategory(
                        e.target.value as FinanceRecord["category"]
                      )
                    }
                    className="bg-void-400 border border-void-border rounded px-3 py-2 text-ink"
                  >
                    <option value="Budget Allocation">Budget Allocation</option>
                    <option value="Sponsorship">Sponsorship</option>
                    <option value="Expense">Expense</option>
                  </select>
                  <input
                    required
                    type="number"
                    min={0}
                    step={1}
                    value={finAmountPkr}
                    onChange={(e) => setFinAmountPkr(e.target.value)}
                    placeholder="Amount (PKR)"
                    className="bg-void-400 border border-void-border rounded px-3 py-2 text-ink"
                  />
                  <input
                    value={finDate}
                    onChange={(e) => setFinDate(e.target.value)}
                    placeholder="YYYY-MM-DD"
                    className="bg-void-400 border border-void-border rounded px-3 py-2 text-ink"
                  />
                  <select
                    value={finStatus}
                    onChange={(e) =>
                      setFinStatus(e.target.value as FinanceRecord["status"])
                    }
                    className="bg-void-400 border border-void-border rounded px-3 py-2 text-ink sm:col-span-2"
                  >
                    <option value="Pending Audit">Pending Audit</option>
                    <option value="Approved">Approved</option>
                    <option value="Settled">Settled</option>
                  </select>
                </div>
                {finError && (
                  <div className="text-red-500 text-[11px]">{finError}</div>
                )}
                {finNotice && (
                  <div className="text-circuit-green text-[11px]">
                    {finNotice}
                  </div>
                )}
                <button
                  type="submit"
                  disabled={finBusy}
                  className="px-4 py-2 rounded bg-cyan-axon text-white dark:text-[#07090E] font-bold text-[11px] uppercase disabled:opacity-60"
                >
                  {finBusy ? "Recording..." : "Add Finance Record"}
                </button>
              </form>
            ) : (
              <div className="p-3 rounded-lg bg-void-subtle border border-void-border font-mono text-[11px] text-slate-600 dark:text-slate-400">
                Read-Only Finance Ledger: Only SUPER_ADMIN accounts may add,
                edit, or delete finance ledger entries.
              </div>
            )}
            {financeList.map((f) =>
              editingFinId === f.id && sessionUser.rbacRole === "SUPER_ADMIN" ? (
                <form
                  key={f.id}
                  onSubmit={handleSaveFinanceEdit}
                  className="p-4 rounded-xl bg-void-card border border-cyan-axon/50 space-y-3 font-mono text-xs"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      required
                      value={editFinTitle}
                      onChange={(e) => setEditFinTitle(e.target.value)}
                      placeholder="Ledger entry title"
                      className="sm:col-span-2 bg-void-400 border border-void-border rounded px-3 py-2 text-ink"
                    />
                    <select
                      value={editFinWing}
                      onChange={(e) => setEditFinWing(e.target.value)}
                      className="bg-void-400 border border-void-border rounded px-3 py-2 text-ink"
                    >
                      <option value="core">Executive Core</option>
                      {allWings.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name}
                        </option>
                      ))}
                    </select>
                    <select
                      value={editFinCategory}
                      onChange={(e) =>
                        setEditFinCategory(
                          e.target.value as FinanceRecord["category"]
                        )
                      }
                      className="bg-void-400 border border-void-border rounded px-3 py-2 text-ink"
                    >
                      <option value="Budget Allocation">Budget Allocation</option>
                      <option value="Sponsorship">Sponsorship</option>
                      <option value="Expense">Expense</option>
                    </select>
                    <input
                      required
                      type="number"
                      min={0}
                      value={editFinAmountPkr}
                      onChange={(e) => setEditFinAmountPkr(e.target.value)}
                      className="bg-void-400 border border-void-border rounded px-3 py-2 text-ink"
                    />
                    <input
                      value={editFinDate}
                      onChange={(e) => setEditFinDate(e.target.value)}
                      placeholder="YYYY-MM-DD"
                      className="bg-void-400 border border-void-border rounded px-3 py-2 text-ink"
                    />
                    <select
                      value={editFinStatus}
                      onChange={(e) =>
                        setEditFinStatus(
                          e.target.value as FinanceRecord["status"]
                        )
                      }
                      className="sm:col-span-2 bg-void-400 border border-void-border rounded px-3 py-2 text-ink"
                    >
                      <option value="Pending Audit">Pending Audit</option>
                      <option value="Approved">Approved</option>
                      <option value="Settled">Settled</option>
                    </select>
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingFinId(null)}
                      className="px-3 py-1.5 rounded bg-void-subtle border border-void-border text-ink"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={finBusy}
                      className="px-3 py-1.5 rounded bg-cyan-axon text-white dark:text-[#07090E] font-bold disabled:opacity-60"
                    >
                      Save Entry
                    </button>
                  </div>
                </form>
              ) : (
                <div
                  key={f.id}
                  className="p-4 rounded-xl bg-void-card border border-void-border flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-[10px] text-cyan-axon uppercase">
                      {f.category} • {f.wingId}
                    </div>
                    <div className="font-bold text-ink font-sans text-sm">
                      {f.title}
                    </div>
                    <div className="text-[10px] text-ink-muted">{f.date}</div>
                  </div>
                  <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2">
                    <div className="text-base font-bold text-ink">
                      PKR {f.amountPkr.toLocaleString()}
                    </div>
                    {sessionUser.rbacRole === "SUPER_ADMIN" ? (
                      <div className="flex items-center gap-1.5">
                        <select
                          aria-label={`Audit status for ${f.title}`}
                          value={f.status}
                          onChange={(e) =>
                            void handleModerateFinance(
                              f.id,
                              e.target.value as FinanceRecord["status"]
                            )
                          }
                          className="bg-void-400 border border-void-border rounded px-2 py-1 text-[10px] text-circuit-green"
                        >
                          <option value="Pending Audit">Pending Audit</option>
                          <option value="Approved">Approved</option>
                          <option value="Settled">Settled</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => startEditFinance(f)}
                          aria-label={`Edit ${f.title}`}
                          className="p-1.5 rounded bg-void-subtle border border-void-border text-ink hover:border-cyan-axon"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteFinance(f)}
                          aria-label={`Delete ${f.title}`}
                          className="p-1.5 rounded bg-red-500/10 border border-red-500/40 text-red-500 hover:bg-red-500/20"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ) : (
                      <span className="px-2.5 py-1 rounded bg-void-subtle border border-void-border text-[10px] font-mono text-circuit-green">
                        {f.status}
                      </span>
                    )}
                  </div>
                </div>
              )
            )}
          </div>

          <div className="space-y-3">
            <h2 className="font-serif text-xl font-bold text-ink font-sans">
              Immutable Audit Log ({initialAuditLogs.length})
            </h2>
            {initialAuditLogs.slice(0, 20).map((log) => (
              <div
                key={log.id}
                className="p-3 rounded-lg bg-void-card border border-void-border text-[11px]"
              >
                <div className="flex justify-between text-cyan-axon">
                  <span>{log.action}</span>
                  <span className="text-ink-muted">
                    {log.timestamp.split("T")[0]}
                  </span>
                </div>
                <div className="text-ink mt-0.5">{log.target}</div>
                <div className="text-[10px] text-ink-muted">
                  Actor: {log.actorName} ({log.actorRole})
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab: Endorsements & Inquiries */}
      {activeTab === "endorsements" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <form
            onSubmit={handleAwardEndorsement}
            className="p-6 rounded-xl bg-void-card border border-void-border space-y-4 h-fit"
          >
            <h2 className="font-serif text-xl font-bold text-ink font-sans">
              Award Director Endorsement Badge
            </h2>
            {endorseSuccess && (
              <div className="p-3 rounded bg-circuit-green/10 border border-circuit-green/40 text-circuit-green">
                {endorseSuccess}
              </div>
            )}
            <select
              value={endorseTarget}
              onChange={(e) => setEndorseTarget(e.target.value)}
              className="w-full bg-void-400 border border-void-border rounded px-4 py-2.5 text-ink"
            >
              {membersList.map((m) => (
                <option key={m.username} value={m.username}>
                  {m.name} (/portfolio/{m.username})
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              value={endorseBadge}
              onChange={(e) => setEndorseBadge(e.target.value)}
              placeholder="Badge title (e.g. Zero-Downtime Lead)"
              className="w-full bg-void-400 border border-void-border rounded px-4 py-2.5 text-ink"
            />
            <textarea
              rows={3}
              required
              value={endorseNote}
              onChange={(e) => setEndorseNote(e.target.value)}
              placeholder="Endorsement statement..."
              className="w-full bg-void-400 border border-void-border rounded px-4 py-2.5 text-ink font-sans"
            />
            <button
              type="submit"
              className="px-6 py-2.5 bg-cyan-axon text-white dark:text-[#07090E] font-bold uppercase rounded"
            >
              Award Contribution Badge
            </button>
          </form>

          <div className="space-y-4">
            <h2 className="font-serif text-xl font-bold text-ink font-sans">
              Institutional Inquiries ({initialInquiries.length})
            </h2>
            {initialInquiries.length === 0 ? (
              <div className="p-6 rounded-xl bg-void-card border border-void-border text-ink-muted flex items-center gap-2">
                <Mail className="w-4 h-4" />
                <span>No inquiries visible in current scope.</span>
              </div>
            ) : (
              initialInquiries.map((inq) => (
                <div
                  key={inq.id}
                  className="p-4 rounded-xl bg-void-card border border-void-border space-y-2"
                >
                  <div className="flex justify-between text-cyan-axon">
                    <span>{inq.subject}</span>
                    <span className="text-ink-muted">{inq.createdAt}</span>
                  </div>
                  <div className="font-bold text-ink font-sans">
                    {inq.name} ({inq.organization})
                  </div>
                  <div className="text-slate-700 dark:text-slate-300 font-sans text-xs">
                    {inq.message}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Tab: Users & Password Governance */}
      {activeTab === "users" && canManagePasswords && (
        <div className="space-y-8">
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-8">
          <form
            onSubmit={handleResetUserPassword}
            className="lg:col-span-2 p-6 rounded-xl bg-void-card border border-cyan-axon/40 space-y-4 h-fit"
          >
            <div className="flex items-center gap-2 text-cyan-axon text-[11px] uppercase font-bold">
              <KeyRound className="w-4 h-4" />
              <span>SUPER_ADMIN Credential Governance</span>
            </div>
            <h2 className="font-serif text-xl font-bold text-ink font-sans">
              Set / Reset Account Password
            </h2>
            <p className="text-ink-muted text-xs leading-relaxed font-sans">
              Exclusive authority granted only to the AXON President (
              <strong className="text-ink">SUPER_ADMIN</strong>). Resets apply
              immediately using salted <code className="text-cyan-axon">scrypt</code>{" "}
              digests and record an immutable audit trail entry.
            </p>

            {passwordError && (
              <div className="p-3 rounded bg-red-500/10 border border-red-500/40 text-red-500 text-xs">
                {passwordError}
              </div>
            )}
            {passwordStatus && (
              <div className="p-3 rounded bg-circuit-green/10 border border-circuit-green/40 text-circuit-green text-xs">
                {passwordStatus}
              </div>
            )}

            <div>
              <label
                htmlFor="admin-reset-user"
                className="block text-slate-700 dark:text-slate-300 mb-1 uppercase text-[10px]"
              >
                Target Member Account (@askme.pk)
              </label>
              <select
                id="admin-reset-user"
                value={resetUsername}
                onChange={(e) => setResetUsername(e.target.value)}
                className="w-full bg-void-400 border border-void-border rounded px-3 py-2 text-ink text-xs"
              >
                {membersList.map((m) => (
                  <option key={m.username} value={m.username}>
                    {m.name} — {m.email} ({m.rbacRole})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="admin-new-password"
                className="block text-slate-700 dark:text-slate-300 mb-1 uppercase text-[10px]"
              >
                New Password (min 8 characters) *
              </label>
              <div className="relative">
                <input
                  id="admin-new-password"
                  type={showNewPassword ? "text" : "password"}
                  autoComplete="new-password"
                  minLength={8}
                  required
                  value={newPasswordInput}
                  onChange={(e) => setNewPasswordInput(e.target.value)}
                  placeholder="Enter new institutional password"
                  className="w-full bg-void-400 border border-void-border rounded px-3 py-2 pr-10 text-ink"
                />
                <button
                  type="button"
                  aria-label={showNewPassword ? "Hide password" : "Show password"}
                  aria-pressed={showNewPassword}
                  onClick={() => setShowNewPassword((p) => !p)}
                  className="absolute right-2 top-1.5 p-1 text-ink-muted hover:text-ink"
                >
                  {showNewPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-2.5 bg-cyan-axon text-white dark:text-[#07090E] font-bold uppercase rounded hover:opacity-90"
            >
              Update Account Password
            </button>
          </form>

          <div className="lg:col-span-3 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="text-ink font-semibold uppercase text-[11px]">
                All Directory &amp; Council Accounts ({membersList.length})
              </div>
              <input
                aria-label="Filter member directory accounts"
                type="search"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search name, @askme.pk, wing..."
                className="bg-void-card border border-void-border rounded px-3 py-1.5 text-xs text-ink"
              />
            </div>

            <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
              {membersList
                .filter((m) =>
                  [m.name, m.email, m.memberId, m.wing, m.rbacRole]
                    .join(" ")
                    .toLowerCase()
                    .includes(userSearch.trim().toLowerCase())
                )
                .map((m) => (
                  <div
                    key={m.username}
                    className="p-3.5 rounded-lg bg-void-card border border-void-border flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-sans font-bold text-ink text-sm">
                          {m.name}
                        </span>
                        <span className="text-[10px] px-2 py-0.5 rounded bg-void-subtle border border-void-border text-cyan-axon">
                          {m.memberId}
                        </span>
                      </div>
                      <div className="text-[11px] text-ink-muted">
                        {m.email} • {m.wing} ({m.rbacRole})
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Link
                        href={`/portfolio/${m.username}`}
                        className="px-2.5 py-1 rounded border border-void-border text-ink hover:border-cyan-axon text-[10px]"
                      >
                        Portfolio
                      </Link>
                      <button
                        type="button"
                        onClick={() => {
                          setResetUsername(m.username);
                          setPasswordStatus(null);
                          setPasswordError(null);
                        }}
                        className="px-2.5 py-1 rounded bg-void-subtle border border-cyan-axon/40 text-cyan-axon hover:bg-cyan-axon hover:text-white dark:hover:text-[#07090E] text-[10px] font-bold"
                      >
                        Select for Reset
                      </button>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </div>
          <AdminGovernancePanel
            mode="users"
            isSuper={isSuper}
            members={membersList}
            wings={allWings}
            organizationSettings={orgSettings}
            roleHistory={roleHistory}
            onMembersChange={setMembersList}
            onWingsChange={setAllWingsState}
            onSettingsChange={setOrgSettings}
            onRoleHistoryChange={setRoleHistory}
          />
        </div>
      )}

      {/* Tab: Internal Governance Hierarchy */}
      {activeTab === "wings" && (
        <div className="space-y-4">
          <div className="text-ink-muted text-xs">
            Internal Governance Roster (Logged-in Portal Only — Reports To is
            hidden from public pages)
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {scopedWings.map((w) => (
              <div
                key={w.id}
                className="p-4 rounded-lg bg-void-card border border-void-border"
              >
                <div className="flex items-center justify-between text-[10px] text-cyan-axon mb-1">
                  <span>{w.code}</span>
                  <span className="text-circuit-green">{w.status}</span>
                </div>
                <div className="font-serif font-bold text-ink text-sm font-sans">
                  {w.name}
                </div>
                <div className="text-slate-700 dark:text-slate-300 text-[11px] mt-1">
                  Director: {w.lead} • Co-Director: {w.coLead}
                </div>
                <div className="text-cyan-axon text-[11px] mt-1">
                  Reports To: {w.reportsTo}
                </div>
              </div>
            ))}
          </div>
          <AdminGovernancePanel
            mode="wings"
            isSuper={isSuper}
            members={membersList}
            wings={allWings}
            organizationSettings={orgSettings}
            roleHistory={roleHistory}
            onMembersChange={setMembersList}
            onWingsChange={setAllWingsState}
            onSettingsChange={setOrgSettings}
            onRoleHistoryChange={setRoleHistory}
          />
        </div>
      )}
    </div>
  );
}
