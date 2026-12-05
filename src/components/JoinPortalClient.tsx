"use client";

import React, { useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  CheckCircle2,
  ShieldCheck,
  Send,
  AlertCircle,
  Upload,
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  Check,
} from "lucide-react";
import type { MembershipApplication, Wing } from "@/lib/types";

interface JoinPortalClientProps {
  wings: Wing[];
  chapters: string[];
  initialWing?: string;
}

const SKILL_DOMAINS = [
  "Software & Web Development",
  "AI / ML & Data Science",
  "Embedded Systems & Robotics",
  "UI/UX & Visual Design",
  "Media, Content & Editorial",
  "Public Relations & Community",
  "Operations & Event Logistics",
  "Research & Publications",
] as const;

const EXPERIENCE_LEVELS = [
  "No prior technical background — joining for design, media, management, or operations",
  "Beginner — foundational coursework, workshops, or early personal projects",
  "Intermediate — active contributor with completed projects, designs, or research",
  "Advanced — production systems, open-source work, or leadership experience",
] as const;

const STEP_META = [
  { num: 1, label: "Identity & Credentials" },
  { num: 2, label: "Background & Experience" },
  { num: 3, label: "Skills & Directorate" },
  { num: 4, label: "Declaration & Submit" },
] as const;

export default function JoinPortalClient({
  wings,
  chapters,
  initialWing,
}: JoinPortalClientProps) {
  const validWing =
    wings.find((w) => w.id === initialWing || w.slug === initialWing)?.id ||
    wings[0]?.id ||
    "technical";

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [submittedApp, setSubmittedApp] =
    useState<MembershipApplication | null>(null);
  const [confirmEmailStatus, setConfirmEmailStatus] = useState<{
    sent?: boolean;
    provider?: string;
    error?: string;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submitLockRef = useRef(false);

  const [chapterChoice, setChapterChoice] = useState(
    chapters[0] || "IMAC, UET Lahore (Founding Chapter)"
  );
  const [customChapter, setCustomChapter] = useState("");

  const [formData, setFormData] = useState({
    name: "",
    email: "",
    rollNumber: "",
    whatsappNumber: "",
    department: "",
    semesterOrRole: "",
    experienceLevel: EXPERIENCE_LEVELS[1] as string,
    university: chapters[0] || "IMAC, UET Lahore (Founding Chapter)",
    roleType: "General Member",
    preferredWing: validWing,
    skillDomains: [] as string[],
    chapterNote: "",
    githubUsername: "",
    linkedin: "",
    avatarUrl: "",
    skillsInput: "",
    statement: "",
    password: "",
    confirmPassword: "",
    declarationAccepted: false,
  });

  const resolvedUniversity =
    chapterChoice === "__custom__"
      ? customChapter.trim() || "Prospective University Chapter"
      : chapterChoice;

  const selectedWingObj = wings.find((w) => w.id === formData.preferredWing);

  const handleToggleSkillDomain = (domain: string) => {
    setFormData((prev) => {
      const exists = prev.skillDomains.includes(domain);
      return {
        ...prev,
        skillDomains: exists
          ? prev.skillDomains.filter((d) => d !== domain)
          : [...prev.skillDomains, domain],
      };
    });
  };

  const handlePhotoUpload = async (file: File | undefined) => {
    if (!file) return;
    setUploadingPhoto(true);
    setError(null);

    try {
      const fd = new FormData();
      fd.append("bucket", "onboarding-avatars");
      fd.append("file", file);

      const res = await fetch("/api/upload", {
        method: "POST",
        body: fd,
      });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        setError(data.error || "Unable to upload profile photo.");
      } else {
        setFormData((prev) => ({ ...prev, avatarUrl: data.url! }));
      }
    } catch {
      setError("Network error while uploading profile photo.");
    } finally {
      setUploadingPhoto(false);
    }
  };

  const validateStep = (targetStep: 1 | 2 | 3 | 4): string | null => {
    if (targetStep === 1) {
      if (formData.name.trim().length < 2) {
        return "Please enter your full name.";
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email.trim())) {
        return "Please enter a valid official or active email address.";
      }
      if (formData.rollNumber.trim().length < 2) {
        return "Please enter your Roll Number or Student ID.";
      }
      if (formData.whatsappNumber.trim().length < 7) {
        return "Please enter a valid WhatsApp contact number.";
      }
      if (formData.password.length < 8) {
        return "Portal password must be at least 8 characters.";
      }
      if (formData.password !== formData.confirmPassword) {
        return "Password and Confirm Password do not match.";
      }
    }
    if (targetStep === 2) {
      if (formData.semesterOrRole.trim().length < 2) {
        return "Please enter your current semester, academic year, or role.";
      }
      if (chapterChoice === "__custom__" && customChapter.trim().length < 2) {
        return "Please enter your institution or organization name.";
      }
      if (formData.statement.trim().length < 10) {
        return "Please share a brief background and motivation (at least 10 characters).";
      }
    }
    if (targetStep === 3) {
      if (
        formData.skillDomains.length === 0 &&
        formData.skillsInput.trim().length === 0
      ) {
        return "Please select at least one Key Skill Domain or list a skill.";
      }
    }
    if (targetStep === 4) {
      if (!formData.declarationAccepted) {
        return "Please accept the AXON Declaration & Code of Conduct before submitting.";
      }
    }
    return null;
  };

  const handleNext = () => {
    const errMsg = validateStep(step);
    if (errMsg) {
      setError(errMsg);
      return;
    }
    setError(null);
    setStep((prev) => (prev < 4 ? ((prev + 1) as 1 | 2 | 3 | 4) : 4));
  };

  const handlePrev = () => {
    setError(null);
    setStep((prev) => (prev > 1 ? ((prev - 1) as 1 | 2 | 3 | 4) : 1));
  };

  const handleJumpToStep = (target: 1 | 2 | 3 | 4) => {
    if (target <= step) {
      setError(null);
      setStep(target);
      return;
    }
    for (let s = 1; s < target; s += 1) {
      const msg = validateStep(s as 1 | 2 | 3 | 4);
      if (msg) {
        setError(msg);
        setStep(s as 1 | 2 | 3 | 4);
        return;
      }
    }
    setError(null);
    setStep(target);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (step < 4) {
      handleNext();
      return;
    }
    if (submitLockRef.current) return;

    const step1Err = validateStep(1);
    const step2Err = validateStep(2);
    const step3Err = validateStep(3);
    const step4Err = validateStep(4);
    const firstErr = step1Err || step2Err || step3Err || step4Err;
    if (firstErr) {
      setError(firstErr);
      if (step1Err) setStep(1);
      else if (step2Err) setStep(2);
      else if (step3Err) setStep(3);
      return;
    }

    submitLockRef.current = true;
    setSubmitting(true);
    setError(null);

    const mergedSkills = Array.from(
      new Set([
        ...formData.skillDomains,
        ...formData.skillsInput
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      ])
    ).join(", ");

    try {
      const res = await fetch("/api/applications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...formData,
          university: resolvedUniversity,
          skillsInput: mergedSkills,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Unable to submit application.");
      } else {
        setSubmittedApp(data.application);
        setConfirmEmailStatus(data.emailStatus || null);
      }
    } catch {
      setError("Network error while submitting application.");
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  if (submittedApp) {
    const interviewCode =
      submittedApp.applicationCode ||
      `AXN-INT-${submittedApp.id.slice(-4).toUpperCase()}`;
    return (
      <div className="p-8 sm:p-10 rounded-2xl bg-void-card border border-circuit-green/50 text-center">
        <div className="w-12 h-12 rounded-full bg-circuit-green/15 border border-circuit-green text-circuit-green flex items-center justify-center mx-auto mb-4">
          <CheckCircle2 className="w-6 h-6" />
        </div>
        <div className="font-mono text-xs text-cyan-axon mb-3">
          INTERVIEW ID: <span className="font-bold">{interviewCode}</span>{" "}
          {"//"} STATUS: PENDING COUNCIL REVIEW
        </div>
        <div className="inline-block px-5 py-2.5 mb-5 rounded-lg bg-void-subtle border border-cyan-axon/40 font-mono text-base font-bold text-ink tracking-wider">
          {interviewCode}
        </div>
        <h2 className="font-serif text-2xl sm:text-3xl font-bold text-ink mb-2">
          Application Received &amp; Queued for Review
        </h2>
        <p className="text-sm font-sans text-slate-700 dark:text-slate-300 max-w-lg mx-auto mb-6 leading-relaxed">
          Thank you, <strong className="text-ink">{submittedApp.name}</strong>.
          Your profile for{" "}
          <strong className="text-cyan-axon">
            {selectedWingObj?.name || submittedApp.preferredWing}
          </strong>{" "}
          has been assigned Interview ID{" "}
          <code className="text-cyan-axon font-mono">{interviewCode}</code>.
          Keep this ID ready for your induction conversation—once inducted, your{" "}
          <code className="text-cyan-axon font-mono">/portfolio/[slug]</code>,
          Digital ID, and the password you set activate immediately.
        </p>
        {confirmEmailStatus && (
          <div className="max-w-lg mx-auto mb-6 px-4 py-2.5 rounded-lg bg-void-subtle border border-void-border font-mono text-[11px] text-ink-muted">
            {confirmEmailStatus.sent
              ? `Confirmation email with Interview ID ${interviewCode} dispatched to ${submittedApp.email}.`
              : `Application logged. Email delivery status: ${confirmEmailStatus.error || confirmEmailStatus.provider || "pending"}.`}
          </div>
        )}
        <div className="inline-flex flex-wrap justify-center gap-4 font-mono text-xs">
          <Link
            href="/"
            className="px-6 py-3 bg-cyan-axon text-white dark:text-[#07090E] font-bold uppercase rounded hover:opacity-90 transition-opacity"
          >
            Return Home
          </Link>
          <Link
            href="/wings"
            className="px-6 py-3 bg-void-subtle border border-void-border text-ink rounded hover:border-cyan-axon/50 transition-colors"
          >
            Explore Directorates
          </Link>
          <Link
            href="/login"
            className="px-6 py-3 bg-void-card border border-cyan-axon/50 text-cyan-axon rounded hover:bg-void-subtle transition-colors"
          >
            Portal Sign-In
          </Link>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Top Step Progress Indicator */}
      <nav
        aria-label="Application steps"
        className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono text-[11px]"
      >
        {STEP_META.map((item) => {
          const isCurrent = step === item.num;
          const isDone = step > item.num;
          return (
            <button
              key={item.num}
              type="button"
              onClick={() => handleJumpToStep(item.num)}
              className={`p-3 rounded-xl border text-left transition-colors ${
                isCurrent
                  ? "bg-void-card border-cyan-axon text-ink"
                  : isDone
                  ? "bg-circuit-green/10 border-circuit-green/40 text-circuit-green"
                  : "bg-void-card/60 border-void-border text-ink-muted hover:text-ink"
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="font-bold">STEP 0{item.num}</span>
                {isDone && <Check className="w-3.5 h-3.5" />}
              </div>
              <div className="font-sans text-xs font-medium truncate">
                {item.label}
              </div>
            </button>
          );
        })}
      </nav>

      {error && (
        <div
          role="alert"
          className="p-4 rounded-lg bg-red-500/10 border border-red-500/40 text-red-500 font-mono text-xs flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* STEP 1: Identity & Credentials */}
      {step === 1 && (
        <div className="p-7 sm:p-8 rounded-xl bg-void-card border border-void-border space-y-6">
          <div className="border-b border-void-border pb-3">
            <div className="text-xs font-mono uppercase text-cyan-axon">
              Step 1 of 4 // Identity &amp; Credentials
            </div>
            <p className="text-xs font-sans text-ink-muted mt-1">
              Enter your core contact details and set the password for your AXON member account.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 font-mono text-xs">
            <div>
              <label
                htmlFor="join-name"
                className="block text-slate-700 dark:text-slate-300 mb-2"
              >
                FULL NAME *
              </label>
              <input
                id="join-name"
                type="text"
                required
                autoComplete="name"
                value={formData.name}
                onChange={(e) =>
                  setFormData({ ...formData, name: e.target.value })
                }
                placeholder="e.g. Ayesha Khan"
                className="w-full bg-void-400 border border-void-border rounded px-4 py-2.5 text-ink placeholder-slate-500 focus:outline-none focus:border-cyan-axon text-xs"
              />
            </div>

            <div>
              <label
                htmlFor="join-email"
                className="block text-slate-700 dark:text-slate-300 mb-2"
              >
                OFFICIAL / ACTIVE EMAIL ADDRESS *
              </label>
              <input
                id="join-email"
                type="email"
                required
                autoComplete="email"
                value={formData.email}
                onChange={(e) =>
                  setFormData({ ...formData, email: e.target.value })
                }
                placeholder="e.g. applicant@uet.edu.pk"
                className="w-full bg-void-400 border border-void-border rounded px-4 py-2.5 text-ink placeholder-slate-500 focus:outline-none focus:border-cyan-axon text-xs"
              />
            </div>

            <div>
              <label
                htmlFor="join-roll"
                className="block text-slate-700 dark:text-slate-300 mb-2"
              >
                ROLL NUMBER / STUDENT ID *
              </label>
              <input
                id="join-roll"
                type="text"
                required
                value={formData.rollNumber}
                onChange={(e) =>
                  setFormData({ ...formData, rollNumber: e.target.value })
                }
                placeholder="e.g. 2024-CS-142"
                className="w-full bg-void-400 border border-void-border rounded px-4 py-2.5 text-ink placeholder-slate-500 focus:outline-none focus:border-cyan-axon text-xs"
              />
            </div>

            <div>
              <label
                htmlFor="join-whatsapp"
                className="block text-slate-700 dark:text-slate-300 mb-2"
              >
                WHATSAPP CONTACT NUMBER *
              </label>
              <input
                id="join-whatsapp"
                type="tel"
                required
                autoComplete="tel"
                value={formData.whatsappNumber}
                onChange={(e) =>
                  setFormData({ ...formData, whatsappNumber: e.target.value })
                }
                placeholder="e.g. +92 300 1234567"
                className="w-full bg-void-400 border border-void-border rounded px-4 py-2.5 text-ink placeholder-slate-500 focus:outline-none focus:border-cyan-axon text-xs"
              />
            </div>

            <div>
              <label
                htmlFor="join-password"
                className="block text-slate-700 dark:text-slate-300 mb-2"
              >
                PORTAL PASSWORD (MIN 8 CHARS) *
              </label>
              <div className="relative">
                <input
                  id="join-password"
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={8}
                  maxLength={128}
                  autoComplete="new-password"
                  value={formData.password}
                  onChange={(e) =>
                    setFormData({ ...formData, password: e.target.value })
                  }
                  placeholder="Minimum 8 characters"
                  className="w-full bg-void-400 border border-void-border rounded px-4 py-2.5 pr-10 text-ink focus:outline-none focus:border-cyan-axon"
                />
                <button
                  type="button"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-2.5 top-2 p-1 text-ink-muted hover:text-ink"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="join-confirm-password"
                className="block text-slate-700 dark:text-slate-300 mb-2"
              >
                CONFIRM PASSWORD *
              </label>
              <input
                id="join-confirm-password"
                type={showPassword ? "text" : "password"}
                required
                minLength={8}
                maxLength={128}
                autoComplete="new-password"
                value={formData.confirmPassword}
                onChange={(e) =>
                  setFormData({ ...formData, confirmPassword: e.target.value })
                }
                placeholder="Re-enter password"
                className="w-full bg-void-400 border border-void-border rounded px-4 py-2.5 text-ink focus:outline-none focus:border-cyan-axon"
              />
            </div>
          </div>
        </div>
      )}

      {/* STEP 2: Background & Experience */}
      {step === 2 && (
        <div className="p-7 sm:p-8 rounded-xl bg-void-card border border-void-border space-y-6">
          <div className="border-b border-void-border pb-3">
            <div className="text-xs font-mono uppercase text-cyan-axon">
              Step 2 of 4 // Background &amp; Experience
            </div>
            <p className="text-xs font-sans text-ink-muted mt-1">
              Share your current academic stage or role, institution, and experience level.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 font-mono text-xs">
            <div>
              <label
                htmlFor="join-semester"
                className="block text-slate-700 dark:text-slate-300 mb-2"
              >
                CURRENT SEMESTER / YEAR OR ROLE *
              </label>
              <input
                id="join-semester"
                type="text"
                required
                value={formData.semesterOrRole}
                onChange={(e) =>
                  setFormData({ ...formData, semesterOrRole: e.target.value })
                }
                placeholder="e.g. 4th Semester, Sophomore, or Chapter Coordinator"
                className="w-full bg-void-400 border border-void-border rounded px-4 py-2.5 text-ink placeholder-slate-500 focus:outline-none focus:border-cyan-axon text-xs"
              />
            </div>

            <div>
              <label
                htmlFor="join-chapter"
                className="block text-slate-700 dark:text-slate-300 mb-2"
              >
                INSTITUTION / ORGANIZATION *
              </label>
              <select
                id="join-chapter"
                value={chapterChoice}
                onChange={(e) => {
                  setChapterChoice(e.target.value);
                  if (e.target.value !== "__custom__") {
                    setFormData({ ...formData, university: e.target.value });
                  }
                }}
                className="w-full bg-void-400 border border-void-border rounded px-4 py-2.5 text-ink focus:outline-none focus:border-cyan-axon text-xs"
              >
                {chapters.map((ch) => (
                  <option key={ch} value={ch}>
                    {ch}
                  </option>
                ))}
                <option value="__custom__">
                  Other Institution / Prospective Chapter
                </option>
              </select>
              {chapterChoice === "__custom__" && (
                <input
                  type="text"
                  required
                  value={customChapter}
                  onChange={(e) => setCustomChapter(e.target.value)}
                  placeholder="Enter Institution / Campus Name"
                  className="mt-2 w-full bg-void-400 border border-void-border rounded px-4 py-2.5 text-ink placeholder-slate-500 focus:outline-none focus:border-cyan-axon text-xs"
                />
              )}
            </div>

            <div>
              <label
                htmlFor="join-dept"
                className="block text-slate-700 dark:text-slate-300 mb-2"
              >
                DEPARTMENT / DISCIPLINE
              </label>
              <input
                id="join-dept"
                type="text"
                value={formData.department}
                onChange={(e) =>
                  setFormData({ ...formData, department: e.target.value })
                }
                placeholder="e.g. CS, Design, BBA, Mechatronics"
                className="w-full bg-void-400 border border-void-border rounded px-4 py-2.5 text-ink placeholder-slate-500 focus:outline-none focus:border-cyan-axon text-xs"
              />
            </div>

            <div>
              <label
                htmlFor="join-track"
                className="block text-slate-700 dark:text-slate-300 mb-2"
              >
                MEMBERSHIP TRACK *
              </label>
              <select
                id="join-track"
                value={formData.roleType}
                onChange={(e) =>
                  setFormData({ ...formData, roleType: e.target.value })
                }
                className="w-full bg-void-400 border border-void-border rounded px-4 py-2.5 text-ink focus:outline-none focus:border-cyan-axon text-xs"
              >
                <option value="General Member">General Member</option>
                <option value="Campus Ambassador Lead">
                  Campus Ambassador Lead
                </option>
                <option value="Research & Publications Fellow">
                  Research &amp; Publications Fellow
                </option>
                <option value="Prospective University Chapter Lead">
                  Prospective University Chapter Lead
                </option>
              </select>
            </div>
          </div>

          <div className="font-mono text-xs">
            <label
              htmlFor="join-experience"
              className="block text-slate-700 dark:text-slate-300 mb-2"
            >
              BASELINE PROGRAMMING / TECHNICAL EXPERIENCE *
            </label>
            <select
              id="join-experience"
              value={formData.experienceLevel}
              onChange={(e) =>
                setFormData({ ...formData, experienceLevel: e.target.value })
              }
              className="w-full bg-void-400 border border-void-border rounded px-4 py-2.5 text-ink focus:outline-none focus:border-cyan-axon text-xs font-sans"
            >
              {EXPERIENCE_LEVELS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="join-statement"
              className="block text-slate-700 dark:text-slate-300 font-mono text-xs mb-2"
            >
              BRIEF BACKGROUND &amp; MOTIVATION *
            </label>
            <textarea
              id="join-statement"
              rows={4}
              required
              value={formData.statement}
              onChange={(e) =>
                setFormData({ ...formData, statement: e.target.value })
              }
              placeholder="Tell us about your interests, past work or campus involvement, and what you hope to contribute or learn at AXON..."
              className="w-full bg-void-400 border border-void-border rounded px-4 py-3 text-ink placeholder-slate-500 focus:outline-none focus:border-cyan-axon text-xs font-sans"
            />
          </div>
        </div>
      )}

      {/* STEP 3: Skills, Directorate & Chapter Note */}
      {step === 3 && (
        <div className="p-7 sm:p-8 rounded-xl bg-void-card border border-void-border space-y-6">
          <div className="border-b border-void-border pb-3">
            <div className="text-xs font-mono uppercase text-cyan-axon">
              Step 3 of 4 // Key Skill Domains, Directorate &amp; Chapter Note
            </div>
            <p className="text-xs font-sans text-ink-muted mt-1">
              Select the areas you want to work in and optionally link your portfolio profiles or photo.
            </p>
          </div>

          <div>
            <div className="font-mono text-xs text-slate-700 dark:text-slate-300 mb-2.5">
              KEY SKILL DOMAINS (MULTI-SELECT) *
            </div>
            <div className="flex flex-wrap gap-2">
              {SKILL_DOMAINS.map((domain) => {
                const active = formData.skillDomains.includes(domain);
                return (
                  <button
                    key={domain}
                    type="button"
                    onClick={() => handleToggleSkillDomain(domain)}
                    aria-pressed={active}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-sans transition-colors ${
                      active
                        ? "bg-cyan-axon/15 border-cyan-axon text-ink font-medium"
                        : "bg-void-400 border-void-border text-ink-muted hover:text-ink"
                    }`}
                  >
                    {active ? `✓ ${domain}` : domain}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 font-mono text-xs">
            <div>
              <label
                htmlFor="join-wing"
                className="block text-slate-700 dark:text-slate-300 mb-2"
              >
                PREFERRED DIRECTORATE / WING *
              </label>
              <select
                id="join-wing"
                value={formData.preferredWing}
                onChange={(e) =>
                  setFormData({ ...formData, preferredWing: e.target.value })
                }
                className="w-full bg-void-400 border border-void-border rounded px-4 py-2.5 text-ink focus:outline-none focus:border-cyan-axon text-xs"
              >
                {wings.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} ({w.code})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="join-skills"
                className="block text-slate-700 dark:text-slate-300 mb-2"
              >
                ADDITIONAL SPECIFIC SKILLS (OPTIONAL)
              </label>
              <input
                id="join-skills"
                type="text"
                value={formData.skillsInput}
                onChange={(e) =>
                  setFormData({ ...formData, skillsInput: e.target.value })
                }
                placeholder="e.g. Figma, Python, Event Hosting, CAD"
                className="w-full bg-void-400 border border-void-border rounded px-4 py-2.5 text-ink placeholder-slate-500 focus:outline-none focus:border-cyan-axon text-xs"
              />
            </div>

            <div>
              <label
                htmlFor="join-github"
                className="block text-slate-700 dark:text-slate-300 mb-2"
              >
                GITHUB / PORTFOLIO LINK (OPTIONAL)
              </label>
              <input
                id="join-github"
                type="text"
                value={formData.githubUsername}
                onChange={(e) =>
                  setFormData({ ...formData, githubUsername: e.target.value })
                }
                placeholder="e.g. username or portfolio URL"
                className="w-full bg-void-400 border border-void-border rounded px-4 py-2.5 text-ink placeholder-slate-500 focus:outline-none focus:border-cyan-axon text-xs"
              />
            </div>

            <div>
              <label
                htmlFor="join-linkedin"
                className="block text-slate-700 dark:text-slate-300 mb-2"
              >
                LINKEDIN PROFILE URL (OPTIONAL)
              </label>
              <input
                id="join-linkedin"
                type="url"
                value={formData.linkedin}
                onChange={(e) =>
                  setFormData({ ...formData, linkedin: e.target.value })
                }
                placeholder="https://linkedin.com/in/..."
                className="w-full bg-void-400 border border-void-border rounded px-4 py-2.5 text-ink placeholder-slate-500 focus:outline-none focus:border-cyan-axon text-xs"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="join-chapter-note"
              className="block text-slate-700 dark:text-slate-300 font-mono text-xs mb-2"
            >
              CHAPTER NOTE (OPTIONAL)
            </label>
            <textarea
              id="join-chapter-note"
              rows={2}
              value={formData.chapterNote}
              onChange={(e) =>
                setFormData({ ...formData, chapterNote: e.target.value })
              }
              placeholder="Note your campus availability, interview preference, or chapter initiative ideas..."
              className="w-full bg-void-400 border border-void-border rounded px-4 py-2.5 text-ink placeholder-slate-500 focus:outline-none focus:border-cyan-axon text-xs font-sans"
            />
          </div>

          {/* Optional Profile Photo Upload */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 p-4 rounded-lg bg-void-400 border border-void-border">
            <div className="w-14 h-14 rounded-full overflow-hidden border border-void-border bg-void-subtle flex items-center justify-center shrink-0">
              {formData.avatarUrl ? (
                <Image
                  src={formData.avatarUrl}
                  alt="Candidate avatar preview"
                  width={56}
                  height={56}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="font-mono text-[10px] text-ink-muted">
                  PHOTO
                </span>
              )}
            </div>
            <div className="space-y-1 font-mono text-xs flex-1">
              <label
                htmlFor="join-photo-upload"
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded bg-void-subtle border border-void-border hover:border-cyan-axon text-ink cursor-pointer transition-colors"
              >
                <Upload className="w-3.5 h-3.5 text-cyan-axon" />
                <span>
                  {uploadingPhoto
                    ? "Uploading Photo..."
                    : "Upload Profile Photo (Optional, PNG/JPEG/WebP, max 2MB)"}
                </span>
              </label>
              <input
                id="join-photo-upload"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => void handlePhotoUpload(e.target.files?.[0])}
                className="sr-only"
              />
              <p className="text-[11px] text-ink-muted font-sans">
                Shown on your Digital Member ID Card and verified public portfolio upon approval.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* STEP 4: Declaration & Review */}
      {step === 4 && (
        <div className="p-7 sm:p-8 rounded-xl bg-void-card border border-void-border space-y-6">
          <div className="border-b border-void-border pb-3">
            <div className="text-xs font-mono uppercase text-cyan-axon">
              Step 4 of 4 // Summary Review &amp; Declaration
            </div>
            <p className="text-xs font-sans text-ink-muted mt-1">
              Confirm your details before submitting to receive your unique Interview ID.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-xl bg-void-400 border border-void-border text-xs font-sans">
            <div>
              <div className="font-mono text-[10px] uppercase text-ink-muted">
                Applicant Name &amp; ID
              </div>
              <div className="font-semibold text-ink mt-0.5">
                {formData.name} ({formData.rollNumber})
              </div>
            </div>
            <div>
              <div className="font-mono text-[10px] uppercase text-ink-muted">
                Email &amp; WhatsApp
              </div>
              <div className="text-ink mt-0.5">
                {formData.email} • {formData.whatsappNumber}
              </div>
            </div>
            <div>
              <div className="font-mono text-[10px] uppercase text-ink-muted">
                Semester / Role &amp; Institution
              </div>
              <div className="text-ink mt-0.5">
                {formData.semesterOrRole} — {resolvedUniversity}
              </div>
            </div>
            <div>
              <div className="font-mono text-[10px] uppercase text-ink-muted">
                Preferred Directorate &amp; Track
              </div>
              <div className="text-cyan-axon font-medium mt-0.5">
                {selectedWingObj?.name || formData.preferredWing} ({formData.roleType})
              </div>
            </div>
            <div className="sm:col-span-2">
              <div className="font-mono text-[10px] uppercase text-ink-muted">
                Selected Skill Domains
              </div>
              <div className="text-ink mt-0.5">
                {[...formData.skillDomains, formData.skillsInput]
                  .filter(Boolean)
                  .join(" · ") || "Not specified"}
              </div>
            </div>
          </div>

          <label className="flex items-start gap-3 p-4 rounded-xl bg-void-subtle border border-void-border cursor-pointer">
            <input
              type="checkbox"
              checked={formData.declarationAccepted}
              onChange={(e) =>
                setFormData({
                  ...formData,
                  declarationAccepted: e.target.checked,
                })
              }
              className="mt-0.5 accent-cyan-axon shrink-0"
            />
            <span className="text-xs font-sans text-slate-700 dark:text-slate-300 leading-relaxed">
              <strong className="text-ink">
                Declaration &amp; Code of Conduct *
              </strong>{" "}
              — I confirm that the information submitted above is accurate and I agree to uphold AXON&apos;s standards of collaborative integrity, respectful conduct, and directorate accountability.
            </span>
          </label>
        </div>
      )}

      {/* Navigation Controls */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 font-mono text-xs pt-2">
        <div className="flex items-center gap-2 text-ink-muted">
          <ShieldCheck className="w-4 h-4 text-circuit-green shrink-0" />
          <span>
            Generates instant Interview ID (AXN-INT-XXXX) &amp; confirmation email upon submit
          </span>
        </div>

        <div className="flex items-center gap-3 w-full sm:w-auto justify-end">
          {step > 1 && (
            <button
              type="button"
              onClick={handlePrev}
              disabled={submitting}
              className="px-5 py-3 bg-void-subtle border border-void-border hover:border-cyan-axon text-ink font-semibold uppercase rounded transition-colors flex items-center gap-2"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Previous</span>
            </button>
          )}

          {step < 4 ? (
            <button
              type="button"
              onClick={handleNext}
              className="px-7 py-3 bg-cyan-axon hover:opacity-90 text-white dark:text-[#07090E] font-bold uppercase rounded transition-opacity flex items-center gap-2"
            >
              <span>Next Step</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={submitting || uploadingPhoto}
              className="px-8 py-3 bg-cyan-axon hover:opacity-90 text-white dark:text-[#07090E] font-bold uppercase rounded transition-opacity flex items-center gap-2 disabled:opacity-60"
            >
              <span>{submitting ? "Submitting..." : "Submit Application"}</span>
              <Send className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </form>
  );
}
