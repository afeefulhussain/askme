"use client";

import React, { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowUpRight,
  Award,
  Check,
  Copy,
  Download,
  FileText,
  Globe,
  Mail,
  MapPin,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  GitHubIcon,
  InstagramIcon,
  LinkedInIcon,
  XBrandIcon,
} from "@/components/BrandIcons";
import ThemeToggle from "@/components/ThemeToggle";
import { buildLinkedInUrlFromCertificate } from "@/lib/linkedin";
import type {
  MemberPortfolioProfile,
  MemberPortfolioProject,
} from "@/lib/types";

interface Props {
  profile: MemberPortfolioProfile;
  isDemo?: boolean;
}

function legacyCopy(text: string): boolean {
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.cssText =
    "position:fixed;inset-block-start:-9999px;inset-inline-start:-9999px;opacity:0;";
  document.body.appendChild(textarea);
  const range = document.createRange();
  range.selectNodeContents(textarea);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
  textarea.setSelectionRange(0, text.length);
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  selection?.removeAllRanges();
  document.body.removeChild(textarea);
  return ok;
}

export default function PortfolioProfileClient({
  profile,
  isDemo = false,
}: Props) {
  const [selectedProject, setSelectedProject] =
    useState<MemberPortfolioProject | null>(null);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [copiedEmail, setCopiedEmail] = useState(false);
  const [liveStatusMsg, setLiveStatusMsg] = useState("");
  const [atsViewMode, setAtsViewMode] = useState(false);
  const copyTimerRef = useRef<number | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  const hasWork = profile.projects.length > 0;
  const hasSkills = profile.skills.length > 0;
  const hasExperience = profile.experience.length > 0;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (selectedProject) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [selectedProject]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleNativeClose = () => {
      setSelectedProject(null);
    };

    const handleBackdropClick = (event: MouseEvent) => {
      if (event.target !== dialog) return;
      const { clientX: x, clientY: y } = event;
      const rect = dialog.getBoundingClientRect();
      if (
        x < rect.left ||
        x > rect.right ||
        y < rect.top ||
        y > rect.bottom
      ) {
        dialog.close();
      }
    };

    dialog.addEventListener("close", handleNativeClose);
    dialog.addEventListener("click", handleBackdropClick);
    return () => {
      dialog.removeEventListener("close", handleNativeClose);
      dialog.removeEventListener("click", handleBackdropClick);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const handleCopyEmail = async () => {
    let copied = false;
    try {
      await navigator.clipboard.writeText(profile.email);
      copied = true;
    } catch {
      copied = legacyCopy(profile.email);
    }

    if (copied) {
      if (copyTimerRef.current) {
        window.clearTimeout(copyTimerRef.current);
      }
      setCopiedEmail(true);
      setLiveStatusMsg((prev) =>
        prev === "Email address copied to clipboard."
          ? "Email address copied to clipboard.\u00A0"
          : "Email address copied to clipboard."
      );
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedEmail(false);
        setLiveStatusMsg("");
      }, 2000);
    }
  };

  const handlePrintCv = () => {
    setLiveStatusMsg("Opening ATS Resume PDF export dialog.");
    window.print();
  };

  const renderCvButton = (compact = false) => {
    const className = compact
      ? "inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full bg-[#FAF9F6] dark:bg-[#141B29] border border-[#D1D5DB] dark:border-[#334155] text-sm font-medium text-[#0F172A] dark:text-[#F8FAFC] hover:border-[#0F172A] dark:hover:border-cyan-axon transition-colors"
      : "inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white dark:bg-[#0D121D] border border-[#D1D5DB] dark:border-[#334155] text-sm font-medium text-[#0F172A] dark:text-[#F8FAFC] hover:border-[#0F172A] dark:hover:border-cyan-axon transition-colors";

    return (
      <>
        <button
          type="button"
          onClick={handlePrintCv}
          title="Export clean single-column International ATS Resume PDF"
          className={className}
        >
          <Download className="w-4 h-4 text-[#64748B] dark:text-slate-400" />
          <span>Download CV</span>
        </button>
        {!compact && (
          <button
            type="button"
            onClick={() => setAtsViewMode((prev) => !prev)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-white dark:bg-[#0D121D] border border-[#D1D5DB] dark:border-[#334155] text-sm font-medium text-[#0F172A] dark:text-[#F8FAFC] hover:border-[#0F172A] dark:hover:border-cyan-axon transition-colors"
          >
            <FileText className="w-4 h-4 text-[#64748B] dark:text-slate-400" />
            <span>{atsViewMode ? "Editorial View" : "ATS Resume"}</span>
          </button>
        )}
      </>
    );
  };

  const socialItems = [
    profile.socials.github
      ? {
          label: "GitHub",
          href: profile.socials.github,
          icon: GitHubIcon,
        }
      : null,
    profile.socials.linkedin
      ? {
          label: "LinkedIn",
          href: profile.socials.linkedin,
          icon: LinkedInIcon,
        }
      : null,
    profile.socials.x
      ? {
          label: "X",
          href: profile.socials.x.startsWith("http")
            ? profile.socials.x
            : `https://x.com/${profile.socials.x.replace(/^@/, "")}`,
          icon: XBrandIcon,
        }
      : null,
    profile.socials.instagram
      ? {
          label: "Instagram",
          href: profile.socials.instagram.startsWith("http")
            ? profile.socials.instagram
            : `https://instagram.com/${profile.socials.instagram.replace(/^@/, "")}`,
          icon: InstagramIcon,
        }
      : null,
    profile.socials.website
      ? {
          label: "Website",
          href: profile.socials.website,
          icon: Globe,
        }
      : null,
  ].filter(Boolean) as Array<{
    label: string;
    href: string;
    icon: React.ComponentType<{ className?: string }>;
  }>;

  return (
    <div className="min-h-screen bg-[#FAF9F6] dark:bg-[#0A0D14] print:bg-white text-[#0F172A] dark:text-[#F8FAFC] print:text-[#0F172A] font-sans selection:bg-[#0F172A] selection:text-[#FAF9F6] dark:selection:bg-cyan-axon dark:selection:text-[#07090E]">
      <span role="status" className="sr-only">
        {liveStatusMsg}
      </span>

      {/* SECTION 1: Minimal Top Nav Bar */}
      <header className="no-print sticky top-0 z-30 border-b border-[#E5E7EB] dark:border-[#1E2738] bg-[#FAF9F6]/90 dark:bg-[#0A0D14]/90 backdrop-blur-md">
        <div className="max-w-5xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/talent"
              className="inline-flex items-center justify-center w-8 h-8 rounded-full border border-[#D1D5DB] dark:border-[#334155] bg-white dark:bg-[#0D121D] text-xs font-mono font-semibold text-[#0F172A] dark:text-[#F8FAFC] hover:border-[#0F172A] dark:hover:border-cyan-axon transition-colors shrink-0"
              title="Back to AXON Verified Talent Directory"
            >
              {profile.initials}
            </Link>
            <span className="font-medium text-sm text-[#0F172A] dark:text-[#F8FAFC] truncate">
              {profile.fullName}
            </span>
            {isDemo && (
              <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-full border border-[#D1D5DB] dark:border-[#1E2738] bg-white dark:bg-[#0D121D] font-mono text-[10px] text-[#475569] dark:text-slate-400">
                Demo Profile
              </span>
            )}
          </div>

          <nav
            aria-label="Portfolio sections"
            className="hidden md:flex items-center gap-6 text-sm text-[#475569] dark:text-slate-400"
          >
            {hasWork && (
              <a
                href="#work"
                className="hover:text-[#0F172A] dark:hover:text-white transition-colors"
              >
                Work
              </a>
            )}
            <a
              href="#about"
              className="hover:text-[#0F172A] dark:hover:text-white transition-colors"
            >
              About
            </a>
            {hasExperience && (
              <a
                href="#experience"
                className="hover:text-[#0F172A] dark:hover:text-white transition-colors"
              >
                Experience
              </a>
            )}
            <a
              href="#contact"
              className="hover:text-[#0F172A] dark:hover:text-white transition-colors"
            >
              Contact
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <ThemeToggle compact />
            <a
              href="#contact"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#0F172A] dark:bg-white text-white dark:text-[#0A0D14] text-xs font-medium hover:opacity-90 transition-opacity"
            >
              Get in touch
            </a>
          </div>
        </div>
      </header>

      <main
        className={`${
          atsViewMode ? "hidden" : "block"
        } print:hidden max-w-5xl mx-auto px-5 sm:px-8 pt-14 sm:pt-20 pb-20 space-y-20 sm:space-y-24`}
      >
        {/* SECTION 2: Editorial Hero */}
        <section className="space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-center gap-5">
            <div className="relative w-20 h-20 sm:w-24 sm:h-24 rounded-full overflow-hidden border border-[#E5E7EB] dark:border-[#1E2738] bg-white dark:bg-[#0D121D] flex items-center justify-center shrink-0">
              {profile.avatarUrl && !avatarFailed ? (
                <Image
                  src={profile.avatarUrl}
                  alt={profile.fullName}
                  width={96}
                  height={96}
                  className="w-full h-full object-cover"
                  priority
                  onError={() => setAvatarFailed(true)}
                />
              ) : (
                <span className="font-serif text-2xl font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                  {profile.initials}
                </span>
              )}
            </div>

            <div className="space-y-2.5">
              <div className="inline-flex flex-wrap items-center gap-2 px-3 py-1 rounded-full bg-white dark:bg-[#0D121D] border border-[#E5E7EB] dark:border-[#1E2738] text-xs text-[#475569] dark:text-slate-300">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400" />
                <span>{profile.statusBadge}</span>
                {profile.memberId && (
                  <span className="font-mono text-[11px] text-[#64748B] dark:text-slate-400 border-l border-[#E5E7EB] dark:border-[#1E2738] pl-2">
                    {profile.memberId}
                  </span>
                )}
              </div>

              {profile.location && (
                <p className="flex items-center gap-1.5 text-xs text-[#64748B] dark:text-slate-400">
                  <MapPin className="w-3.5 h-3.5" />
                  <span>{profile.location}</span>
                  {profile.department && <span>· {profile.department}</span>}
                </p>
              )}
            </div>
          </div>

          <div className="max-w-3xl space-y-5">
            <h1 className="text-3xl sm:text-5xl font-semibold tracking-tight text-[#0F172A] dark:text-[#F8FAFC] leading-[1.12]">
              {profile.headline}
            </h1>
            <p className="text-base sm:text-lg text-[#475569] dark:text-slate-300 leading-relaxed max-w-2xl">
              {profile.bio}{" "}
              <span className="font-serif italic text-[#0F172A] dark:text-white">
                Verified under AXON Institutional Governance.
              </span>
            </p>
          </div>

          <div className="no-print flex flex-wrap items-center gap-3">
            {hasWork ? (
              <a
                href="#work"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#0F172A] dark:bg-white text-white dark:text-[#0A0D14] text-sm font-medium hover:opacity-90 transition-opacity"
              >
                View Selected Work
                <ArrowUpRight className="w-4 h-4" />
              </a>
            ) : (
              <a
                href={`mailto:${profile.email}`}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#0F172A] dark:bg-white text-white dark:text-[#0A0D14] text-sm font-medium hover:opacity-90 transition-opacity"
              >
                <Mail className="w-4 h-4" />
                Email {profile.fullName.split(" ")[0]}
              </a>
            )}

            <button
              type="button"
              onClick={handleCopyEmail}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white dark:bg-[#0D121D] border border-[#D1D5DB] dark:border-[#334155] text-sm font-medium text-[#0F172A] dark:text-[#F8FAFC] hover:border-[#0F172A] dark:hover:border-cyan-axon transition-colors"
            >
              {copiedEmail ? (
                <>
                  <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Email Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4 text-[#64748B] dark:text-slate-400" />
                  <span>Copy Email</span>
                </>
              )}
            </button>

            {renderCvButton(false)}
          </div>
        </section>

        {/* SECTION 3: Selected Work / Projects Showcase */}
        {hasWork && (
          <section id="work" className="scroll-mt-24 space-y-6">
            <div className="flex items-end justify-between border-b border-[#E5E7EB] dark:border-[#1E2738] pb-4">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-widest text-[#64748B] dark:text-slate-400">
                  01 / Selected Work
                </p>
                <h2 className="mt-1 text-2xl sm:text-3xl font-semibold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
                  Systems &amp; Engineering Artifacts
                </h2>
              </div>
              <span className="text-xs font-mono text-[#64748B] dark:text-slate-400">
                {profile.projects.length}{" "}
                {profile.projects.length === 1 ? "case study" : "case studies"}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {profile.projects.map((project) => (
                <article
                  key={project.id}
                  className="group rounded-2xl border border-[#E5E7EB] dark:border-[#1E2738] bg-white dark:bg-[#0D121D] overflow-hidden transition-all duration-200 hover:-translate-y-0.5 hover:border-[#CBD5E1] dark:hover:border-[#334155] flex flex-col"
                >
                  {project.thumbnailUrl && (
                    <button
                      type="button"
                      onClick={() => setSelectedProject(project)}
                      className="relative w-full aspect-[16/10] bg-[#F1F5F9] dark:bg-[#141B29] overflow-hidden border-b border-[#E5E7EB] dark:border-[#1E2738] text-left block focus:outline-none"
                      aria-label={`Inspect project details for ${project.title}`}
                    >
                      <Image
                        src={project.thumbnailUrl}
                        alt={`${project.title} preview`}
                        width={640}
                        height={400}
                        loading="lazy"
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                      />
                    </button>
                  )}

                  <div className="p-6 flex-1 flex flex-col justify-between space-y-5">
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between text-xs text-[#64748B] dark:text-slate-400">
                        <span>{project.category}</span>
                        <span className="font-mono">{project.year}</span>
                      </div>

                      <h3 className="text-lg font-semibold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
                        <button
                          type="button"
                          onClick={() => setSelectedProject(project)}
                          className="text-left hover:underline decoration-[#94A3B8] underline-offset-4"
                        >
                          {project.title}
                        </button>
                      </h3>

                      <p className="text-sm text-[#475569] dark:text-slate-300 leading-relaxed line-clamp-2">
                        {project.summary}
                      </p>
                    </div>

                    <div className="space-y-4">
                      {project.tags.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {project.tags.slice(0, 5).map((tag) => (
                            <span
                              key={tag}
                              className="px-2.5 py-0.5 rounded-full bg-[#FAF9F6] dark:bg-[#141B29] border border-[#E5E7EB] dark:border-[#1E2738] text-[11px] font-medium text-[#475569] dark:text-slate-300"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="flex items-center justify-between pt-3 border-t border-[#F1F5F9] dark:border-[#1E2738] text-xs font-medium">
                        <button
                          type="button"
                          onClick={() => setSelectedProject(project)}
                          className="inline-flex items-center gap-1 text-[#0F172A] dark:text-[#F8FAFC] hover:opacity-75"
                        >
                          Read details
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>

                        <div className="flex items-center gap-4 text-[#475569] dark:text-slate-400">
                          {project.liveUrl && (
                            <a
                              href={project.liveUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="hover:text-[#0F172A] dark:hover:text-white"
                            >
                              Live ↗
                            </a>
                          )}
                          {project.repoUrl && (
                            <a
                              href={project.repoUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="hover:text-[#0F172A] dark:hover:text-white"
                            >
                              Source ↗
                            </a>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        {/* SECTION 4: Capabilities / Skills */}
        {hasSkills && (
          <section id="about" className="scroll-mt-24 space-y-6">
            <div className="border-b border-[#E5E7EB] dark:border-[#1E2738] pb-4">
              <p className="font-mono text-[11px] uppercase tracking-widest text-[#64748B] dark:text-slate-400">
                02 / Capabilities
              </p>
              <h2 className="mt-1 text-2xl sm:text-3xl font-semibold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
                Technical Disciplines &amp; Tooling
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {profile.skills.map((group) => (
                <div
                  key={group.group}
                  className="p-5 rounded-2xl border border-[#E5E7EB] dark:border-[#1E2738] bg-white dark:bg-[#0D121D] space-y-3"
                >
                  <h3 className="text-xs font-mono uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                    {group.group}
                  </h3>
                  <div className="flex flex-wrap gap-1.5">
                    {group.items.map((item) => (
                      <span
                        key={item}
                        className="px-2.5 py-1 rounded-md bg-[#FAF9F6] dark:bg-[#141B29] border border-[#E5E7EB] dark:border-[#1E2738] text-xs text-[#0F172A] dark:text-[#F8FAFC]"
                      >
                        {item}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* SECTION 5: About & Experience Timeline */}
        {hasExperience && (
          <section id="experience" className="scroll-mt-24 space-y-6">
            <div className="border-b border-[#E5E7EB] dark:border-[#1E2738] pb-4">
              <p className="font-mono text-[11px] uppercase tracking-widest text-[#64748B] dark:text-slate-400">
                03 / Experience &amp; Provenance
              </p>
              <h2 className="mt-1 text-2xl sm:text-3xl font-semibold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
                Roles,{" "}
                <span className="font-serif italic font-normal">
                  Endorsements
                </span>{" "}
                &amp; Background
              </h2>
            </div>

            <div className="divide-y divide-[#E5E7EB] dark:divide-[#1E2738] rounded-2xl border border-[#E5E7EB] dark:border-[#1E2738] bg-white dark:bg-[#0D121D]">
              {profile.experience.map((item, idx) => (
                <div
                  key={`${item.role}-${idx}`}
                  className="p-6 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                >
                  <div className="space-y-1.5 max-w-2xl">
                    <h3 className="text-base font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                      {item.role}
                    </h3>
                    <p className="text-sm text-[#475569] dark:text-slate-400">
                      {item.organization}
                    </p>
                    {item.highlights.length > 0 && (
                      <ul className="pt-2 space-y-1 text-sm text-[#475569] dark:text-slate-300">
                        {item.highlights.map((hl, hIdx) => (
                          <li key={hIdx} className="leading-relaxed">
                            — {hl}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <span className="font-mono text-xs text-[#64748B] dark:text-slate-400 shrink-0">
                    {item.period}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* SECTION 5B: Verified Credentials & Certifications + Add to LinkedIn */}
        {(() => {
          const certsToRender =
            profile.certificates && profile.certificates.length > 0
              ? profile.certificates
              : profile.memberId
              ? [
                  {
                    certCode: profile.memberId,
                    eventOrRole: `${profile.statusBadge}`,
                    issueDate: "2026-10-01",
                    type: "Leadership Appointment",
                  },
                ]
              : [];
          if (certsToRender.length === 0) return null;
          return (
            <section id="credentials" className="scroll-mt-24 space-y-6">
              <div className="border-b border-[#E5E7EB] dark:border-[#1E2738] pb-4 flex items-end justify-between gap-4">
                <div>
                  <p className="font-mono text-[11px] uppercase tracking-widest text-[#64748B] dark:text-slate-400">
                    Credentials &amp; Seals
                  </p>
                  <h2 className="mt-1 text-2xl sm:text-3xl font-semibold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
                    Verified{" "}
                    <span className="font-serif italic font-normal">
                      Certifications
                    </span>
                  </h2>
                </div>
                <span className="text-xs font-mono text-[#64748B] dark:text-slate-400">
                  {certsToRender.length} active
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {certsToRender.map((cert) => (
                  <div
                    key={cert.certCode}
                    className="p-5 rounded-2xl border border-[#E5E7EB] dark:border-[#1E2738] bg-white dark:bg-[#0D121D] flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                        <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-semibold">
                          <Award className="w-3.5 h-3.5" />
                          <span>{cert.type}</span>
                        </span>
                        <span className="text-[#475569] dark:text-slate-400">
                          {cert.issueDate}
                        </span>
                      </div>
                      <h3 className="text-base font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                        {cert.eventOrRole}
                      </h3>
                      <div className="text-xs font-mono text-[#0284C7] dark:text-cyan-axon">
                        ID: {cert.certCode}
                      </div>
                    </div>

                    <div className="no-print flex flex-wrap items-center gap-2 pt-2 border-t border-[#E5E7EB] dark:border-[#1E2738]">
                      <a
                        href={buildLinkedInUrlFromCertificate(cert)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#0A66C2] text-white text-xs font-medium hover:opacity-90 transition-opacity"
                      >
                        <LinkedInIcon className="w-3.5 h-3.5" />
                        <span>Add to LinkedIn</span>
                      </a>
                      <Link
                        href={`/verify?code=${encodeURIComponent(cert.certCode)}`}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-[#D1D5DB] dark:border-[#334155] text-xs font-medium text-[#0F172A] dark:text-[#F8FAFC] hover:border-[#0F172A] dark:hover:border-cyan-axon transition-colors"
                      >
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        <span>Verify Seal</span>
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          );
        })()}

        {/* SECTION 6: Contact CTA Card & Minimal Footer */}
        <section id="contact" className="scroll-mt-24 space-y-10">
          <div className="p-8 sm:p-10 rounded-2xl border border-[#E5E7EB] dark:border-[#1E2738] bg-white dark:bg-[#0D121D] flex flex-col md:flex-row md:items-center justify-between gap-8">
            <div className="space-y-3 max-w-xl">
              <p className="font-mono text-[11px] uppercase tracking-widest text-[#64748B] dark:text-slate-400">
                04 / Direct Contact
              </p>
              <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
                Open to technical{" "}
                <span className="font-serif italic font-normal">
                  collaboration
                </span>{" "}
                and engineering roles.
              </h2>
              <p className="text-sm text-[#475569] dark:text-slate-300">
                Reach out directly via{" "}
                <span className="font-mono text-[#0F172A] dark:text-white">
                  {profile.email}
                </span>
                {profile.chapter ? ` · ${profile.chapter}` : ""}.
              </p>
            </div>

            <div className="no-print flex flex-col sm:flex-row md:flex-col items-stretch sm:items-center md:items-end gap-3 shrink-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <a
                  href={`mailto:${profile.email}`}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-[#0F172A] dark:bg-white text-white dark:text-[#0A0D14] text-sm font-medium hover:opacity-90 transition-opacity"
                >
                  <Mail className="w-4 h-4" />
                  Send Email
                </a>
                <button
                  type="button"
                  onClick={handleCopyEmail}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full bg-[#FAF9F6] dark:bg-[#141B29] border border-[#D1D5DB] dark:border-[#334155] text-sm font-medium text-[#0F172A] dark:text-[#F8FAFC] hover:border-[#0F172A] dark:hover:border-cyan-axon transition-colors"
                >
                  {copiedEmail ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4 text-[#64748B] dark:text-slate-400" />
                      <span>Copy Address</span>
                    </>
                  )}
                </button>
                {renderCvButton(true)}
              </div>

              {socialItems.length > 0 && (
                <div className="flex items-center gap-2 pt-1">
                  {socialItems.map((social) => {
                    const Icon = social.icon;
                    return (
                      <a
                        key={social.label}
                        href={social.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={social.label}
                        className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-[#E5E7EB] dark:border-[#1E2738] bg-[#FAF9F6] dark:bg-[#141B29] text-[#475569] dark:text-slate-300 hover:text-[#0F172A] dark:hover:text-white transition-colors"
                      >
                        <Icon className="w-4 h-4" />
                      </a>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <footer className="border-t border-[#E5E7EB] dark:border-[#1E2738] pt-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#64748B] dark:text-slate-400">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#0F172A] dark:text-cyan-axon" />
              <span>
                {profile.fullName} · Verified AXON Network Portfolio (askme.pk)
              </span>
            </div>
            <div className="no-print flex items-center gap-5">
              <Link
                href="/talent"
                className="hover:text-[#0F172A] dark:hover:text-white"
              >
                All Members
              </Link>
              <Link
                href="/verify"
                className="hover:text-[#0F172A] dark:hover:text-white"
              >
                Verify Credential
              </Link>
              <Link
                href="/"
                className="hover:text-[#0F172A] dark:hover:text-white"
              >
                AXON Portal
              </Link>
            </div>
          </footer>
        </section>
      </main>

      {/* International Single-Column ATS Resume Builder Template (Live Preview & Clean A4 Print/PDF) */}
      <div
        className={`${
          atsViewMode ? "block" : "hidden"
        } print:block max-w-[820px] mx-auto px-5 sm:px-8 py-10 print:p-0 print:max-w-none`}
      >
        <div className="no-print mb-6 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-mono text-[#475569] dark:text-slate-400">
            INTERNATIONAL ATS SINGLE-COLUMN RESUME TEMPLATE
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setAtsViewMode(false)}
              className="px-4 py-2 rounded-full border border-[#D1D5DB] dark:border-[#334155] text-xs font-medium text-[#0F172A] dark:text-[#F8FAFC] hover:border-cyan-axon"
            >
              Back to Editorial View
            </button>
            <button
              type="button"
              onClick={handlePrintCv}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#0F172A] dark:bg-white text-white dark:text-[#0A0D14] text-xs font-medium hover:opacity-90"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Clean ATS PDF</span>
            </button>
          </div>
        </div>

        <article
          id="axon-ats-resume"
          className="bg-white text-[#0F172A] font-sans p-8 sm:p-12 print:p-0 border border-[#E5E7EB] print:border-0 rounded-xl print:rounded-none shadow-sm print:shadow-none leading-relaxed"
        >
          {/* ATS Header — Single Column Centered/Linear, Zero Icons/Graphics */}
          <header className="border-b-2 border-[#0F172A] pb-4 mb-5">
            <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight uppercase text-[#0F172A]">
              {profile.fullName}
            </h1>
            <p className="text-[13px] font-medium text-[#334155] mt-0.5">
              {profile.headline}
            </p>
            <p className="text-[11.5px] text-[#334155] mt-2 leading-normal">
              {[
                profile.location,
                profile.email,
                profile.socials.linkedin,
                profile.socials.github,
                profile.socials.website,
                profile.memberId ? `AXON ID: ${profile.memberId}` : null,
              ]
                .filter(Boolean)
                .join("  |  ")}
            </p>
          </header>

          {/* 1. Summary */}
          <section className="mb-5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#0F172A] border-b border-[#CBD5E1] pb-1 mb-2">
              Professional Summary
            </h2>
            <p className="text-[12.5px] text-[#1E293B] leading-relaxed">
              {profile.bio}
            </p>
          </section>

          {/* 2. Experience & Leadership Roles */}
          {(() => {
            const eduSet = new Set(
              (profile.education || []).map(
                (edu) => `${edu.degree.toLowerCase()}::${edu.institution.toLowerCase()}`
              )
            );
            const workItems = profile.experience.filter(
              (exp) =>
                !eduSet.has(
                  `${exp.role.toLowerCase()}::${exp.organization.toLowerCase()}`
                )
            );
            if (workItems.length === 0) return null;
            return (
              <section className="mb-5">
                <h2 className="text-xs font-bold uppercase tracking-wider text-[#0F172A] border-b border-[#CBD5E1] pb-1 mb-2.5">
                  Experience &amp; Leadership
                </h2>
                <div className="space-y-3">
                  {workItems.map((exp, idx) => (
                    <div key={`${exp.role}-${idx}`} className="break-inside-avoid">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h3 className="text-[13px] font-bold text-[#0F172A]">
                          {exp.role} — <span className="font-normal">{exp.organization}</span>
                        </h3>
                        <span className="text-[11.5px] text-[#475569] shrink-0">
                          {exp.period}
                        </span>
                      </div>
                      {exp.highlights.length > 0 && (
                        <ul className="list-disc pl-5 mt-1 space-y-0.5 text-[12px] text-[#1E293B]">
                          {exp.highlights.map((h, hIdx) => (
                            <li key={hIdx}>{h}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            );
          })()}

          {/* 3. Projects */}
          {profile.projects.length > 0 && (
            <section className="mb-5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-[#0F172A] border-b border-[#CBD5E1] pb-1 mb-2.5">
                Selected Projects
              </h2>
              <div className="space-y-3">
                {profile.projects.map((proj) => (
                  <div key={proj.id} className="break-inside-avoid">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h3 className="text-[13px] font-bold text-[#0F172A]">
                        {proj.title}
                        {proj.role ? (
                          <span className="font-normal"> — {proj.role}</span>
                        ) : null}
                      </h3>
                      <span className="text-[11.5px] text-[#475569] shrink-0">
                        {proj.year}
                      </span>
                    </div>
                    <p className="text-[12px] text-[#1E293B] mt-0.5">
                      {proj.description || proj.summary}
                    </p>
                    {proj.tags.length > 0 && (
                      <p className="text-[11.5px] text-[#334155] mt-0.5">
                        <strong>Technologies:</strong> {proj.tags.join(", ")}
                      </p>
                    )}
                    {(proj.liveUrl || proj.repoUrl) && (
                      <p className="text-[11px] text-[#475569] mt-0.5">
                        {[
                          proj.liveUrl ? `Live: ${proj.liveUrl}` : null,
                          proj.repoUrl ? `Repository: ${proj.repoUrl}` : null,
                        ]
                          .filter(Boolean)
                          .join("  |  ")}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* 4. Education */}
          {((profile.education && profile.education.length > 0) ||
            profile.chapter ||
            profile.department) && (
            <section className="mb-5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-[#0F172A] border-b border-[#CBD5E1] pb-1 mb-2.5">
                Education
              </h2>
              <div className="space-y-2">
                {profile.education && profile.education.length > 0 ? (
                  profile.education.map((edu, idx) => (
                    <div
                      key={`${edu.degree}-${idx}`}
                      className="flex flex-wrap items-baseline justify-between gap-2"
                    >
                      <div className="text-[12.5px] text-[#0F172A]">
                        <strong>{edu.degree}</strong> — {edu.institution}
                      </div>
                      <span className="text-[11.5px] text-[#475569]">
                        {edu.period}
                      </span>
                    </div>
                  ))
                ) : (
                  <div className="text-[12.5px] text-[#0F172A]">
                    <strong>{profile.department || "Undergraduate Study"}</strong> —{" "}
                    {profile.chapter || profile.location}
                    {profile.rollNumber ? ` (Roll No: ${profile.rollNumber})` : ""}
                  </div>
                )}
              </div>
            </section>
          )}

          {/* 5. Skills */}
          {profile.skills.length > 0 && (
            <section className="mb-5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-[#0F172A] border-b border-[#CBD5E1] pb-1 mb-2">
                Skills
              </h2>
              <div className="space-y-1 text-[12px] text-[#1E293B]">
                {profile.skills.map((group) => (
                  <p key={group.group}>
                    <strong className="text-[#0F172A]">{group.group}:</strong>{" "}
                    {group.items.join(", ")}
                  </p>
                ))}
              </div>
            </section>
          )}

          {/* 6. Leadership & Verified Certifications */}
          <section>
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#0F172A] border-b border-[#CBD5E1] pb-1 mb-2">
              Leadership &amp; Verified Credentials
            </h2>
            <ul className="list-disc pl-5 space-y-1 text-[12px] text-[#1E293B]">
              {profile.wingName && (
                <li>
                  <strong>{profile.statusBadge}</strong> — AXON Organization (
                  {profile.wingName}
                  {profile.memberId ? `, Registry ID: ${profile.memberId}` : ""})
                </li>
              )}
              {(profile.certificates || []).map((cert) => (
                <li key={cert.certCode}>
                  <strong>{cert.eventOrRole}</strong> ({cert.type}) — Verified ID:{" "}
                  {cert.certCode} ({cert.issueDate})
                </li>
              ))}
            </ul>
            <p className="text-[10.5px] text-[#64748B] mt-4 pt-2 border-t border-[#E2E8F0]">
              Credential Verification: https://askme.pk/verify · Portfolio: https://askme.pk/portfolio/
              {profile.slug}
            </p>
          </section>
        </article>
      </div>

      {/* Accessible Project Detail Dialog */}
      <dialog
        ref={dialogRef}
        aria-labelledby="portfolio-project-dialog-title"
        {...({ closedby: "any" } as Record<string, string>)}
        className="w-full max-w-2xl rounded-2xl border border-[#E5E7EB] dark:border-[#1E2738] bg-white dark:bg-[#0D121D] p-0 text-[#0F172A] dark:text-[#F8FAFC] m-auto"
      >
        {selectedProject && (
          <div className="divide-y divide-[#E5E7EB] dark:divide-[#1E2738]">
            <div className="px-6 py-5 flex items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="text-xs font-mono text-[#64748B] dark:text-slate-400">
                  {selectedProject.category} · {selectedProject.year}
                </div>
                <h2
                  id="portfolio-project-dialog-title"
                  className="text-xl font-semibold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]"
                >
                  {selectedProject.title}
                </h2>
              </div>

              <button
                type="button"
                onClick={() => dialogRef.current?.close()}
                aria-label="Close project details"
                className="w-8 h-8 rounded-full border border-[#E5E7EB] dark:border-[#1E2738] flex items-center justify-center text-[#475569] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto">
              {selectedProject.thumbnailUrl && (
                <div className="relative w-full aspect-[16/10] rounded-xl overflow-hidden border border-[#E5E7EB] dark:border-[#1E2738] bg-[#F1F5F9] dark:bg-[#141B29]">
                  <Image
                    src={selectedProject.thumbnailUrl}
                    alt={`${selectedProject.title} showcase`}
                    width={800}
                    height={500}
                    className="w-full h-full object-cover"
                  />
                </div>
              )}

              <div className="space-y-3">
                <h3 className="text-xs font-mono uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                  Overview &amp; Architecture
                </h3>
                <p className="text-sm text-[#334155] dark:text-slate-300 leading-relaxed">
                  {selectedProject.description}
                </p>
              </div>

              {selectedProject.role && (
                <div className="text-xs text-[#475569] dark:text-slate-400">
                  <span className="font-mono uppercase">Role: </span>
                  <span className="font-medium text-[#0F172A] dark:text-white">
                    {selectedProject.role}
                  </span>
                </div>
              )}

              {selectedProject.deliverables &&
                selectedProject.deliverables.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-xs font-mono uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                      Key Deliverables
                    </h3>
                    <ul className="space-y-1.5 text-sm text-[#334155] dark:text-slate-300">
                      {selectedProject.deliverables.map((del, dIdx) => (
                        <li key={dIdx}>— {del}</li>
                      ))}
                    </ul>
                  </div>
                )}

              {selectedProject.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {selectedProject.tags.map((tag) => (
                    <span
                      key={tag}
                      className="px-2.5 py-0.5 rounded-full bg-[#FAF9F6] dark:bg-[#141B29] border border-[#E5E7EB] dark:border-[#1E2738] text-xs text-[#475569] dark:text-slate-300"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="px-6 py-4 bg-[#FAF9F6] dark:bg-[#0A0D14] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                {selectedProject.liveUrl && (
                  <a
                    href={selectedProject.liveUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#0F172A] dark:bg-white text-white dark:text-[#0A0D14] text-xs font-medium hover:opacity-90"
                  >
                    Visit Live Deployment
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </a>
                )}
                {selectedProject.repoUrl && (
                  <a
                    href={selectedProject.repoUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white dark:bg-[#0D121D] border border-[#D1D5DB] dark:border-[#334155] text-xs font-medium text-[#0F172A] dark:text-[#F8FAFC]"
                  >
                    <GitHubIcon className="w-3.5 h-3.5" />
                    Inspect Repository
                  </a>
                )}
              </div>

              <button
                type="button"
                onClick={() => dialogRef.current?.close()}
                className="text-xs font-medium text-[#475569] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
}
