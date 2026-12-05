"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Menu,
  X,
  ArrowUpRight,
  Bell,
  CheckCheck,
  Clock,
  CheckCircle2,
  ClipboardList,
} from "lucide-react";
import type {
  NotificationItem,
  SessionUser,
  UserFeaturePermissions,
} from "@/lib/types";
import { canAccessDashboard, canOpenAdminWorkspace } from "@/lib/rbac";
import AxonMark from "@/components/AxonMark";
import LogoutButton from "@/components/LogoutButton";
import ThemeToggle from "@/components/ThemeToggle";

export default function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);
  const [sessionUser, setSessionUser] = useState<SessionUser | null>(null);
  const [permissions, setPermissions] = useState<UserFeaturePermissions | null>(
    null
  );
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadNotifications, setUnreadNotifications] = useState(0);

  const loadNotifications = useCallback(async () => {
    try {
      const notifRes = await fetch("/api/notifications", {
        cache: "no-store",
      });
      if (notifRes.ok) {
        const nd = (await notifRes.json()) as {
          notifications?: NotificationItem[];
          unreadCount?: number;
        };
        setNotifications(Array.isArray(nd.notifications) ? nd.notifications : []);
        setUnreadNotifications(nd.unreadCount || 0);
      }
    } catch {
      // ignore transient network errors
    }
  }, []);

  const fetchSession = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as {
          authenticated: boolean;
          user: SessionUser | null;
          permissions?: UserFeaturePermissions | null;
        };
        const user = data.authenticated ? data.user : null;
        setSessionUser(user);
        setPermissions(data.authenticated ? data.permissions || null : null);
        if (user && canAccessDashboard(user.rbacRole)) {
          await loadNotifications();
        } else {
          setNotifications([]);
          setUnreadNotifications(0);
        }
      }
    } catch {
      setSessionUser(null);
      setPermissions(null);
      setNotifications([]);
      setUnreadNotifications(0);
    }
  }, [loadNotifications]);

  useEffect(() => {
    fetchSession();
    const handler = () => fetchSession();
    const notifHandler = () => loadNotifications();
    window.addEventListener("axon-auth-changed", handler);
    window.addEventListener("axon-notifications-changed", notifHandler);
    return () => {
      window.removeEventListener("axon-auth-changed", handler);
      window.removeEventListener("axon-notifications-changed", notifHandler);
    };
  }, [fetchSession, loadNotifications, pathname]);

  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMobileMenuOpen(false);
        setNotifOpen(false);
      }
    };
    const handleOutsideClick = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener("keydown", handleEscape);
    document.addEventListener("mousedown", handleOutsideClick);
    return () => {
      document.removeEventListener("keydown", handleEscape);
      document.removeEventListener("mousedown", handleOutsideClick);
    };
  }, []);

  const handleMarkNavNotificationRead = async (
    id?: string,
    targetLink?: string
  ) => {
    try {
      const res = await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(id ? { id } : { markAllRead: true }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          notifications?: NotificationItem[];
          unreadCount?: number;
        };
        if (Array.isArray(data.notifications)) {
          setNotifications(data.notifications);
        }
        setUnreadNotifications(data.unreadCount ?? 0);
        window.dispatchEvent(new Event("axon-notifications-changed"));
      }
    } catch {
      // ignore
    }
    if (targetLink) {
      setNotifOpen(false);
      router.push(targetLink);
    }
  };

  return (
    <header className="sticky top-0 z-50 w-full bg-void/90 backdrop-blur-md border-b border-void-border no-print">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          {/* Logo & Brand Identity */}
          <Link href="/" className="flex items-center gap-2.5 group shrink-0">
            <div className="w-9 h-9 rounded-lg border border-void-border/80 bg-void-card flex items-center justify-center p-1 group-hover:border-slate-400 dark:group-hover:border-slate-600 transition-colors">
              <AxonMark className="w-full h-full text-ink" />
            </div>
            <div className="flex flex-col leading-none">
              <span className="font-serif text-lg font-bold tracking-tight text-ink">
                AXON
              </span>
              <span className="text-[10px] font-sans tracking-wide text-ink-muted mt-0.5">
                Together We Transmit
              </span>
            </div>
          </Link>

          {/* Desktop Nav Links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-1"
          >
            <Link
              href="/about"
              className={`px-3 py-1.5 text-[13px] font-medium rounded-lg transition-colors ${
                pathname === "/about"
                  ? "text-ink bg-void-subtle"
                  : "text-slate-600 dark:text-slate-300 hover:text-ink hover:bg-void-subtle/70"
              }`}
            >
              About
            </Link>
            <Link
              href="/wings"
              className={`px-3 py-1.5 text-[13px] font-medium rounded-lg transition-colors ${
                pathname?.startsWith("/wings")
                  ? "text-ink bg-void-subtle"
                  : "text-slate-600 dark:text-slate-300 hover:text-ink hover:bg-void-subtle/70"
              }`}
            >
              Directorates
            </Link>
            <Link
              href="/events"
              className={`px-3 py-1.5 text-[13px] font-medium rounded-lg transition-colors ${
                pathname?.startsWith("/events")
                  ? "text-ink bg-void-subtle"
                  : "text-slate-600 dark:text-slate-300 hover:text-ink hover:bg-void-subtle/70"
              }`}
            >
              Events
            </Link>
            <Link
              href="/projects"
              className={`px-3 py-1.5 text-[13px] font-medium rounded-lg transition-colors ${
                pathname?.startsWith("/projects")
                  ? "text-ink bg-void-subtle"
                  : "text-slate-600 dark:text-slate-300 hover:text-ink hover:bg-void-subtle/70"
              }`}
            >
              Projects
            </Link>
            <Link
              href="/blogs"
              className={`px-3 py-1.5 text-[13px] font-medium rounded-lg transition-colors ${
                pathname?.startsWith("/blogs")
                  ? "text-ink bg-void-subtle"
                  : "text-slate-600 dark:text-slate-300 hover:text-ink hover:bg-void-subtle/70"
              }`}
            >
              Research &amp; Blogs
            </Link>
          </nav>

          {/* Right Action CTAs + Theme Toggle */}
          <div className="hidden sm:flex items-center gap-2.5">
            <ThemeToggle />
            {sessionUser && canAccessDashboard(sessionUser.rbacRole) ? (
              <div className="flex items-center gap-2">
                <div className="relative" ref={notifRef}>
                  <button
                    type="button"
                    aria-label="Workspace notifications"
                    aria-expanded={notifOpen}
                    onClick={() => {
                      const next = !notifOpen;
                      setNotifOpen(next);
                      if (next) void loadNotifications();
                    }}
                    className="relative p-2 rounded-lg border border-void-border/80 text-ink hover:border-cyan-axon transition-colors"
                  >
                    <Bell className="w-4 h-4 text-cyan-axon" />
                    {unreadNotifications > 0 && (
                      <span className="absolute -top-1 -right-1 px-1.5 py-0.5 rounded-full bg-cyan-axon text-white dark:text-[#0A0D14] text-[9px] font-bold leading-none">
                        {unreadNotifications}
                      </span>
                    )}
                  </button>

                  {notifOpen && (
                    <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-xl bg-void-card border border-void-border shadow-xl z-50 overflow-hidden">
                      <div className="px-4 py-3 border-b border-void-border flex items-center justify-between gap-2 bg-void-subtle/70">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-ink">
                            Notifications
                          </span>
                          {unreadNotifications > 0 && (
                            <span className="px-1.5 py-0.5 rounded-full bg-cyan-axon/15 text-cyan-axon font-mono text-[10px] font-bold">
                              {unreadNotifications} unread
                            </span>
                          )}
                        </div>
                        {unreadNotifications > 0 && (
                          <button
                            type="button"
                            onClick={() => void handleMarkNavNotificationRead()}
                            className="inline-flex items-center gap-1 text-[11px] font-mono text-cyan-axon hover:underline"
                          >
                            <CheckCheck className="w-3.5 h-3.5" />
                            <span>Mark all read</span>
                          </button>
                        )}
                      </div>

                      <div className="max-h-80 overflow-y-auto divide-y divide-void-border">
                        {notifications.length === 0 ? (
                          <div className="px-4 py-8 text-center text-xs text-ink-muted">
                            You&apos;re all caught up — no notifications yet.
                          </div>
                        ) : (
                          notifications.slice(0, 8).map((n) => (
                            <button
                              key={n.id}
                              type="button"
                              onClick={() =>
                                void handleMarkNavNotificationRead(
                                  n.id,
                                  n.link || "/dashboard?tab=notifications"
                                )
                              }
                              className={`w-full text-left px-4 py-3 flex items-start gap-3 transition-colors hover:bg-void-subtle/70 ${
                                n.isRead ? "opacity-75" : "bg-cyan-axon/[0.04]"
                              }`}
                            >
                              <span
                                className={`mt-1 w-2 h-2 rounded-full shrink-0 ${
                                  n.isRead
                                    ? "bg-transparent"
                                    : n.type === "task_overdue"
                                    ? "bg-red-500"
                                    : n.type === "task_completed"
                                    ? "bg-circuit-green"
                                    : "bg-cyan-axon"
                                }`}
                              />
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                                  <span
                                    className={`inline-flex items-center gap-1 font-bold uppercase ${
                                      n.type === "task_overdue"
                                        ? "text-red-500"
                                        : n.type === "task_completed"
                                        ? "text-circuit-green"
                                        : "text-cyan-axon"
                                    }`}
                                  >
                                    {n.type === "task_overdue" ? (
                                      <Clock className="w-3 h-3" />
                                    ) : n.type === "task_completed" ? (
                                      <CheckCircle2 className="w-3 h-3" />
                                    ) : (
                                      <ClipboardList className="w-3 h-3" />
                                    )}
                                    {n.title}
                                  </span>
                                  <span className="text-ink-muted">
                                    {n.createdAt.split("T")[0]}
                                  </span>
                                </div>
                                <div className="text-xs text-ink leading-snug line-clamp-2">
                                  {n.message}
                                </div>
                              </div>
                            </button>
                          ))
                        )}
                      </div>

                      <div className="px-4 py-2.5 border-t border-void-border bg-void-subtle/50 text-center">
                        <Link
                          href="/dashboard?tab=notifications"
                          onClick={() => setNotifOpen(false)}
                          className="text-[11px] font-mono text-cyan-axon hover:underline"
                        >
                          Open Full Notifications Inbox →
                        </Link>
                      </div>
                    </div>
                  )}
                </div>
                <Link
                  href={
                    canOpenAdminWorkspace(sessionUser.rbacRole, permissions)
                      ? "/admin"
                      : "/dashboard"
                  }
                  className="px-4 py-2 text-[13px] font-medium text-white dark:text-[#0A0D14] bg-[#0F172A] dark:bg-white hover:opacity-90 rounded-lg transition-opacity inline-flex items-center gap-1.5"
                >
                  <span>
                    {canOpenAdminWorkspace(sessionUser.rbacRole, permissions)
                      ? "Console"
                      : "Dashboard"}
                  </span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </Link>
                <LogoutButton
                  label="Sign Out"
                  redirectTo="/"
                  onAfterLogout={() => setSessionUser(null)}
                  className="px-3 py-2 rounded-lg border border-void-border/80 text-[13px] font-medium text-ink-muted hover:text-red-500 hover:border-red-500/40 inline-flex items-center gap-1.5 transition-colors disabled:opacity-60"
                />
              </div>
            ) : (
              <Link
                href="/join"
                className="px-4 py-2 text-[13px] font-medium text-white dark:text-[#0A0D14] bg-[#0F172A] dark:bg-white hover:opacity-90 rounded-lg transition-opacity inline-flex items-center gap-1.5"
              >
                <span>Join AXON</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            )}
          </div>

          {/* Mobile controls */}
          <div className="flex md:hidden items-center gap-2">
            <ThemeToggle compact />
            <button
              type="button"
              aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="p-2 text-ink-muted hover:text-ink"
            >
              {mobileMenuOpen ? (
                <X className="w-6 h-6" />
              ) : (
                <Menu className="w-6 h-6" />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile menu dropdown */}
      {mobileMenuOpen && (
        <div className="md:hidden border-t border-void-border bg-void-card px-4 pt-3 pb-6 space-y-1.5 font-sans text-sm">
          <Link
            href="/about"
            onClick={() => setMobileMenuOpen(false)}
            className="block py-2 text-ink hover:text-cyan-axon"
          >
            About AXON
          </Link>
          <Link
            href="/wings"
            onClick={() => setMobileMenuOpen(false)}
            className="block py-2 text-ink hover:text-cyan-axon"
          >
            Directorates
          </Link>
          <Link
            href="/events"
            onClick={() => setMobileMenuOpen(false)}
            className="block py-2 text-ink hover:text-cyan-axon"
          >
            Events &amp; Workshops
          </Link>
          <Link
            href="/projects"
            onClick={() => setMobileMenuOpen(false)}
            className="block py-2 text-ink hover:text-cyan-axon"
          >
            Student Projects
          </Link>
          <Link
            href="/blogs"
            onClick={() => setMobileMenuOpen(false)}
            className="block py-2 text-ink hover:text-cyan-axon"
          >
            Research &amp; Blogs
          </Link>
          <div className="pt-3">
            {sessionUser && canAccessDashboard(sessionUser.rbacRole) ? (
              <div className="flex flex-col gap-2">
                <Link
                  href="/dashboard?tab=notifications"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center justify-between w-full px-3.5 py-2.5 text-sm border border-void-border rounded-lg text-ink"
                >
                  <span className="inline-flex items-center gap-2">
                    <Bell className="w-4 h-4 text-cyan-axon" />
                    Notifications
                  </span>
                  {unreadNotifications > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-cyan-axon text-white dark:text-[#0A0D14] text-[10px] font-bold">
                      {unreadNotifications}
                    </span>
                  )}
                </Link>
                <Link
                  href={
                    canOpenAdminWorkspace(sessionUser.rbacRole, permissions)
                      ? "/admin"
                      : "/dashboard"
                  }
                  onClick={() => setMobileMenuOpen(false)}
                  className="block w-full py-2.5 text-center text-sm bg-[#0F172A] dark:bg-white text-white dark:text-[#0A0D14] font-medium rounded-lg"
                >
                  {canOpenAdminWorkspace(sessionUser.rbacRole, permissions)
                    ? "Open Console"
                    : "Open Dashboard"}
                </Link>
                <LogoutButton
                  label="Sign Out"
                  redirectTo="/"
                  onAfterLogout={() => {
                    setSessionUser(null);
                    setMobileMenuOpen(false);
                  }}
                  className="w-full py-2.5 text-center text-sm border border-void-border text-ink hover:text-red-500 hover:border-red-500/40 font-medium rounded-lg inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
                />
              </div>
            ) : (
              <Link
                href="/join"
                onClick={() => setMobileMenuOpen(false)}
                className="block w-full py-2.5 text-center text-sm bg-[#0F172A] dark:bg-white text-white dark:text-[#0A0D14] font-medium rounded-lg"
              >
                Apply to Join AXON
              </Link>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
