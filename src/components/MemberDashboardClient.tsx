"use client";

import React, { useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  User,
  ShieldCheck,
  CreditCard,
  Code,
  Award,
  Save,
  CheckCircle,
  Eye,
  Plus,
  FileText,
  Clock,
  RefreshCw,
  AlertCircle,
  Lock,
  Upload,
  Bell,
  Kanban,
  Users,
  CheckCheck,
  ClipboardCheck,
  ExternalLink,
} from "lucide-react";
import {
  buildLinkedInCertificationUrl,
  buildLinkedInUrlFromCertificate,
} from "@/lib/linkedin";
import { GitHubIcon, LinkedInIcon } from "@/components/BrandIcons";
import DigitalIdCard from "@/components/DigitalIdCard";
import InterviewDeskWorkspace from "@/components/InterviewDeskWorkspace";
import LogoutButton from "@/components/LogoutButton";
import TaskBoardWorkspace from "@/components/TaskBoardWorkspace";
import ThemeToggle from "@/components/ThemeToggle";
import type { ScopedHierarchySummary } from "@/lib/hierarchy";
import type {
  BlogPost,
  MembershipApplication,
  NotificationItem,
  OrganizationSettings,
  PortfolioTheme,
  Project,
  SafeSessionMember,
  VerifiedCertificate,
  Wing,
  WingTask,
} from "@/lib/types";
import {
  FEATURE_PERMISSION_DEFINITIONS,
  canOpenAdminWorkspace,
  canOpenInterviewDesk,
  canResetPasswords,
  formatRbacLabel,
  resolveFeaturePermissions,
} from "@/lib/rbac";

type DashboardTab =
  | "id-card"
  | "tasks"
  | "interviews"
  | "notifications"
  | "portfolio"
  | "projects"
  | "blogs"
  | "certificates";

interface MemberDashboardClientProps {
  initialMember: SafeSessionMember;
  initialProjects: Project[];
  initialBlogs: BlogPost[];
  initialCertificates: VerifiedCertificate[];
  wings: Wing[];
  initialTasks: WingTask[];
  initialNotifications: NotificationItem[];
  initialInterviewApplications?: MembershipApplication[];
  assignableTargets: SafeSessionMember[];
  hierarchySummary: ScopedHierarchySummary;
  organizationSettings: OrganizationSettings;
  initialTab?: DashboardTab;
}

export default function MemberDashboardClient({
  initialMember,
  initialProjects,
  initialBlogs,
  initialCertificates,
  wings,
  initialTasks,
  initialNotifications,
  initialInterviewApplications = [],
  assignableTargets,
  hierarchySummary,
  organizationSettings,
  initialTab = "id-card",
}: MemberDashboardClientProps) {
  const [member, setMember] = useState<SafeSessionMember>(initialMember);
  const [activeTab, setActiveTab] = useState<DashboardTab>(initialTab);
  const [tasksList, setTasksList] = useState<WingTask[]>(initialTasks);
  const [notifications, setNotifications] =
    useState<NotificationItem[]>(initialNotifications);
  const [notifFilter, setNotifFilter] = useState<"all" | "unread">("all");
  const [preselectedAssignee, setPreselectedAssignee] = useState<string | null>(
    null
  );

  const effectivePermissions =
    member.resolvedPermissions ||
    resolveFeaturePermissions(
      member.rbacRole,
      member.wingId,
      member.featurePermissions
    );

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const openTasksCount = tasksList.filter(
    (t) => t.status !== "Completed"
  ).length;

  const refreshNotifications = async () => {
    try {
      const res = await fetch("/api/notifications", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as {
          notifications?: NotificationItem[];
        };
        if (Array.isArray(data.notifications)) {
          setNotifications(data.notifications);
        }
      }
    } catch {
      // ignore
    }
  };

  React.useEffect(() => {
    const syncHandler = () => {
      void refreshNotifications();
    };
    window.addEventListener("axon-notifications-changed", syncHandler);
    return () =>
      window.removeEventListener("axon-notifications-changed", syncHandler);
  }, []);

  const handleMarkNotificationRead = async (id?: string) => {
    const res = await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(id ? { id } : { markAllRead: true }),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        notifications?: NotificationItem[];
      };
      if (Array.isArray(data.notifications)) {
        setNotifications(data.notifications);
      }
      window.dispatchEvent(new Event("axon-notifications-changed"));
    }
  };

  // Complete Self-Editing Portfolio Builder state
  const [displayName, setDisplayName] = useState(member.name);
  const [headline, setHeadline] = useState(member.headline);
  const [bio, setBio] = useState(member.bio);
  const [location, setLocation] = useState(member.location || "Lahore, Pakistan");
  const [department, setDepartment] = useState(member.department || "");
  const [rollNumber, setRollNumber] = useState(member.rollNumber || "");
  const [githubUsername, setGithubUsername] = useState(member.githubUsername);
  const [linkedin, setLinkedin] = useState(member.linkedin);
  const [xHandle, setXHandle] = useState(member.xHandle || "");
  const [instagram, setInstagram] = useState(member.instagram || "");
  const [website, setWebsite] = useState(member.website || "");
  const [avatarUrl, setAvatarUrl] = useState(member.avatar);
  const [resumeUrl, setResumeUrl] = useState(member.resumeUrl || "");
  const [graduationYear, setGraduationYear] = useState(member.graduationYear);
  const [internshipAvailable, setInternshipAvailable] = useState(
    member.internshipAvailable
  );
  const themePreference: PortfolioTheme = member.themePreference;
  const [languagesInput, setLanguagesInput] = useState(
    member.skills.languages.join(", ")
  );
  const [frameworksInput, setFrameworksInput] = useState(
    member.skills.frameworks.join(", ")
  );
  const [systemsInput, setSystemsInput] = useState(
    member.skills.systems.join(", ")
  );
  const [timelineText, setTimelineText] = useState(
    (member.timeline || [])
      .map((t) => `${t.year} | ${t.role} | ${t.organization} | ${t.description}`)
      .join("\n")
  );
  const [savingPortfolio, setSavingPortfolio] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [uploadingAsset, setUploadingAsset] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const portfolioLockRef = useRef(false);
  const projectLockRef = useRef(false);
  const blogLockRef = useRef(false);

  // Project Submission state (starts "Under Review" until Super Admin approves)
  const [projectList, setProjectList] = useState<Project[]>(initialProjects);
  const [repoUrl, setRepoUrl] = useState("");
  const [projTitle, setProjTitle] = useState("");
  const [projArchitecture, setProjArchitecture] = useState("");
  const [projDemoUrl, setProjDemoUrl] = useState("");
  const [projCoverUrl, setProjCoverUrl] = useState("");
  const [projWing, setProjWing] = useState(
    wings.some((w) => w.id === member.wingId) ? member.wingId : "technical"
  );
  const [syncingRepo, setSyncingRepo] = useState(false);
  const [projMessage, setProjMessage] = useState<string | null>(null);
  const [projError, setProjError] = useState<string | null>(null);

  // Blog Draft state (starts "Pending Review" until Super Admin approves)
  const [blogList, setBlogList] = useState<BlogPost[]>(initialBlogs);
  const [blogTitle, setBlogTitle] = useState("");
  const [blogSummary, setBlogSummary] = useState("");
  const [blogTags, setBlogTags] = useState("Systems, Architecture");
  const [blogContent, setBlogContent] = useState("");
  const [submittingBlog, setSubmittingBlog] = useState(false);
  const [blogSuccess, setBlogSuccess] = useState<string | null>(null);
  const [blogError, setBlogError] = useState<string | null>(null);

  // Pending Applicant strict lock
  if (member.rbacRole === "PENDING_APPLICANT") {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 font-mono text-xs">
        <div className="p-8 rounded-2xl bg-void-card border border-amber-500/40 text-center space-y-5">
          <div className="w-12 h-12 rounded-full bg-amber-500/10 border border-amber-500/40 text-amber-500 flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <div className="inline-block px-3 py-1 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 font-bold uppercase text-[11px]">
            RBAC STATUS: PENDING APPLICANT
          </div>
          <h1 className="font-serif text-2xl sm:text-3xl font-bold text-ink font-sans">
            Application Under Council Review
          </h1>
          <p className="text-sm text-slate-700 dark:text-slate-300 font-sans leading-relaxed max-w-xl mx-auto">
            Hello <strong className="text-ink">{member.name}</strong> ({member.email}). Your
            application for <strong className="text-ink">{member.wing}</strong> is currently pending
            approval. Digital ID generation, project submissions, and file
            uploads unlock automatically once inducted.
          </p>
          <div className="pt-2 flex flex-wrap justify-center gap-3">
            <Link
              href="/wings"
              className="px-5 py-2.5 bg-void-subtle border border-void-border text-ink rounded hover:border-cyan-axon"
            >
              Browse Directorates
            </Link>
            <Link
              href="/events"
              className="px-5 py-2.5 bg-cyan-axon text-white dark:text-[#07090E] font-bold uppercase rounded"
            >
              Attend Open Workshops
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const handleUploadFile = async (
    file: File | undefined,
    bucket: "avatars" | "project-covers" | "resumes",
    onSuccess: (url: string) => void
  ) => {
    if (!file) return;
    setUploadingAsset(bucket);
    setUploadError(null);
    try {
      const formData = new FormData();
      formData.append("bucket", bucket);
      formData.append("file", file);
      const res = await fetch("/api/upload", {
        method: "POST",
        body: formData,
      });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        setUploadError(data.error || "Upload failed.");
      } else {
        onSuccess(data.url);
      }
    } catch {
      setUploadError("Network error while uploading file.");
    } finally {
      setUploadingAsset(null);
    }
  };

  const handleSavePortfolio = async (e: React.FormEvent) => {
    e.preventDefault();
    if (portfolioLockRef.current) return;
    portfolioLockRef.current = true;
    setSavingPortfolio(true);
    setSavedSuccess(false);

    const parseCsv = (val: string) =>
      val
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

    const parsedTimeline = timelineText
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [year = "2026 - Present", role = "", organization = "AXON", description = ""] =
          line.split("|").map((p) => p.trim());
        return { year, role: role || member.designation, organization, description };
      })
      .filter((t) => t.role);

    try {
      const res = await fetch("/api/portfolio", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: displayName,
          headline,
          bio,
          location,
          department,
          rollNumber,
          githubUsername,
          linkedin,
          xHandle,
          instagram,
          website,
          avatar: avatarUrl,
          resumeUrl: resumeUrl || undefined,
          graduationYear: Number(graduationYear) || 2027,
          internshipAvailable,
          themePreference,
          skills: {
            languages: parseCsv(languagesInput),
            frameworks: parseCsv(frameworksInput),
            systems: parseCsv(systemsInput),
          },
          timeline: parsedTimeline.length > 0 ? parsedTimeline : undefined,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setMember(data.member);
        setSavedSuccess(true);
        setTimeout(() => setSavedSuccess(false), 3000);
      }
    } finally {
      portfolioLockRef.current = false;
      setSavingPortfolio(false);
    }
  };

  const handleSyncProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!repoUrl.trim() || projectLockRef.current) return;
    projectLockRef.current = true;
    setSyncingRepo(true);
    setProjError(null);
    setProjMessage(null);

    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          githubRepo: repoUrl,
          title: projTitle,
          architecture: projArchitecture,
          liveDemoUrl: projDemoUrl,
          coverImage: projCoverUrl || undefined,
          wingId: projWing,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setProjError(data.error || "Unable to submit repository.");
      } else {
        setProjectList([data.project, ...projectList]);
        setRepoUrl("");
        setProjTitle("");
        setProjArchitecture("");
        setProjDemoUrl("");
        setProjCoverUrl("");
        setProjMessage(
          `Project submitted with status "${data.project.status}". It will appear publicly on /projects once approved by the Super Admin.`
        );
      }
    } catch {
      setProjError("Network error while submitting project.");
    } finally {
      projectLockRef.current = false;
      setSyncingRepo(false);
    }
  };

  const handleSubmitBlog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (blogLockRef.current) return;
    blogLockRef.current = true;
    setSubmittingBlog(true);
    setBlogSuccess(null);
    setBlogError(null);

    try {
      const res = await fetch("/api/blogs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: blogTitle,
          summary: blogSummary,
          content: blogContent,
          tags: blogTags
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBlogError(data.error || "Failed to submit article.");
      } else {
        setBlogList([data.blog, ...blogList]);
        setBlogTitle("");
        setBlogSummary("");
        setBlogContent("");
        setBlogSuccess(
          `Article submitted as "${data.blog.status}". Super Admin approval is required before public listing on /blogs.`
        );
      }
    } finally {
      blogLockRef.current = false;
      setSubmittingBlog(false);
    }
  };

  const totalStars = projectList.reduce((sum, p) => sum + p.stars, 0);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 font-mono text-xs">
      {/* Top Welcome Strip */}
      <div className="border-b border-void-border pb-6 mb-8 flex flex-col md:flex-row md:items-center justify-between gap-4 no-print">
        <div>
          <div className="flex items-center gap-2 text-cyan-axon text-[11px] mb-1">
            <span className="w-2 h-2 rounded-full bg-circuit-green"></span>
            <span>
              AUTHENTICATED SESSION //{" "}
              {formatRbacLabel(
                member.rbacRole,
                organizationSettings
              ).toUpperCase()}
            </span>
          </div>
          <h1 className="font-serif text-2xl sm:text-3xl font-bold text-ink font-sans">
            Member Operations Workspace
          </h1>
          <p className="text-ink-muted text-xs mt-0.5">
            Signed in as <strong className="text-ink">{member.name}</strong> (
            {member.memberId}) — {member.wing}
          </p>
          {/* Scoped Reporting Line */}
          {hierarchySummary.reportingManager && (
            <div className="mt-2 inline-flex items-center gap-2 px-2.5 py-1 rounded bg-void-card border border-void-border text-[11px] text-slate-700 dark:text-slate-300">
              <span className="text-cyan-axon font-semibold">
                REPORTS TO:
              </span>
              <span>
                {hierarchySummary.reportingManager.name} (
                {hierarchySummary.reportingManager.designation} •{" "}
                {hierarchySummary.reportingManager.wing})
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <ThemeToggle compact />
          <button
            type="button"
            onClick={() => setActiveTab("notifications")}
            className="px-3.5 py-2 bg-void-card border border-void-border hover:border-cyan-axon text-ink rounded flex items-center gap-1.5 transition-colors relative"
          >
            <Bell className="w-3.5 h-3.5 text-cyan-axon" />
            <span>Alerts</span>
            {unreadCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-cyan-axon text-white dark:text-[#07090E] font-bold text-[10px] leading-none">
                {unreadCount}
              </span>
            )}
          </button>
          <Link
            href={`/portfolio/${member.username}`}
            className="px-4 py-2 bg-void-subtle border border-void-border hover:border-cyan-axon text-ink rounded flex items-center gap-1.5 transition-colors"
          >
            <Eye className="w-3.5 h-3.5 text-cyan-axon" />
            <span>Public Portfolio</span>
          </Link>

          <Link
            href={`/verify?code=${encodeURIComponent(member.memberId)}`}
            className="px-4 py-2 bg-void-card border border-circuit-green/40 text-circuit-green rounded hover:bg-circuit-green/10 flex items-center gap-1.5 transition-colors"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Verification Seal</span>
          </Link>

          {canOpenAdminWorkspace(member.rbacRole, effectivePermissions) && (
            <Link
              href="/admin"
              className="px-4 py-2 bg-cyan-axon text-white dark:text-[#07090E] font-bold rounded hover:opacity-90 transition-opacity"
            >
              Open Council / Wing Console →
            </Link>
          )}
          <LogoutButton />
        </div>
      </div>

      {/* Role-Scoped Hierarchy & Active Feature Capabilities Card */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-8 no-print">
        <div className="lg:col-span-2 p-4 rounded-xl bg-void-card border border-void-border space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-cyan-axon text-[10px] uppercase font-bold">
              <Users className="w-3.5 h-3.5" />
              <span>
                {member.rbacRole === "CORE_LEAD"
                  ? "Allotted Directors & Wing Overview"
                  : member.rbacRole === "DIRECTOR" ||
                    member.rbacRole === "CO_DIRECTOR"
                  ? "Your Wing Scope & Direct Team Roster"
                  : member.rbacRole === "SUPER_ADMIN" ||
                    member.rbacRole === "ADVISOR"
                  ? "Executive Directorate Overview"
                  : "Reporting Supervision & Wing Alignment"}
              </span>
            </div>
            {hierarchySummary.ownWing &&
              (effectivePermissions.can_assign_tasks ||
                effectivePermissions.can_approve_members) && (
                <span className="px-2 py-0.5 rounded bg-circuit-green/15 text-circuit-green text-[10px] font-bold">
                  {hierarchySummary.ownWing.memberCount} Wing Members
                </span>
              )}
          </div>

          {member.rbacRole === "APPROVED_MEMBER" && (
            <div className="text-xs font-sans text-slate-700 dark:text-slate-300">
              {hierarchySummary.reportingManager ? (
                <span>
                  You report directly to{" "}
                  <strong className="text-ink">
                    {hierarchySummary.reportingManager.name}
                  </strong>{" "}
                  ({hierarchySummary.reportingManager.designation},{" "}
                  {hierarchySummary.reportingManager.wing}). Check your Trello
                  Task Board tab to update assigned deliverables.
                </span>
              ) : (
                <span>
                  Assigned to <strong className="text-ink">{member.wing}</strong>.
                  Check your Task Board for upcoming deliverables.
                </span>
              )}
            </div>
          )}

          {(member.rbacRole === "DIRECTOR" ||
            member.rbacRole === "CO_DIRECTOR") &&
            hierarchySummary.ownWing &&
            (effectivePermissions.can_assign_tasks ||
              effectivePermissions.can_approve_members) && (
              <div className="space-y-2">
                {hierarchySummary.ownWing.teamMembers.length === 0 ? (
                  <div className="text-ink-muted text-[11px] font-sans">
                    No active team members under your wing yet. Approved{" "}
                    <Link href="/join" className="text-cyan-axon underline">
                      /join
                    </Link>{" "}
                    members assigned to {member.wing} appear here.
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {hierarchySummary.ownWing.teamMembers.map((tm) => (
                      <div
                        key={tm.username}
                        className="px-3 py-1.5 rounded-lg bg-void-subtle border border-void-border flex items-center gap-2"
                      >
                        <span className="font-sans font-semibold text-ink">
                          {tm.name}
                        </span>
                        <span className="text-[10px] text-ink-muted">
                          ({tm.designation})
                        </span>
                        {effectivePermissions.can_assign_tasks &&
                          tm.username !== member.username && (
                            <button
                              type="button"
                              onClick={() => {
                                setPreselectedAssignee(tm.username);
                                setActiveTab("tasks");
                              }}
                              className="text-[10px] text-cyan-axon hover:underline font-bold"
                            >
                              +Task
                            </button>
                          )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

          {(member.rbacRole === "CORE_LEAD" ||
            member.rbacRole === "SUPER_ADMIN" ||
            member.rbacRole === "ADVISOR") && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {hierarchySummary.allottedDirectors.length === 0 ? (
                <div className="text-ink-muted text-[11px] font-sans">
                  No allotted directors linked yet.
                </div>
              ) : (
                hierarchySummary.allottedDirectors.map((entry) => (
                  <div
                    key={entry.director.username}
                    className="p-2.5 rounded-lg bg-void-subtle border border-void-border flex items-center justify-between gap-2"
                  >
                    <div>
                      <div className="font-sans font-bold text-ink text-xs">
                        {entry.director.name}
                      </div>
                      <div className="text-[10px] text-ink-muted">
                        {entry.director.designation} •{" "}
                        {entry.wing?.name || entry.director.wing}
                        {(member.rbacRole === "SUPER_ADMIN" ||
                          effectivePermissions.can_assign_tasks ||
                          effectivePermissions.can_approve_members) &&
                          ` (${entry.memberCount} team)`}
                      </div>
                    </div>
                    {effectivePermissions.can_assign_tasks && (
                      <button
                        type="button"
                        onClick={() => {
                          setPreselectedAssignee(entry.director.username);
                          setActiveTab("tasks");
                        }}
                        className="px-2 py-1 rounded bg-cyan-axon/15 text-cyan-axon font-bold text-[10px] hover:bg-cyan-axon hover:text-white dark:hover:text-[#07090E]"
                      >
                        Assign Task
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        <div className="p-4 rounded-xl bg-void-card border border-void-border space-y-2.5">
          <div className="text-[10px] text-ink-muted uppercase font-bold">
            Active Portal Capabilities
          </div>
          <div className="flex flex-wrap gap-1.5">
            {FEATURE_PERMISSION_DEFINITIONS.filter(
              (def) => effectivePermissions[def.key]
            ).map((def) => (
              <span
                key={def.key}
                className="px-2 py-1 rounded bg-circuit-green/15 border border-circuit-green/30 text-circuit-green text-[10px] font-bold"
              >
                {def.label}
              </span>
            ))}
            {FEATURE_PERMISSION_DEFINITIONS.every(
              (def) => !effectivePermissions[def.key]
            ) && (
              <span className="text-[11px] text-ink-muted font-sans">
                Standard Member Workspace (ID Card, Portfolio, Projects, Tasks)
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Workspace Metric Widgets */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8 no-print">
        <div className="p-4 rounded-xl bg-void-card border border-void-border">
          <div className="text-[10px] text-ink-muted uppercase">
            PORTFOLIO VIEWS
          </div>
          <div className="text-2xl font-bold text-ink mt-1">
            {member.portfolioViews.toLocaleString()}
          </div>
          <div className="text-[10px] text-circuit-green mt-0.5">
            askme.pk/portfolio/{member.username}
          </div>
        </div>

        <div className="p-4 rounded-xl bg-void-card border border-void-border">
          <div className="text-[10px] text-ink-muted uppercase">
            GITHUB STARS (LINKED)
          </div>
          <div className="text-2xl font-bold text-ink mt-1">{totalStars}</div>
          <div className="text-[10px] text-cyan-axon mt-0.5">
            {projectList.length} Submitted Repos
          </div>
        </div>

        <div className="p-4 rounded-xl bg-void-card border border-void-border">
          <div className="text-[10px] text-ink-muted uppercase">
            VERIFIED CREDENTIALS
          </div>
          <div className="text-2xl font-bold text-ink mt-1">
            {initialCertificates.length}
          </div>
          <div className="text-[10px] text-circuit-green mt-0.5">
            SHA-160 Anchored
          </div>
        </div>

        <div className="p-4 rounded-xl bg-void-card border border-void-border">
          <div className="text-[10px] text-ink-muted uppercase">
            PUBLICATIONS &amp; DRAFTS
          </div>
          <div className="text-2xl font-bold text-ink mt-1">
            {blogList.length}
          </div>
          <div className="text-[10px] text-ink-muted mt-0.5">
            IMAC Technical Press
          </div>
        </div>
      </div>

      {/* Tab Navigation */}
      <div className="flex border-b border-void-border mb-8 overflow-x-auto no-print">
        {(
          [
            { id: "id-card", label: "Digital Student ID", icon: CreditCard },
            {
              id: "tasks",
              label: `Task Board (${openTasksCount})`,
              icon: Kanban,
            },
            ...(canOpenInterviewDesk(member.rbacRole, effectivePermissions)
              ? [
                  {
                    id: "interviews" as const,
                    label: `Interview Desk (${initialInterviewApplications.length})`,
                    icon: ClipboardCheck,
                  },
                ]
              : []),
            {
              id: "notifications",
              label: `Notifications${unreadCount > 0 ? ` (${unreadCount})` : ""}`,
              icon: Bell,
            },
            { id: "portfolio", label: "Portfolio & Resume", icon: User },
            { id: "projects", label: "Submit Project", icon: Code },
            { id: "blogs", label: "Submit Article", icon: FileText },
            { id: "certificates", label: "Credential Vault", icon: Award },
          ] as Array<{
            id: DashboardTab;
            label: string;
            icon: React.ComponentType<{ className?: string }>;
          }>
        ).map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-5 py-3 border-b-2 font-medium flex items-center gap-2 whitespace-nowrap transition-colors ${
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

      {/* Interview Desk Workspace */}
      {activeTab === "interviews" &&
        canOpenInterviewDesk(member.rbacRole, effectivePermissions) && (
          <InterviewDeskWorkspace
            currentUser={member}
            initialApplications={initialInterviewApplications}
            wings={wings}
          />
        )}

      {/* Tab 2: Trello-Style Task Board */}
      {activeTab === "tasks" && (
        <TaskBoardWorkspace
          currentUser={member}
          initialTasks={tasksList}
          assignableTargets={assignableTargets}
          wings={wings}
          canAssignTasks={effectivePermissions.can_assign_tasks}
          preselectedAssignee={preselectedAssignee}
          onTasksChange={setTasksList}
          onNotifyTriggered={() => {
            window.dispatchEvent(new Event("axon-notifications-changed"));
          }}
        />
      )}

      {/* Tab 3: In-App Notifications Inbox */}
      {activeTab === "notifications" && (
        <div className="space-y-5 max-w-4xl">
          <div className="p-5 rounded-xl bg-void-card border border-void-border flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="font-mono text-[10px] uppercase tracking-widest text-cyan-axon mb-1">
                Inbox // Task &amp; Council Alerts
              </div>
              <h2 className="font-serif text-xl font-bold text-ink font-sans">
                Notifications &amp; Task Alerts
              </h2>
              <p className="text-ink-muted text-xs font-sans mt-0.5">
                Task assignments, overdue reminders, pending escalations, and completion updates.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div className="inline-flex rounded-lg border border-void-border bg-void-subtle p-0.5 font-mono text-[11px]">
                <button
                  type="button"
                  onClick={() => setNotifFilter("all")}
                  className={`px-3 py-1 rounded-md transition-colors ${
                    notifFilter === "all"
                      ? "bg-void-card text-ink font-bold shadow-sm"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  All ({notifications.length})
                </button>
                <button
                  type="button"
                  onClick={() => setNotifFilter("unread")}
                  className={`px-3 py-1 rounded-md transition-colors ${
                    notifFilter === "unread"
                      ? "bg-void-card text-cyan-axon font-bold shadow-sm"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  Unread ({unreadCount})
                </button>
              </div>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => handleMarkNotificationRead(undefined)}
                  className="px-3.5 py-2 rounded-lg border border-cyan-axon/40 bg-cyan-axon/10 hover:bg-cyan-axon/20 text-cyan-axon text-xs font-mono font-bold inline-flex items-center gap-1.5 transition-colors"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  <span>Mark All Read</span>
                </button>
              )}
            </div>
          </div>

          {(() => {
            const visibleNotifications =
              notifFilter === "unread"
                ? notifications.filter((n) => !n.isRead)
                : notifications;
            if (visibleNotifications.length === 0) {
              return (
                <div className="p-10 rounded-xl bg-void-card border border-void-border text-ink-muted text-center font-sans text-sm">
                  {notifFilter === "unread"
                    ? "All notifications have been read."
                    : "No notifications yet."}
                </div>
              );
            }
            return (
              <div className="space-y-3">
                {visibleNotifications.map((n) => {
                  const categoryLabel =
                    n.type === "task_overdue"
                      ? "Overdue Reminder"
                      : n.type === "task_completed"
                      ? "Completed"
                      : n.type === "task_pending"
                      ? "Escalation"
                      : "Assigned";
                  const categoryStyle =
                    n.type === "task_overdue"
                      ? "bg-red-500/15 text-red-500 border-red-500/30"
                      : n.type === "task_completed"
                      ? "bg-circuit-green/15 text-circuit-green border-circuit-green/30"
                      : n.type === "task_pending"
                      ? "bg-amber-500/15 text-amber-500 border-amber-500/30"
                      : "bg-cyan-axon/15 text-cyan-axon border-cyan-axon/30";
                  return (
                    <div
                      key={n.id}
                      className={`p-4 sm:p-5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors ${
                        n.isRead
                          ? "bg-void-card border-void-border opacity-80"
                          : "bg-cyan-axon/[0.04] border-cyan-axon/45"
                      }`}
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <span
                          className={`mt-1.5 w-2.5 h-2.5 rounded-full shrink-0 ${
                            n.isRead ? "bg-void-border" : "bg-cyan-axon"
                          }`}
                        />
                        <div className="space-y-1.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono">
                            <span
                              className={`px-2 py-0.5 rounded border font-bold uppercase ${categoryStyle}`}
                            >
                              {categoryLabel}
                            </span>
                            <span className="font-bold text-ink uppercase">
                              {n.title}
                            </span>
                            <span className="text-ink-muted">
                              • {n.createdAt.split("T")[0]}
                            </span>
                          </div>
                          <div className="font-sans text-sm text-ink leading-relaxed">
                            {n.message}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 pl-5 sm:pl-0">
                        {n.link && (
                          <Link
                            href={n.link}
                            onClick={() => {
                              if (!n.isRead) void handleMarkNotificationRead(n.id);
                              if (n.link.includes("tab=tasks")) {
                                setActiveTab("tasks");
                              }
                            }}
                            className="px-3.5 py-1.5 rounded-lg bg-void-subtle border border-void-border text-cyan-axon hover:border-cyan-axon text-[11px] font-mono font-bold"
                          >
                            Open
                          </Link>
                        )}
                        {!n.isRead && (
                          <button
                            type="button"
                            onClick={() => handleMarkNotificationRead(n.id)}
                            className="px-3 py-1.5 rounded-lg border border-void-border text-ink-muted hover:text-ink hover:border-cyan-axon text-[11px] font-mono"
                          >
                            Mark Read
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </div>
      )}

      {/* Tab 1: Digital ID Card */}
      {activeTab === "id-card" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-start">
          <div className="no-print">
            <div className="text-ink font-serif font-bold text-xl mb-2 font-sans">
              Institutional Member Credential
            </div>
            <p className="text-ink-muted text-xs leading-relaxed font-sans mb-6">
              Your AXN-26 credential embeds a scannable QR verification route to{" "}
              <code className="text-cyan-axon">askme.pk/verify</code> and
              supports PNG and vector PDF export.
            </p>

            <div className="p-4 rounded-lg bg-void-card border border-void-border space-y-2 mb-6">
              <div className="text-[10px] text-ink-muted uppercase">
                SPECIFICATIONS
              </div>
              <div>
                • Member ID:{" "}
                <span className="text-cyan-axon font-bold">
                  {member.memberId}
                </span>
              </div>
              <div>• Designation: {member.designation}</div>
              <div>• Directorate: {member.wing}</div>
              <div>• Chapter Node: {member.chapter}</div>
              {member.portalResponsibilities && (
                <div className="pt-2 border-t border-void-border text-slate-700 dark:text-slate-300">
                  • Scope: {member.portalResponsibilities}
                </div>
              )}
              <div className="pt-3 flex flex-wrap gap-2">
                <a
                  href={buildLinkedInCertificationUrl({
                    name: `${member.designation} — ${member.wing}`,
                    issueYear: 2026,
                    issueMonth: 10,
                    certId: member.memberId,
                  })}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-[#0A66C2] text-white font-sans text-xs font-semibold hover:opacity-90 transition-opacity"
                >
                  <LinkedInIcon className="w-3.5 h-3.5" />
                  <span>Add to LinkedIn</span>
                </a>
                <Link
                  href={`/verify?code=${encodeURIComponent(member.memberId)}`}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-void-subtle border border-void-border text-cyan-axon hover:border-cyan-axon font-mono text-[11px] font-semibold transition-colors"
                >
                  <span>Verify Seal</span>
                  <ExternalLink className="w-3 h-3" />
                </Link>
              </div>
            </div>

            {/* Password Governance Policy Banner */}
            <div className="p-4 rounded-lg bg-void-subtle border border-void-border space-y-2">
              <div className="flex items-center gap-2 text-cyan-axon text-[11px] font-bold uppercase">
                <Lock className="w-3.5 h-3.5" />
                <span>Password &amp; Credential Governance</span>
              </div>
              {canResetPasswords(member.rbacRole) ? (
                <p className="text-slate-700 dark:text-slate-300 text-[11px] font-sans leading-relaxed">
                  As{" "}
                  <strong className="text-ink">
                    {formatRbacLabel(member.rbacRole, organizationSettings)}
                  </strong>
                  , you hold exclusive authority to manage roles, wings, feature
                  toggles, and user passwords in the{" "}
                  <Link href="/admin" className="text-cyan-axon underline">
                    Executive Admin Console
                  </Link>
                  .
                </p>
              ) : (
                <p className="text-ink-muted text-[11px] font-sans leading-relaxed">
                  Self-service password resets are restricted by AXON security policy. To request a password change or reset, contact the AXON President (
                  <span className="text-ink font-mono">afeef@askme.pk</span>).
                </p>
              )}
            </div>
          </div>

          <div>
            <DigitalIdCard member={member} />
          </div>
        </div>
      )}

      {/* Tab 2: Portfolio Builder & Uploads */}
      {activeTab === "portfolio" && (
        <form
          onSubmit={handleSavePortfolio}
          className="p-8 rounded-xl bg-void-card border border-void-border space-y-6 max-w-4xl"
        >
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-void-border pb-4">
            <div>
              <h2 className="font-serif text-xl font-bold text-ink font-sans">
                Live Portfolio &amp; File Uploads
              </h2>
              <p className="text-ink-muted text-xs">
                Updates publish immediately to{" "}
                <Link
                  href={`/portfolio/${member.username}`}
                  className="text-cyan-axon underline"
                >
                  /portfolio/{member.username}
                </Link>
              </p>
            </div>
            {savedSuccess && (
              <span className="flex items-center gap-1 text-circuit-green font-bold">
                <CheckCircle className="w-4 h-4" />
                <span>Saved to Registry!</span>
              </span>
            )}
          </div>

          {uploadError && (
            <div className="p-3 rounded bg-red-500/10 border border-red-500/40 text-red-500 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{uploadError}</span>
            </div>
          )}

          {/* Avatar & Resume File Uploaders */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 rounded-lg bg-void-subtle border border-void-border">
            <div>
              <label className="block text-slate-700 dark:text-slate-300 mb-1.5 uppercase text-[11px]">
                Profile Portrait (PNG / JPEG / WebP)
              </label>
              <div className="flex items-center gap-3">
                <Image
                  src={avatarUrl}
                  alt={displayName || member.name}
                  width={44}
                  height={44}
                  className="w-11 h-11 rounded object-cover border border-void-border"
                />
                <label className="px-3 py-2 bg-void-card border border-void-border hover:border-cyan-axon text-ink rounded cursor-pointer flex items-center gap-1.5 text-[11px]">
                  <Upload className="w-3.5 h-3.5 text-cyan-axon" />
                  <span>
                    {uploadingAsset === "avatars"
                      ? "Uploading..."
                      : "Upload Avatar"}
                  </span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) =>
                      handleUploadFile(
                        e.target.files?.[0],
                        "avatars",
                        (url) => setAvatarUrl(url)
                      )
                    }
                  />
                </label>
              </div>
            </div>

            <div>
              <label className="block text-slate-700 dark:text-slate-300 mb-1.5 uppercase text-[11px]">
                Recruiter Resume (PDF, Max 5MB)
              </label>
              <div className="flex items-center gap-3">
                <label className="px-3 py-2 bg-void-card border border-void-border hover:border-cyan-axon text-ink rounded cursor-pointer flex items-center gap-1.5 text-[11px]">
                  <Upload className="w-3.5 h-3.5 text-circuit-green" />
                  <span>
                    {uploadingAsset === "resumes"
                      ? "Uploading..."
                      : "Upload Resume PDF"}
                  </span>
                  <input
                    type="file"
                    accept="application/pdf"
                    className="hidden"
                    onChange={(e) =>
                      handleUploadFile(
                        e.target.files?.[0],
                        "resumes",
                        (url) => setResumeUrl(url)
                      )
                    }
                  />
                </label>
                {resumeUrl && (
                  <a
                    href={resumeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-cyan-axon underline text-[11px] truncate max-w-[160px]"
                  >
                    PDF Attached →
                  </a>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-slate-700 dark:text-slate-300 mb-1.5 uppercase text-[11px]">
                Full Display Name *
              </label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full bg-void-400 border border-void-border rounded px-4 py-2.5 text-ink focus:outline-none focus:border-cyan-axon text-xs"
              />
            </div>

            <div>
              <label className="block text-slate-700 dark:text-slate-300 mb-1.5 uppercase text-[11px]">
                City / Location
              </label>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Lahore, Pakistan"
                className="w-full bg-void-400 border border-void-border rounded px-4 py-2.5 text-ink focus:outline-none focus:border-cyan-axon text-xs"
              />
            </div>

            <div>
              <label className="block text-slate-700 dark:text-slate-300 mb-1.5 uppercase text-[11px]">
                University Roll / Registration No.
              </label>
              <input
                type="text"
                value={rollNumber}
                onChange={(e) => setRollNumber(e.target.value)}
                className="w-full bg-void-400 border border-void-border rounded px-4 py-2.5 text-ink focus:outline-none focus:border-cyan-axon text-xs"
              />
            </div>

            <div>
              <label className="block text-slate-700 dark:text-slate-300 mb-1.5 uppercase text-[11px]">
                Academic Department
              </label>
              <input
                type="text"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full bg-void-400 border border-void-border rounded px-4 py-2.5 text-ink focus:outline-none focus:border-cyan-axon text-xs"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-slate-700 dark:text-slate-300 mb-1.5 uppercase text-[11px]">
                Professional Headline
              </label>
              <input
                type="text"
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                className="w-full bg-void-400 border border-void-border rounded px-4 py-2.5 text-ink focus:outline-none focus:border-cyan-axon text-xs"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-slate-700 dark:text-slate-300 mb-1.5 uppercase text-[11px]">
                Technical Bio / Story
              </label>
              <textarea
                rows={4}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                className="w-full bg-void-400 border border-void-border rounded px-4 py-3 text-ink focus:outline-none focus:border-cyan-axon text-xs font-sans leading-relaxed"
              />
            </div>

            <div>
              <label className="block text-slate-700 dark:text-slate-300 mb-1.5 uppercase text-[11px]">
                GitHub Username
              </label>
              <input
                type="text"
                value={githubUsername}
                onChange={(e) => setGithubUsername(e.target.value)}
                className="w-full bg-void-400 border border-void-border rounded px-4 py-2.5 text-ink focus:outline-none focus:border-cyan-axon text-xs"
              />
            </div>

            <div>
              <label className="block text-slate-700 dark:text-slate-300 mb-1.5 uppercase text-[11px]">
                LinkedIn Profile URL
              </label>
              <input
                type="text"
                value={linkedin}
                onChange={(e) => setLinkedin(e.target.value)}
                className="w-full bg-void-400 border border-void-border rounded px-4 py-2.5 text-ink focus:outline-none focus:border-cyan-axon text-xs"
              />
            </div>

            <div>
              <label className="block text-slate-700 dark:text-slate-300 mb-1.5 uppercase text-[11px]">
                X / Twitter Profile URL or @handle
              </label>
              <input
                type="text"
                value={xHandle}
                onChange={(e) => setXHandle(e.target.value)}
                placeholder="@handle"
                className="w-full bg-void-400 border border-void-border rounded px-4 py-2.5 text-ink focus:outline-none focus:border-cyan-axon text-xs"
              />
            </div>

            <div>
              <label className="block text-slate-700 dark:text-slate-300 mb-1.5 uppercase text-[11px]">
                Personal Website / Portfolio URL
              </label>
              <input
                type="text"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                placeholder="https://..."
                className="w-full bg-void-400 border border-void-border rounded px-4 py-2.5 text-ink focus:outline-none focus:border-cyan-axon text-xs"
              />
            </div>

            <div>
              <label className="block text-slate-700 dark:text-slate-300 mb-1.5 uppercase text-[11px]">
                Instagram Handle / URL
              </label>
              <input
                type="text"
                value={instagram}
                onChange={(e) => setInstagram(e.target.value)}
                placeholder="@handle"
                className="w-full bg-void-400 border border-void-border rounded px-4 py-2.5 text-ink focus:outline-none focus:border-cyan-axon text-xs"
              />
            </div>

            <div>
              <label className="block text-slate-700 dark:text-slate-300 mb-1.5 uppercase text-[11px]">
                Graduation Year
              </label>
              <input
                type="number"
                value={graduationYear}
                onChange={(e) => setGraduationYear(Number(e.target.value))}
                className="w-full bg-void-400 border border-void-border rounded px-4 py-2.5 text-ink focus:outline-none focus:border-cyan-axon text-xs"
              />
            </div>

            <div>
              <label className="block text-slate-700 dark:text-slate-300 mb-1.5 uppercase text-[11px]">
                Languages (comma separated)
              </label>
              <input
                type="text"
                value={languagesInput}
                onChange={(e) => setLanguagesInput(e.target.value)}
                className="w-full bg-void-400 border border-void-border rounded px-4 py-2.5 text-ink focus:outline-none focus:border-cyan-axon text-xs"
              />
            </div>

            <div>
              <label className="block text-slate-700 dark:text-slate-300 mb-1.5 uppercase text-[11px]">
                Frameworks (comma separated)
              </label>
              <input
                type="text"
                value={frameworksInput}
                onChange={(e) => setFrameworksInput(e.target.value)}
                className="w-full bg-void-400 border border-void-border rounded px-4 py-2.5 text-ink focus:outline-none focus:border-cyan-axon text-xs"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-slate-700 dark:text-slate-300 mb-1.5 uppercase text-[11px]">
                Systems &amp; Tools (comma separated)
              </label>
              <input
                type="text"
                value={systemsInput}
                onChange={(e) => setSystemsInput(e.target.value)}
                className="w-full bg-void-400 border border-void-border rounded px-4 py-2.5 text-ink focus:outline-none focus:border-cyan-axon text-xs"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-slate-700 dark:text-slate-300 mb-1.5 uppercase text-[11px]">
                Experience Timeline (Format per line: Period | Role | Organization | Highlight)
              </label>
              <textarea
                rows={3}
                value={timelineText}
                onChange={(e) => setTimelineText(e.target.value)}
                className="w-full bg-void-400 border border-void-border rounded px-4 py-2.5 text-ink focus:outline-none focus:border-cyan-axon text-xs font-mono"
              />
            </div>

            <div className="md:col-span-2">
              <label className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={internshipAvailable}
                  onChange={(e) => setInternshipAvailable(e.target.checked)}
                  className="accent-cyan-500"
                />
                <span>
                  Display &quot;Open to Collaborate / Internships&quot; badge on
                  public directory &amp; portfolio
                </span>
              </label>
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <Link
              href={`/portfolio/${member.username}`}
              className="px-4 py-2.5 bg-void-subtle border border-void-border text-ink hover:border-cyan-axon rounded"
            >
              View Live Portfolio
            </Link>
            <button
              type="submit"
              disabled={savingPortfolio}
              className="px-6 py-2.5 bg-cyan-axon text-white dark:text-[#07090E] font-bold uppercase rounded hover:opacity-90 transition-opacity flex items-center gap-2 disabled:opacity-60"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingPortfolio ? "Saving..." : "Save & Publish"}</span>
            </button>
          </div>
        </form>
      )}

      {/* Tab 3: Project Submission */}
      {activeTab === "projects" && (
        <div className="space-y-8">
          <div className="p-6 rounded-xl bg-void-card border border-void-border">
            <h2 className="font-serif text-lg font-bold text-ink mb-2 font-sans">
              Submit GitHub Project for Super Admin Review
            </h2>
            <p className="text-ink-muted text-xs mb-4">
              Paste your public GitHub repository URL directly (no GitHub OAuth
              login required). All member submissions enter{" "}
              <strong className="text-amber-600 dark:text-amber-400">Under Review</strong> until
              approved by the Super Admin.
            </p>

            {projError && (
              <div className="mb-4 p-3 rounded bg-red-500/10 border border-red-500/40 text-red-500 flex items-center gap-2">
                <AlertCircle className="w-4 h-4" />
                <span>{projError}</span>
              </div>
            )}
            {projMessage && (
              <div className="mb-4 p-3 rounded bg-circuit-green/10 border border-circuit-green/40 text-circuit-green flex items-center gap-2">
                <CheckCircle className="w-4 h-4" />
                <span>{projMessage}</span>
              </div>
            )}

            <form onSubmit={handleSyncProject} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1.5 uppercase text-[11px]">
                    GitHub Repository URL *
                  </label>
                  <input
                    type="text"
                    required
                    value={repoUrl}
                    onChange={(e) => setRepoUrl(e.target.value)}
                    placeholder="https://github.com/owner/repository"
                    className="w-full bg-void-400 border border-void-border rounded px-4 py-2.5 text-ink placeholder-slate-500 focus:outline-none focus:border-cyan-axon text-xs"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1.5 uppercase text-[11px]">
                    Custom Project Title (Optional)
                  </label>
                  <input
                    type="text"
                    value={projTitle}
                    onChange={(e) => setProjTitle(e.target.value)}
                    placeholder="Auto-filled from GitHub if blank"
                    className="w-full bg-void-400 border border-void-border rounded px-4 py-2.5 text-ink placeholder-slate-500 focus:outline-none focus:border-cyan-axon text-xs"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1.5 uppercase text-[11px]">
                    Live Demo URL (Optional)
                  </label>
                  <input
                    type="url"
                    value={projDemoUrl}
                    onChange={(e) => setProjDemoUrl(e.target.value)}
                    placeholder="https://demo.askme.pk"
                    className="w-full bg-void-400 border border-void-border rounded px-4 py-2.5 text-ink placeholder-slate-500 focus:outline-none focus:border-cyan-axon text-xs"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1.5 uppercase text-[11px]">
                    Tagged Directorate
                  </label>
                  <select
                    value={projWing}
                    onChange={(e) => setProjWing(e.target.value)}
                    className="w-full bg-void-400 border border-void-border rounded px-4 py-2.5 text-ink focus:outline-none focus:border-cyan-axon text-xs"
                  >
                    {wings.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1.5 uppercase text-[11px]">
                    Architecture Summary (Optional)
                  </label>
                  <input
                    type="text"
                    value={projArchitecture}
                    onChange={(e) => setProjArchitecture(e.target.value)}
                    placeholder="Technical design, benchmarks, stack..."
                    className="w-full bg-void-400 border border-void-border rounded px-4 py-2.5 text-ink placeholder-slate-500 focus:outline-none focus:border-cyan-axon text-xs"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 dark:text-slate-300 mb-1.5 uppercase text-[11px]">
                    Project Cover Image (Optional)
                  </label>
                  <div className="flex items-center gap-3">
                    <label className="px-3 py-2 bg-void-subtle border border-void-border hover:border-cyan-axon text-ink rounded cursor-pointer flex items-center gap-1.5 text-[11px]">
                      <Upload className="w-3.5 h-3.5 text-cyan-axon" />
                      <span>
                        {uploadingAsset === "project-covers"
                          ? "Uploading..."
                          : "Upload Cover"}
                      </span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) =>
                          handleUploadFile(
                            e.target.files?.[0],
                            "project-covers",
                            (url) => setProjCoverUrl(url)
                          )
                        }
                      />
                    </label>
                    {projCoverUrl && (
                      <span className="text-circuit-green text-[11px]">
                        Cover ready
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={syncingRepo}
                className="px-6 py-2.5 bg-cyan-axon text-white dark:text-[#07090E] font-bold uppercase rounded hover:opacity-90 transition-opacity flex items-center gap-2 disabled:opacity-60"
              >
                {syncingRepo ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Syncing GitHub API...</span>
                  </>
                ) : (
                  <>
                    <Plus className="w-4 h-4" />
                    <span>Submit Project for Approval</span>
                  </>
                )}
              </button>
            </form>
          </div>

          <div className="space-y-4">
            <div className="text-ink font-semibold uppercase text-[11px]">
              Your Submitted Repositories ({projectList.length})
            </div>
            {projectList.map((p) => (
              <div
                key={p.id}
                className="p-5 rounded-lg bg-void-card border border-void-border flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span
                      className={`text-[10px] px-2 py-0.5 rounded font-bold ${
                        p.status === "Verified & Active"
                          ? "bg-circuit-green/20 text-circuit-green"
                          : p.status === "Rejected"
                          ? "bg-red-500/20 text-red-500"
                          : "bg-amber-500/20 text-amber-600 dark:text-amber-400"
                      }`}
                    >
                      {p.status.toUpperCase()}
                    </span>
                    <span className="text-ink-muted">★ {p.stars}</span>
                  </div>
                  <div className="font-serif text-base font-bold text-ink font-sans">
                    {p.title}
                  </div>
                  <div className="text-ink-muted text-[11px] mt-0.5">
                    {p.githubRepo}
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <a
                    href={p.githubRepo}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 bg-void-subtle border border-void-border hover:border-cyan-axon text-ink rounded flex items-center gap-1.5"
                  >
                    <GitHubIcon className="w-3.5 h-3.5 text-cyan-axon" />
                    <span>GitHub</span>
                  </a>
                  {p.status === "Verified & Active" && (
                    <Link
                      href={`/projects/${p.slug}`}
                      className="px-3 py-1.5 bg-void-subtle border border-void-border hover:border-cyan-axon text-cyan-axon rounded"
                    >
                      View Live Listing
                    </Link>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab 4: Technical Blog Draft Submission */}
      {activeTab === "blogs" && (
        <div className="space-y-8">
          <form
            onSubmit={handleSubmitBlog}
            className="p-6 rounded-xl bg-void-card border border-void-border space-y-4 max-w-3xl"
          >
            <div>
              <h2 className="font-serif text-lg font-bold text-ink font-sans">
                Submit Engineering Monograph / Article Draft
              </h2>
              <p className="text-ink-muted text-xs">
                Supports Markdown headings and fenced code blocks. All submissions
                enter <strong className="text-amber-600 dark:text-amber-400">Pending Review</strong>{" "}
                for Super Admin publication approval.
              </p>
            </div>

            {blogError && (
              <div className="p-3 rounded bg-red-500/10 border border-red-500/40 text-red-500 flex items-center gap-2">
                <AlertCircle className="w-4 h-4" />
                <span>{blogError}</span>
              </div>
            )}

            {blogSuccess && (
              <div className="p-3 rounded bg-circuit-green/10 border border-circuit-green/40 text-circuit-green flex items-center gap-2">
                <CheckCircle className="w-4 h-4" />
                <span>{blogSuccess}</span>
              </div>
            )}

            <div>
              <label className="block text-slate-700 dark:text-slate-300 mb-1.5 uppercase text-[11px]">
                Article Title *
              </label>
              <input
                type="text"
                required
                value={blogTitle}
                onChange={(e) => setBlogTitle(e.target.value)}
                placeholder="e.g. Lock-Free Ring Buffers in Rust for Telemetry Ingestion"
                className="w-full bg-void-400 border border-void-border rounded px-4 py-2.5 text-ink focus:outline-none focus:border-cyan-axon text-xs"
              />
            </div>

            <div>
              <label className="block text-slate-700 dark:text-slate-300 mb-1.5 uppercase text-[11px]">
                Executive Summary *
              </label>
              <input
                type="text"
                required
                value={blogSummary}
                onChange={(e) => setBlogSummary(e.target.value)}
                placeholder="Concise 1-2 sentence technical abstract..."
                className="w-full bg-void-400 border border-void-border rounded px-4 py-2.5 text-ink focus:outline-none focus:border-cyan-axon text-xs"
              />
            </div>

            <div>
              <label className="block text-slate-700 dark:text-slate-300 mb-1.5 uppercase text-[11px]">
                Tags (comma separated)
              </label>
              <input
                type="text"
                value={blogTags}
                onChange={(e) => setBlogTags(e.target.value)}
                className="w-full bg-void-400 border border-void-border rounded px-4 py-2.5 text-ink focus:outline-none focus:border-cyan-axon text-xs"
              />
            </div>

            <div>
              <label className="block text-slate-700 dark:text-slate-300 mb-1.5 uppercase text-[11px]">
                Markdown Content *
              </label>
              <textarea
                rows={7}
                required
                value={blogContent}
                onChange={(e) => setBlogContent(e.target.value)}
                placeholder="### Architecture Overview"
                className="w-full bg-void-400 border border-void-border rounded px-4 py-3 text-ink focus:outline-none focus:border-cyan-axon text-xs font-mono"
              />
            </div>

            <button
              type="submit"
              disabled={submittingBlog}
              className="px-6 py-2.5 bg-cyan-axon text-white dark:text-[#07090E] font-bold uppercase rounded hover:opacity-90 transition-opacity disabled:opacity-60"
            >
              {submittingBlog ? "Submitting..." : "Submit Draft for Review"}
            </button>
          </form>

          <div className="space-y-3">
            <div className="text-ink font-semibold uppercase text-[11px]">
              Your Submitted Articles ({blogList.length})
            </div>
            {blogList.map((b) => (
              <div
                key={b.id}
                className="p-4 rounded-lg bg-void-card border border-void-border flex items-center justify-between gap-4"
              >
                <div>
                  <span
                    className={`text-[10px] px-2 py-0.5 rounded font-bold ${
                      b.status === "Published"
                        ? "bg-circuit-green/20 text-circuit-green"
                        : b.status === "Rejected"
                        ? "bg-red-500/20 text-red-500"
                        : "bg-amber-500/20 text-amber-600 dark:text-amber-400"
                    }`}
                  >
                    {b.status.toUpperCase()}
                  </span>
                  <div className="font-serif text-base font-bold text-ink mt-1 font-sans">
                    {b.title}
                  </div>
                </div>
                {b.status === "Published" && (
                  <Link
                    href={`/blogs/${b.slug}`}
                    className="px-3 py-1.5 bg-void-subtle border border-void-border hover:border-cyan-axon text-cyan-axon rounded shrink-0"
                  >
                    Read Live
                  </Link>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab 5: Certificates Vault */}
      {activeTab === "certificates" && (
        <div className="space-y-4">
          <div className="text-ink font-semibold uppercase text-[11px]">
            Your Cryptographically Sealed Certificates ({initialCertificates.length})
          </div>
          {initialCertificates.length === 0 ? (
            <div className="p-8 rounded-xl bg-void-card border border-void-border text-ink-muted flex items-center gap-2">
              <Clock className="w-4 h-4" />
              <span>No certificates issued to your Member ID yet.</span>
            </div>
          ) : (
            initialCertificates.map((cert) => (
              <div
                key={cert.certCode}
                className="p-6 rounded-xl bg-void-card border border-circuit-green/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div>
                  <div className="flex items-center gap-2 text-circuit-green font-bold mb-1">
                    <ShieldCheck className="w-4 h-4" />
                    <span>STATUS: {cert.status}</span>
                    <span className="opacity-40">•</span>
                    <span className="text-cyan-axon">{cert.certCode}</span>
                  </div>
                  <div className="font-serif text-lg font-bold text-ink font-sans">
                    {cert.eventOrRole}
                  </div>
                  <div className="text-ink-muted text-[11px] mt-1">
                    Issued: {cert.issueDate} {"//"} Authority:{" "}
                    {cert.issuerAuthority}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {cert.status === "Active" && (
                    <a
                      href={buildLinkedInUrlFromCertificate(cert)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0A66C2] hover:opacity-90 text-white font-sans text-xs font-semibold rounded transition-opacity"
                    >
                      <LinkedInIcon className="w-3.5 h-3.5" />
                      <span>Add to LinkedIn</span>
                    </a>
                  )}
                  <Link
                    href={`/verify?code=${encodeURIComponent(cert.certCode)}`}
                    className="px-4 py-2 bg-void-subtle border border-cyan-axon text-cyan-axon hover:bg-cyan-axon hover:text-white dark:hover:text-[#07090E] rounded font-semibold transition-colors text-center shrink-0"
                  >
                    Open Verification Seal
                  </Link>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
