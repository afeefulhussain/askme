"use client";

import React, { useMemo, useState } from "react";
import {
  Building2,
  Check,
  Copy,
  Eye,
  EyeOff,
  History,
  KeyRound,
  Plus,
  ShieldCheck,
  Sliders,
  Trash2,
  UserCog,
  X,
} from "lucide-react";
import {
  DEFAULT_ROLE_TITLES,
  FEATURE_PERMISSION_DEFINITIONS,
  resolveFeaturePermissions,
} from "@/lib/rbac";
import type {
  OrganizationSettings,
  PortalRole,
  RoleHistoryEntry,
  SafeSessionMember,
  UserFeaturePermissions,
  Wing,
} from "@/lib/types";

interface AdminGovernancePanelProps {
  mode: "users" | "wings";
  isSuper: boolean;
  members: SafeSessionMember[];
  wings: Wing[];
  organizationSettings: OrganizationSettings;
  roleHistory: RoleHistoryEntry[];
  onMembersChange: (next: SafeSessionMember[]) => void;
  onWingsChange: (next: Wing[]) => void;
  onSettingsChange: (next: OrganizationSettings) => void;
  onRoleHistoryChange: (next: RoleHistoryEntry[]) => void;
}

const ROLE_OPTIONS: PortalRole[] = [
  "SUPER_ADMIN",
  "ADVISOR",
  "CORE_LEAD",
  "CORE_AUDITOR",
  "DIRECTOR",
  "CO_DIRECTOR",
  "APPROVED_MEMBER",
  "PENDING_APPLICANT",
];

export default function AdminGovernancePanel({
  mode,
  isSuper,
  members,
  wings,
  organizationSettings,
  roleHistory,
  onMembersChange,
  onWingsChange,
  onSettingsChange,
  onRoleHistoryChange,
}: AdminGovernancePanelProps) {
  // 1. User Governance + Role + Wing + Feature Toggles State
  const [selectedUsername, setSelectedUsername] = useState(
    members.find((m) => m.rbacRole !== "SUPER_ADMIN")?.username ||
      members[0]?.username ||
      "afeef"
  );
  const selectedMember = useMemo(
    () => members.find((m) => m.username === selectedUsername) || members[0],
    [members, selectedUsername]
  );

  const [editRole, setEditRole] = useState<PortalRole>(
    selectedMember?.rbacRole || "APPROVED_MEMBER"
  );
  const [editWingId, setEditWingId] = useState(
    selectedMember?.wingId || wings[0]?.id || "technical"
  );
  const [editDesignation, setEditDesignation] = useState(
    selectedMember?.designation || "Member"
  );
  const [editReportsTo, setEditReportsTo] = useState(
    selectedMember?.reportsToUsername || ""
  );
  const [editSupervisedWings, setEditSupervisedWings] = useState<string[]>(
    selectedMember?.supervisedWings || []
  );
  const [editAccountStatus, setEditAccountStatus] = useState<
    "approved" | "pending" | "removed"
  >(selectedMember?.accountStatus || "approved");
  const [editPerms, setEditPerms] = useState<UserFeaturePermissions>(() =>
    resolveFeaturePermissions(
      selectedMember?.rbacRole || "APPROVED_MEMBER",
      selectedMember?.wingId || "technical",
      selectedMember?.featurePermissions
    )
  );
  const [governanceNote, setGovernanceNote] = useState("");
  const [savingUser, setSavingUser] = useState(false);
  const [removingUser, setRemovingUser] = useState(false);
  const [userMsg, setUserMsg] = useState<string | null>(null);
  const [userErr, setUserErr] = useState<string | null>(null);

  // Set / Reset Password Modal State
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [modalPassword, setModalPassword] = useState("");
  const [showModalPassword, setShowModalPassword] = useState(true);
  const [passwordModalBusy, setPasswordModalBusy] = useState(false);
  const [passwordCopied, setPasswordCopied] = useState(false);

  // Sync local form whenever user selection changes
  const handleSelectMember = (uname: string) => {
    setSelectedUsername(uname);
    const m = members.find((x) => x.username === uname);
    if (!m) return;
    setEditRole(m.rbacRole);
    setEditWingId(m.wingId);
    setEditDesignation(m.designation);
    setEditReportsTo(m.reportsToUsername || "");
    setEditSupervisedWings(m.supervisedWings || []);
    setEditAccountStatus(m.accountStatus || "approved");
    setEditPerms(
      resolveFeaturePermissions(m.rbacRole, m.wingId, m.featurePermissions)
    );
    setGovernanceNote("");
    setUserMsg(null);
    setUserErr(null);
  };

  // 2. Organization Custom Titles State
  const [topTitle, setTopTitle] = useState(organizationSettings.topTitle);
  const [roleTitles, setRoleTitles] = useState<Record<PortalRole, string>>({
    ...DEFAULT_ROLE_TITLES,
    ...organizationSettings.roleTitles,
  });
  const [savingTitles, setSavingTitles] = useState(false);
  const [titlesMsg, setTitlesMsg] = useState<string | null>(null);
  const [titlesErr, setTitlesErr] = useState<string | null>(null);

  // 3. Directorate / Wing Add & Edit State
  const [editingWingId, setEditingWingId] = useState<string | null>(null);
  const [wName, setWName] = useState("");
  const [wDirectorate, setWDirectorate] = useState("");
  const [wCode, setWCode] = useState("");
  const [wLeadUser, setWLeadUser] = useState("");
  const [wCoLeadUser, setWCoLeadUser] = useState("");
  const [wReportsToUser, setWReportsToUser] = useState("wajiha");
  const [wTagline, setWTagline] = useState("");
  const [wMandate, setWMandate] = useState("");
  const [wFocus, setWFocus] = useState("");
  const [wTools, setWTools] = useState("");
  const [wStatus, setWStatus] = useState<Wing["status"]>("Active");
  const [savingWing, setSavingWing] = useState(false);
  const [wingMsg, setWingMsg] = useState<string | null>(null);
  const [wingErr, setWingErr] = useState<string | null>(null);

  const loadWingForEdit = (w: Wing) => {
    setEditingWingId(w.id);
    setWName(w.name);
    setWDirectorate(w.directorate);
    setWCode(w.code);
    setWLeadUser(w.leadUsername || "");
    setWCoLeadUser(w.coLeadUsername || "");
    setWReportsToUser(w.reportsToUsername || "");
    setWTagline(w.tagline);
    setWMandate(w.mandate);
    setWFocus(w.focus.join(", "));
    setWTools(w.tools.join(", "));
    setWStatus(w.status);
    setWingMsg(null);
    setWingErr(null);
  };

  const resetWingForm = () => {
    setEditingWingId(null);
    setWName("");
    setWDirectorate("");
    setWCode("");
    setWLeadUser("");
    setWCoLeadUser("");
    setWReportsToUser("");
    setWTagline("");
    setWMandate("");
    setWFocus("");
    setWTools("");
    setWStatus("Active");
  };

  if (!isSuper) return null;

  const generateRandomPassword = () => {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#$%";
    let pw = "Axn!";
    for (let i = 0; i < 10; i++) {
      pw += chars[Math.floor(Math.random() * chars.length)];
    }
    setModalPassword(pw);
    setPasswordCopied(false);
  };

  const handleOpenPasswordModal = () => {
    setModalPassword("");
    setPasswordCopied(false);
    setUserErr(null);
    setPasswordModalOpen(true);
  };

  const handleSaveModalPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMember) return;
    setPasswordModalBusy(true);
    setUserErr(null);
    try {
      const res = await fetch("/api/admin/users/password", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: selectedMember.username,
          newPassword: modalPassword,
        }),
      });
      const data = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) {
        setUserErr(data.error || "Failed to set member password.");
        return;
      }
      setUserMsg(
        data.message || `Password updated for @${selectedMember.username}.`
      );
      setPasswordModalOpen(false);
    } catch {
      setUserErr("Network error while setting password.");
    } finally {
      setPasswordModalBusy(false);
    }
  };

  const handleRemoveMember = async () => {
    if (!selectedMember || selectedMember.rbacRole === "SUPER_ADMIN") return;
    const ok = window.confirm(
      `Remove ${selectedMember.name} (@${selectedMember.username}) from active AXON directory? This revokes wing leadership, clears assignments, logs role history, and blocks portal sign-in immediately.`
    );
    if (!ok) return;

    setRemovingUser(true);
    setUserMsg(null);
    setUserErr(null);
    try {
      const res = await fetch("/api/admin/governance", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: selectedMember.username,
          accountStatus: "removed",
          rbacRole: "PENDING_APPLICANT",
          supervisedWings: [],
          note: "Removed via Admin Governance one-click action",
        }),
      });
      const data = (await res.json()) as {
        member?: SafeSessionMember;
        roleHistory?: RoleHistoryEntry[];
        wings?: Wing[];
        error?: string;
      };
      if (!res.ok || !data.member) {
        setUserErr(data.error || "Failed to remove member.");
        return;
      }
      onMembersChange(
        members.map((m) =>
          m.username === data.member!.username ? data.member! : m
        )
      );
      if (data.wings) {
        onWingsChange(data.wings);
      }
      if (data.roleHistory) {
        onRoleHistoryChange(data.roleHistory);
      }
      setEditRole(data.member.rbacRole);
      setEditWingId(data.member.wingId || "");
      setEditDesignation(data.member.designation);
      setEditReportsTo("");
      setEditAccountStatus("removed");
      setEditSupervisedWings([]);
      setUserMsg(
        `Removed @${data.member.username}: status set to removed, personal leadership/wing pointers cleared (directorates preserved), and login blocked.`
      );
    } catch {
      setUserErr("Network error while removing member.");
    } finally {
      setRemovingUser(false);
    }
  };

  const handleSaveUserGovernance = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingUser(true);
    setUserMsg(null);
    setUserErr(null);
    try {
      const isMultiWingTier =
        editRole === "CORE_LEAD" ||
        editRole === "DIRECTOR" ||
        editRole === "CO_DIRECTOR";
      const res = await fetch("/api/admin/governance", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: selectedUsername,
          rbacRole: editRole,
          wingId: editWingId,
          designation: editDesignation.trim(),
          reportsToUsername: editReportsTo,
          supervisedWings: isMultiWingTier ? editSupervisedWings : undefined,
          featurePermissions: editPerms,
          accountStatus: editAccountStatus,
          note: governanceNote.trim() || undefined,
        }),
      });
      const data = (await res.json()) as {
        member?: SafeSessionMember;
        roleHistory?: RoleHistoryEntry[];
        wings?: Wing[];
        error?: string;
      };
      if (!res.ok || !data.member) {
        setUserErr(data.error || "Failed to update user governance.");
        return;
      }
      onMembersChange(
        members.map((m) =>
          m.username === data.member!.username ? data.member! : m
        )
      );
      if (data.wings) {
        onWingsChange(data.wings);
      }
      if (data.roleHistory) {
        onRoleHistoryChange(data.roleHistory);
      }
      setUserMsg(
        `Saved governance, reporting line, and feature toggles for ${data.member.name} (tenure history preserved).`
      );
      setGovernanceNote("");
    } catch {
      setUserErr("Network error while saving user governance.");
    } finally {
      setSavingUser(false);
    }
  };

  const handleSaveOrgTitles = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingTitles(true);
    setTitlesMsg(null);
    setTitlesErr(null);
    try {
      const res = await fetch("/api/admin/governance", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "settings",
          topTitle: topTitle.trim(),
          roleTitles,
        }),
      });
      const data = (await res.json()) as {
        organizationSettings?: OrganizationSettings;
        error?: string;
      };
      if (!res.ok || !data.organizationSettings) {
        setTitlesErr(data.error || "Failed to update position titles.");
        return;
      }
      onSettingsChange(data.organizationSettings);
      setTitlesMsg(
        `Saved custom position titles (Top Role: ${data.organizationSettings.topTitle}).`
      );
    } catch {
      setTitlesErr("Network error while saving titles.");
    } finally {
      setSavingTitles(false);
    }
  };

  const handleSaveDirectorate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingWing(true);
    setWingMsg(null);
    setWingErr(null);
    try {
      const res = await fetch("/api/admin/directorates", {
        method: editingWingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingWingId || undefined,
          name: wName,
          directorate: wDirectorate,
          code: wCode,
          leadUsername: wLeadUser,
          coLeadUsername: wCoLeadUser,
          reportsToUsername: wReportsToUser,
          tagline: wTagline,
          mandate: wMandate,
          focus: wFocus
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          tools: wTools
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          status: wStatus,
        }),
      });
      const data = (await res.json()) as {
        directorate?: Wing;
        error?: string;
      };
      if (!res.ok || !data.directorate) {
        setWingErr(data.error || "Failed to save directorate.");
        return;
      }
      const exists = wings.some((w) => w.id === data.directorate!.id);
      onWingsChange(
        exists
          ? wings.map((w) =>
              w.id === data.directorate!.id ? data.directorate! : w
            )
          : [...wings, data.directorate!]
      );
      setWingMsg(
        `${exists ? "Updated" : "Created"} directorate "${data.directorate.name}".`
      );
      resetWingForm();
    } catch {
      setWingErr("Network error while saving directorate.");
    } finally {
      setSavingWing(false);
    }
  };

  if (mode === "users") {
    return (
      <div className="space-y-8 mt-8 pt-8 border-t border-void-border font-mono text-xs">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <form
            onSubmit={handleSaveUserGovernance}
            className="lg:col-span-7 p-6 rounded-xl bg-void-card border border-cyan-axon/40 space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-cyan-axon text-[11px] uppercase font-bold">
                  <UserCog className="w-4 h-4" />
                  <span>Dynamic Role, Wing, Reporting &amp; Feature Toggles</span>
                </div>
                <h3 className="font-serif text-xl font-bold text-ink font-sans mt-1">
                  Manage User Governance &amp; Permissions
                </h3>
              </div>

              {selectedMember && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleOpenPasswordModal}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-void-subtle border border-cyan-axon/40 text-cyan-axon hover:bg-cyan-axon/10 text-[11px] font-bold"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    Set / Reset Password
                  </button>
                  {selectedMember.rbacRole !== "SUPER_ADMIN" && (
                    <button
                      type="button"
                      onClick={handleRemoveMember}
                      disabled={removingUser}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-red-500/10 border border-red-500/40 text-red-500 hover:bg-red-500/20 text-[11px] font-bold disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      {removingUser ? "Removing..." : "Remove Member"}
                    </button>
                  )}
                </div>
              )}
            </div>

            {userErr && (
              <div className="p-3 rounded bg-red-500/10 border border-red-500/40 text-red-500">
                {userErr}
              </div>
            )}
            {userMsg && (
              <div className="p-3 rounded bg-circuit-green/10 border border-circuit-green/40 text-circuit-green">
                {userMsg}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-slate-700 dark:text-slate-300 mb-1 uppercase text-[10px]">
                  Select Member (@username)
                </label>
                <select
                  value={selectedUsername}
                  onChange={(e) => handleSelectMember(e.target.value)}
                  className="w-full bg-void-400 border border-void-border rounded px-3 py-2 text-ink"
                >
                  {members.map((m) => (
                    <option key={m.username} value={m.username}>
                      {m.name} (@{m.username}) — {m.rbacRole} • {m.wing}
                      {m.accountStatus === "removed" ? " [REMOVED]" : ""}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-700 dark:text-slate-300 mb-1 uppercase text-[10px]">
                  RBAC Tier / Promote / Demote
                </label>
                <select
                  value={editRole}
                  onChange={(e) => {
                    const nextR = e.target.value as PortalRole;
                    setEditRole(nextR);
                    setEditPerms(
                      resolveFeaturePermissions(nextR, editWingId, undefined)
                    );
                  }}
                  className="w-full bg-void-400 border border-void-border rounded px-3 py-2 text-ink"
                >
                  {ROLE_OPTIONS.map((r) => (
                    <option key={r} value={r}>
                      {r} ({organizationSettings.roleTitles[r] || r})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-700 dark:text-slate-300 mb-1 uppercase text-[10px]">
                  Account Status (Active / Removed)
                </label>
                <select
                  value={editAccountStatus}
                  onChange={(e) =>
                    setEditAccountStatus(
                      e.target.value as "approved" | "pending" | "removed"
                    )
                  }
                  className="w-full bg-void-400 border border-void-border rounded px-3 py-2 text-ink"
                >
                  <option value="approved">Approved / Active</option>
                  <option value="pending">Pending Review</option>
                  <option value="removed">Removed / Deactivated</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-700 dark:text-slate-300 mb-1 uppercase text-[10px]">
                  Assigned Wing / Directorate
                </label>
                <select
                  value={editWingId}
                  onChange={(e) => setEditWingId(e.target.value)}
                  className="w-full bg-void-400 border border-void-border rounded px-3 py-2 text-ink"
                >
                  <option value="executive-council">Executive Council</option>
                  <option value="finance-audit">Independent Audit Line</option>
                  {wings.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name} ({w.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-700 dark:text-slate-300 mb-1 uppercase text-[10px]">
                  Custom Position Designation
                </label>
                <input
                  required
                  value={editDesignation}
                  onChange={(e) => setEditDesignation(e.target.value)}
                  placeholder="e.g. Chairman, General Secretary, Director"
                  className="w-full bg-void-400 border border-void-border rounded px-3 py-2 text-ink"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-slate-700 dark:text-slate-300 mb-1 uppercase text-[10px]">
                  Reports To (Direct Supervisor / Director)
                </label>
                <select
                  value={editReportsTo}
                  onChange={(e) => setEditReportsTo(e.target.value)}
                  className="w-full bg-void-400 border border-void-border rounded px-3 py-2 text-ink"
                >
                  <option value="">Default from Wing / None</option>
                  {members
                    .filter((m) => m.username !== selectedUsername)
                    .map((m) => (
                      <option key={m.username} value={m.username}>
                        {m.name} (@{m.username}) — {m.designation}
                      </option>
                    ))}
                </select>
              </div>

              {(editRole === "CORE_LEAD" ||
                editRole === "DIRECTOR" ||
                editRole === "CO_DIRECTOR") && (
                <div className="sm:col-span-2 p-3 rounded-lg bg-void-subtle border border-void-border space-y-2">
                  <div className="text-[10px] uppercase text-cyan-axon font-bold">
                    {editRole === "CORE_LEAD"
                      ? "Allotted Wings / Directors (Core Lead Supervision Scope)"
                      : "Additional Assigned Wings / Directorates (Multi-Wing Scope, Optional)"}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {wings.map((w) => {
                      const checked = editSupervisedWings.includes(w.id);
                      return (
                        <label
                          key={w.id}
                          className="flex items-center gap-2 text-[11px] text-ink cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setEditSupervisedWings((prev) =>
                                e.target.checked
                                  ? [...prev, w.id]
                                  : prev.filter((id) => id !== w.id)
                              )
                            }
                          />
                          <span>
                            {w.name} ({w.lead})
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Granular Feature Permission Switches */}
            <div className="pt-3 border-t border-void-border space-y-3">
              <div className="flex items-center gap-2 text-cyan-axon text-[11px] uppercase font-bold">
                <Sliders className="w-3.5 h-3.5" />
                <span>Per-User Feature Permission Switches</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {FEATURE_PERMISSION_DEFINITIONS.map((def) => {
                  const enabled = editPerms[def.key];
                  return (
                    <label
                      key={def.key}
                      className={`p-3 rounded-lg border flex items-start gap-2.5 cursor-pointer transition-colors ${
                        enabled
                          ? "bg-circuit-green/10 border-circuit-green/40"
                          : "bg-void-subtle border-void-border"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={enabled}
                        onChange={(e) =>
                          setEditPerms((prev) => ({
                            ...prev,
                            [def.key]: e.target.checked,
                          }))
                        }
                        className="mt-0.5"
                      />
                      <div>
                        <div className="font-bold text-ink text-[11px]">
                          {def.label}
                        </div>
                        <div className="text-[10px] text-ink-muted font-sans">
                          {def.description}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-slate-700 dark:text-slate-300 mb-1 uppercase text-[10px]">
                Tenure History Audit Note (optional)
              </label>
              <input
                value={governanceNote}
                onChange={(e) => setGovernanceNote(e.target.value)}
                placeholder="e.g., Q1 2027 council reshuffle / appointed wing director"
                className="w-full bg-void-400 border border-void-border rounded px-3 py-2 text-ink"
              />
            </div>

            <button
              type="submit"
              disabled={savingUser}
              className="w-full py-2.5 bg-cyan-axon text-white dark:text-[#07090E] font-bold uppercase rounded disabled:opacity-60"
            >
              {savingUser
                ? "Saving Changes..."
                : "Save Role, Reporting & Feature Toggles"}
            </button>
          </form>

          {/* Tenure & Role History Log */}
          <div className="lg:col-span-5 p-6 rounded-xl bg-void-card border border-void-border space-y-4">
            <div className="flex items-center gap-2 text-circuit-green text-[11px] uppercase font-bold">
              <History className="w-4 h-4" />
              <span>Immutable Tenure &amp; Role History ({roleHistory.length})</span>
            </div>
            <p className="text-[11px] text-ink-muted font-sans">
              Every promotion, wing transfer, demotion, or removal is logged
              permanently without erasing prior institutional tenure.
            </p>
            <div className="space-y-2.5 max-h-[620px] overflow-y-auto pr-1">
              {roleHistory.length === 0 ? (
                <div className="p-4 rounded border border-dashed border-void-border text-ink-muted">
                  No role transitions recorded yet. Changes saved on the left
                  appear here permanently.
                </div>
              ) : (
                roleHistory.map((h) => (
                  <div
                    key={h.id}
                    className="p-3 rounded-lg bg-void-subtle border border-void-border space-y-1"
                  >
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-cyan-axon font-bold">
                        {h.memberName} (@{h.username})
                      </span>
                      <span className="text-ink-muted">
                        {h.changedAt.split("T")[0]}
                      </span>
                    </div>
                    <div className="text-[11px] text-ink">
                      Role:{" "}
                      <span className="text-ink-muted">{h.previousRole}</span> →{" "}
                      <span className="text-circuit-green font-bold">
                        {h.newRole}
                      </span>
                    </div>
                    {(h.previousWingId !== h.newWingId ||
                      h.previousDesignation !== h.newDesignation) && (
                      <div className="text-[10px] text-slate-600 dark:text-slate-400">
                        {h.previousDesignation} ({h.previousWingId}) →{" "}
                        {h.newDesignation} ({h.newWingId})
                      </div>
                    )}
                    <div className="text-[10px] text-ink-muted">
                      By {h.changedBy} {h.note ? `• ${h.note}` : ""}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {passwordModalOpen && selectedMember && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="set-password-modal-title"
            className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <form
              onSubmit={handleSaveModalPassword}
              className="w-full max-w-md rounded-2xl bg-void-card border border-cyan-axon/50 p-6 space-y-4 font-mono text-xs shadow-2xl"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[10px] uppercase text-cyan-axon font-bold">
                    SUPER_ADMIN CREDENTIAL MODAL
                  </div>
                  <h4
                    id="set-password-modal-title"
                    className="font-serif text-xl font-bold text-ink font-sans mt-1"
                  >
                    Set / Reset Password
                  </h4>
                  <p className="text-[11px] text-ink-muted font-sans mt-0.5">
                    Target: <strong className="text-ink">{selectedMember.name}</strong> (@
                    {selectedMember.username} · {selectedMember.email})
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPasswordModalOpen(false)}
                  aria-label="Close modal"
                  className="p-1.5 rounded bg-void-subtle border border-void-border text-ink hover:border-cyan-axon"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="uppercase text-[10px] text-slate-700 dark:text-slate-300">
                    New Portal Password (Min 8 chars)
                  </label>
                  <button
                    type="button"
                    onClick={generateRandomPassword}
                    className="text-[10px] text-cyan-axon hover:underline font-bold"
                  >
                    Generate Random Password
                  </button>
                </div>
                <div className="relative flex items-center gap-2">
                  <div className="relative flex-1">
                    <input
                      type={showModalPassword ? "text" : "password"}
                      required
                      minLength={8}
                      maxLength={128}
                      value={modalPassword}
                      onChange={(e) => {
                        setModalPassword(e.target.value);
                        setPasswordCopied(false);
                      }}
                      placeholder="Enter or generate password..."
                      className="w-full bg-void-400 border border-void-border rounded px-3 py-2.5 pr-9 text-ink"
                    />
                    <button
                      type="button"
                      onClick={() => setShowModalPassword((p) => !p)}
                      aria-label={showModalPassword ? "Hide password" : "Show password"}
                      className="absolute right-2.5 top-2.5 text-ink-muted hover:text-ink"
                    >
                      {showModalPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={!modalPassword}
                    onClick={() => {
                      void navigator.clipboard?.writeText(modalPassword);
                      setPasswordCopied(true);
                    }}
                    className="px-3 py-2.5 rounded bg-void-subtle border border-void-border text-ink hover:border-cyan-axon inline-flex items-center gap-1 disabled:opacity-40"
                  >
                    {passwordCopied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-circuit-green" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 text-cyan-axon" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPasswordModalOpen(false)}
                  className="px-4 py-2 rounded bg-void-subtle border border-void-border text-ink"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={passwordModalBusy || modalPassword.length < 8}
                  className="px-5 py-2 rounded bg-cyan-axon text-white dark:text-[#07090E] font-bold uppercase disabled:opacity-50"
                >
                  {passwordModalBusy ? "Updating..." : "Save Password"}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  // mode === "wings": Organization Position Titles + Directorates CRUD
  return (
    <div className="space-y-8 mt-8 pt-8 border-t border-void-border font-mono text-xs">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Editable Position Titles */}
        <form
          onSubmit={handleSaveOrgTitles}
          className="lg:col-span-5 p-6 rounded-xl bg-void-card border border-cyan-axon/40 space-y-4 h-fit"
        >
          <div className="flex items-center gap-2 text-cyan-axon text-[11px] uppercase font-bold">
            <ShieldCheck className="w-4 h-4" />
            <span>Dynamic Organization Position Titles</span>
          </div>
          <h3 className="font-serif text-xl font-bold text-ink font-sans">
            Top Title &amp; Role Nomenclature
          </h3>

          {titlesErr && (
            <div className="p-3 rounded bg-red-500/10 border border-red-500/40 text-red-500">
              {titlesErr}
            </div>
          )}
          {titlesMsg && (
            <div className="p-3 rounded bg-circuit-green/10 border border-circuit-green/40 text-circuit-green">
              {titlesMsg}
            </div>
          )}

          <div>
            <label className="block text-slate-700 dark:text-slate-300 mb-1 uppercase text-[10px]">
              Top Executive Title (e.g. President / Chairman)
            </label>
            <input
              required
              value={topTitle}
              onChange={(e) => {
                const v = e.target.value;
                setTopTitle(v);
                setRoleTitles((prev) => ({ ...prev, SUPER_ADMIN: v }));
              }}
              className="w-full bg-void-400 border border-void-border rounded px-3 py-2 text-ink"
            />
          </div>

          {(
            [
              "ADVISOR",
              "CORE_LEAD",
              "CORE_AUDITOR",
              "DIRECTOR",
              "CO_DIRECTOR",
              "APPROVED_MEMBER",
            ] as PortalRole[]
          ).map((role) => (
            <div key={role}>
              <label className="block text-slate-700 dark:text-slate-300 mb-1 uppercase text-[10px]">
                {role} Label
              </label>
              <input
                required
                value={roleTitles[role] || DEFAULT_ROLE_TITLES[role]}
                onChange={(e) =>
                  setRoleTitles((prev) => ({ ...prev, [role]: e.target.value }))
                }
                className="w-full bg-void-400 border border-void-border rounded px-3 py-2 text-ink"
              />
            </div>
          ))}

          <button
            type="submit"
            disabled={savingTitles}
            className="w-full py-2.5 bg-cyan-axon text-white dark:text-[#07090E] font-bold uppercase rounded disabled:opacity-60"
          >
            {savingTitles ? "Saving Titles..." : "Save Position Titles"}
          </button>
        </form>

        {/* Add / Edit Wing & Directorate */}
        <form
          onSubmit={handleSaveDirectorate}
          className="lg:col-span-7 p-6 rounded-xl bg-void-card border border-void-border space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2 text-circuit-green text-[11px] uppercase font-bold">
                <Building2 className="w-4 h-4" />
                <span>Directorates &amp; Wings Manager</span>
              </div>
              <h3 className="font-serif text-xl font-bold text-ink font-sans">
                {editingWingId
                  ? `Editing Directorate: ${editingWingId}`
                  : "Add New Wing / Directorate"}
              </h3>
            </div>
            {editingWingId && (
              <button
                type="button"
                onClick={resetWingForm}
                className="px-3 py-1 rounded border border-void-border text-ink text-[10px]"
              >
                New Wing Mode
              </button>
            )}
          </div>

          {wingErr && (
            <div className="p-3 rounded bg-red-500/10 border border-red-500/40 text-red-500">
              {wingErr}
            </div>
          )}
          {wingMsg && (
            <div className="p-3 rounded bg-circuit-green/10 border border-circuit-green/40 text-circuit-green">
              {wingMsg}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              required
              value={wName}
              onChange={(e) => setWName(e.target.value)}
              placeholder="Short Name (e.g. Applied AI)"
              className="bg-void-400 border border-void-border rounded px-3 py-2 text-ink"
            />
            <input
              value={wDirectorate}
              onChange={(e) => setWDirectorate(e.target.value)}
              placeholder="Full Directorate Title (auto-filled if blank)"
              className="bg-void-400 border border-void-border rounded px-3 py-2 text-ink sm:col-span-2"
            />
            <input
              value={wCode}
              onChange={(e) => setWCode(e.target.value)}
              placeholder="Short Code (auto-generated if blank)"
              className="bg-void-400 border border-void-border rounded px-3 py-2 text-ink"
            />
            <select
              value={wStatus}
              onChange={(e) => setWStatus(e.target.value as Wing["status"])}
              className="bg-void-400 border border-void-border rounded px-3 py-2 text-ink"
            >
              <option value="Active">Active</option>
              <option value="Incubating">Incubating</option>
              <option value="Expanding">Expanding</option>
              <option value="Archived">Archived</option>
            </select>
            <select
              value={wReportsToUser}
              onChange={(e) => setWReportsToUser(e.target.value)}
              className="bg-void-400 border border-void-border rounded px-3 py-2 text-ink"
            >
              <option value="">Reports To (Core Lead)...</option>
              {members
                .filter(
                  (m) =>
                    m.rbacRole === "CORE_LEAD" || m.rbacRole === "SUPER_ADMIN"
                )
                .map((m) => (
                  <option key={m.username} value={m.username}>
                    Reports To: {m.name} (@{m.username})
                  </option>
                ))}
            </select>
            <select
              value={wLeadUser}
              onChange={(e) => setWLeadUser(e.target.value)}
              className="bg-void-400 border border-void-border rounded px-3 py-2 text-ink"
            >
              <option value="">Select Director...</option>
              {members.map((m) => (
                <option key={m.username} value={m.username}>
                  Director: {m.name} (@{m.username})
                </option>
              ))}
            </select>
            <select
              value={wCoLeadUser}
              onChange={(e) => setWCoLeadUser(e.target.value)}
              className="bg-void-400 border border-void-border rounded px-3 py-2 text-ink sm:col-span-2"
            >
              <option value="">Select Co-Director (optional)...</option>
              {members.map((m) => (
                <option key={m.username} value={m.username}>
                  Co-Director: {m.name} (@{m.username})
                </option>
              ))}
            </select>
            <input
              value={wTagline}
              onChange={(e) => setWTagline(e.target.value)}
              placeholder="One-line charter tagline (optional)"
              className="bg-void-400 border border-void-border rounded px-3 py-2 text-ink sm:col-span-3"
            />
            <textarea
              rows={2}
              value={wMandate}
              onChange={(e) => setWMandate(e.target.value)}
              placeholder="Directorate operational mandate (optional)..."
              className="bg-void-400 border border-void-border rounded px-3 py-2 text-ink sm:col-span-3"
            />
            <input
              value={wFocus}
              onChange={(e) => setWFocus(e.target.value)}
              placeholder="Focus areas (comma separated)"
              className="bg-void-400 border border-void-border rounded px-3 py-2 text-ink sm:col-span-2"
            />
            <input
              value={wTools}
              onChange={(e) => setWTools(e.target.value)}
              placeholder="Toolchain (comma separated)"
              className="bg-void-400 border border-void-border rounded px-3 py-2 text-ink"
            />
          </div>

          <button
            type="submit"
            disabled={savingWing}
            className="px-5 py-2.5 bg-circuit-green text-white dark:text-[#07090E] font-bold uppercase rounded inline-flex items-center gap-2 disabled:opacity-60"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>
              {savingWing
                ? "Saving Directorate..."
                : editingWingId
                ? "Update Directorate"
                : "Create Directorate / Wing"}
            </span>
          </button>

          {/* Click any existing wing to edit */}
          <div className="pt-3 border-t border-void-border">
            <div className="text-[10px] uppercase text-ink-muted mb-2">
              Click any wing below to load into editor:
            </div>
            <div className="flex flex-wrap gap-2">
              {wings.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => loadWingForEdit(w)}
                  className={`px-2.5 py-1 rounded border text-[10px] transition-colors ${
                    editingWingId === w.id
                      ? "bg-cyan-axon text-white dark:text-[#07090E] border-cyan-axon font-bold"
                      : "bg-void-subtle border-void-border text-ink hover:border-cyan-axon"
                  }`}
                >
                  {w.name} ({w.status})
                </button>
              ))}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
