"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ShieldCheck,
  ChevronDown,
  Menu,
  X,
  ArrowUpRight,
  Terminal,
  UserCheck,
  Users,
  LogOut,
} from "lucide-react";
import type { SessionUser } from "@/lib/types";
import { canAccessAdmin, canAccessDashboard } from "@/lib/rbac";
import ThemeToggle from "@/components/ThemeToggle";

export default function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [utilitiesOpen, setUtilitiesOpen] = useState(false);
  const [sessionUser, setSessionUser] = useState<SessionUser | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const fetchSession = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as {
          authenticated: boolean;
          user: SessionUser | null;
        };
        setSessionUser(data.authenticated ? data.user : null);
      }
    } catch {
      setSessionUser(null);
    }
  }, []);

  useEffect(() => {
    fetchSession();
    const handler = () => fetchSession();
    window.addEventListener("axon-auth-changed", handler);
    return () => window.removeEventListener("axon-auth-changed", handler);
  }, [fetchSession, pathname]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node)
      ) {
        setUtilitiesOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setUtilitiesOpen(false);
        setMobileMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, []);

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setSessionUser(null);
    window.dispatchEvent(new Event("axon-auth-changed"));
    router.push("/");
    router.refresh();
  };

  return (
    <header className="sticky top-0 z-50 w-full bg-void/95 backdrop-blur-md border-b border-void-border no-print">
      {/* Top micro-bar */}
      <div className="border-b border-void-border bg-void-subtle/70 px-4 py-1 text-[11px] font-mono text-ink-muted">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-block w-1.5 h-1.5 rounded-full bg-circuit-green shrink-0"></span>
            <span className="truncate">UET LAHORE // IMAC NODE 01</span>
            <span className="hidden sm:inline opacity-40">|</span>
            <span className="hidden sm:inline">INDEPENDENT UMBRELLA NETWORK</span>
          </div>
          <div className="flex items-center gap-3 text-[10px] shrink-0">
            {sessionUser ? (
              <>
                <Link
                  href={
                    canAccessAdmin(sessionUser.rbacRole)
                      ? "/admin"
                      : "/dashboard"
                  }
                  className="text-circuit-green hover:underline font-semibold uppercase"
                >
                  {sessionUser.name} ({sessionUser.memberId})
                </Link>
                <span className="opacity-40">|</span>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="text-ink-muted hover:text-red-500 transition-colors inline-flex items-center gap-1"
                >
                  <LogOut className="w-3 h-3" />
                  <span>SIGN OUT</span>
                </button>
              </>
            ) : (
              <Link
                href="/login"
                className="text-ink-muted hover:text-ink transition-colors"
              >
                @ASKME.PK PORTAL LOGIN
              </Link>
            )}
          </div>
        </div>
      </div>

      {/* Main navigation */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          {/* Logo & Brand Identity */}
          <Link href="/" className="flex items-center gap-3 group">
            <div className="w-9 h-9 rounded bg-void-card border border-void-border flex items-center justify-center p-1 group-hover:border-cyan-axon/60 transition-colors">
              <Image
                src="/assets/axon-mark.svg"
                alt="AXON Brand Mark"
                width={32}
                height={32}
                className="w-full h-full object-contain"
                priority
              />
            </div>
            <div className="flex flex-col">
              <span className="font-serif text-lg font-bold tracking-tight text-ink group-hover:text-cyan-axon transition-colors">
                AXON
              </span>
              <span className="text-[10px] font-mono tracking-wider text-ink-muted uppercase -mt-1">
                Together We Transmit
              </span>
            </div>
          </Link>

          {/* Desktop Nav Links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center space-x-1 lg:space-x-2"
          >
            <Link
              href="/about"
              className={`px-3 py-1.5 text-xs font-mono uppercase tracking-wider rounded transition-colors ${
                pathname === "/about"
                  ? "text-cyan-axon bg-void-subtle"
                  : "text-slate-700 dark:text-slate-300 hover:text-ink hover:bg-void-subtle"
              }`}
            >
              About
            </Link>
            <Link
              href="/wings"
              className={`px-3 py-1.5 text-xs font-mono uppercase tracking-wider rounded transition-colors ${
                pathname?.startsWith("/wings")
                  ? "text-cyan-axon bg-void-subtle"
                  : "text-slate-700 dark:text-slate-300 hover:text-ink hover:bg-void-subtle"
              }`}
            >
              11 Directorates
            </Link>
            <Link
              href="/events"
              className={`px-3 py-1.5 text-xs font-mono uppercase tracking-wider rounded transition-colors ${
                pathname?.startsWith("/events")
                  ? "text-cyan-axon bg-void-subtle"
                  : "text-slate-700 dark:text-slate-300 hover:text-ink hover:bg-void-subtle"
              }`}
            >
              Events
            </Link>
            <Link
              href="/projects"
              className={`px-3 py-1.5 text-xs font-mono uppercase tracking-wider rounded transition-colors ${
                pathname?.startsWith("/projects")
                  ? "text-cyan-axon bg-void-subtle"
                  : "text-slate-700 dark:text-slate-300 hover:text-ink hover:bg-void-subtle"
              }`}
            >
              Projects
            </Link>
            <Link
              href="/blogs"
              className={`px-3 py-1.5 text-xs font-mono uppercase tracking-wider rounded transition-colors ${
                pathname?.startsWith("/blogs")
                  ? "text-cyan-axon bg-void-subtle"
                  : "text-slate-700 dark:text-slate-300 hover:text-ink hover:bg-void-subtle"
              }`}
            >
              Research &amp; Blogs
            </Link>

            {/* Discreet Utilities Dropdown */}
            <div className="relative" ref={dropdownRef}>
              <button
                type="button"
                aria-expanded={utilitiesOpen}
                onClick={() => setUtilitiesOpen((prev) => !prev)}
                className="px-3 py-1.5 text-xs font-mono uppercase tracking-wider text-ink-muted hover:text-ink hover:bg-void-subtle rounded flex items-center gap-1 transition-colors"
              >
                <span>More</span>
                <ChevronDown
                  className={`w-3 h-3 transition-transform ${
                    utilitiesOpen ? "rotate-180" : ""
                  }`}
                />
              </button>

              {utilitiesOpen && (
                <div className="absolute right-0 mt-2 w-64 rounded-lg bg-void-card border border-void-border p-2 text-xs font-mono z-50">
                  <div className="text-[10px] text-ink-muted uppercase px-3 py-1 border-b border-void-border">
                    Utilities &amp; Portals
                  </div>
                  <Link
                    href="/verify"
                    onClick={() => setUtilitiesOpen(false)}
                    className="flex items-center gap-2.5 px-3 py-2 text-ink hover:text-cyan-axon hover:bg-void-subtle rounded mt-1"
                  >
                    <ShieldCheck className="w-4 h-4 text-cyan-axon shrink-0" />
                    <div>
                      <div className="font-semibold">Verify Credential</div>
                      <div className="text-[10px] text-ink-muted">
                        Certificate &amp; Member ID Audit
                      </div>
                    </div>
                  </Link>
                  <Link
                    href="/talent"
                    onClick={() => setUtilitiesOpen(false)}
                    className="flex items-center gap-2.5 px-3 py-2 text-ink hover:text-cyan-axon hover:bg-void-subtle rounded mt-1"
                  >
                    <Users className="w-4 h-4 text-cyan-axon shrink-0" />
                    <div>
                      <div className="font-semibold">Talent Directory</div>
                      <div className="text-[10px] text-ink-muted">
                        Verified Member Portfolios
                      </div>
                    </div>
                  </Link>
                  <Link
                    href="/dashboard"
                    onClick={() => setUtilitiesOpen(false)}
                    className="flex items-center gap-2.5 px-3 py-2 text-ink hover:text-cyan-axon hover:bg-void-subtle rounded mt-1"
                  >
                    <UserCheck className="w-4 h-4 text-circuit-green shrink-0" />
                    <div>
                      <div className="font-semibold">Member Dashboard</div>
                      <div className="text-[10px] text-ink-muted">
                        Digital ID &amp; Portfolio Builder
                      </div>
                    </div>
                  </Link>
                  <Link
                    href="/admin"
                    onClick={() => setUtilitiesOpen(false)}
                    className="flex items-center gap-2.5 px-3 py-2 text-ink hover:text-cyan-axon hover:bg-void-subtle rounded mt-1"
                  >
                    <Terminal className="w-4 h-4 text-ink-muted shrink-0" />
                    <div>
                      <div className="font-semibold">Admin Console</div>
                      <div className="text-[10px] text-ink-muted">
                        Executive Council Moderation
                      </div>
                    </div>
                  </Link>
                </div>
              )}
            </div>
          </nav>

          {/* Right Action CTAs + Theme Toggle */}
          <div className="hidden sm:flex items-center gap-2.5">
            <ThemeToggle />
            {sessionUser && canAccessDashboard(sessionUser.rbacRole) ? (
              <Link
                href="/dashboard"
                className="px-4 py-2 text-xs font-mono uppercase tracking-wider text-white dark:text-[#07090E] bg-cyan-axon hover:opacity-90 font-semibold rounded transition-opacity flex items-center gap-1.5"
              >
                <span>Dashboard</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            ) : (
              <Link
                href="/join"
                className="px-4 py-2 text-xs font-mono uppercase tracking-wider text-white dark:text-[#07090E] bg-cyan-axon hover:opacity-90 font-semibold rounded transition-opacity flex items-center gap-1.5"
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
        <div className="md:hidden border-t border-void-border bg-void-card px-4 pt-3 pb-6 space-y-2 font-mono text-sm">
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
            11 Directorates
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
          <Link
            href="/talent"
            onClick={() => setMobileMenuOpen(false)}
            className="block py-2 text-ink hover:text-cyan-axon"
          >
            Talent Directory
          </Link>
          <div className="pt-2 border-t border-void-border">
            <Link
              href="/verify"
              onClick={() => setMobileMenuOpen(false)}
              className="flex items-center gap-2 py-2 text-cyan-axon"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>Verify Credential / Member ID</span>
            </Link>
            <Link
              href="/dashboard"
              onClick={() => setMobileMenuOpen(false)}
              className="flex items-center gap-2 py-2 text-ink"
            >
              <UserCheck className="w-4 h-4 text-circuit-green" />
              <span>Member Dashboard &amp; Digital ID</span>
            </Link>
            <Link
              href="/admin"
              onClick={() => setMobileMenuOpen(false)}
              className="flex items-center gap-2 py-2 text-ink-muted"
            >
              <Terminal className="w-4 h-4" />
              <span>Admin Management Console</span>
            </Link>
          </div>
          <div className="pt-3">
            <Link
              href="/join"
              onClick={() => setMobileMenuOpen(false)}
              className="block w-full py-2.5 text-center text-xs font-mono uppercase bg-cyan-axon text-white dark:text-[#07090E] font-semibold rounded"
            >
              Join AXON Network
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}
