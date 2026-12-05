import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { WINGS } from "@/data/axonData";
import { getAllWings } from "@/lib/db";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Directorates & Operational Wings",
  description:
    "Explore AXON's specialized technical and operational wings, their Directors and Co-Directors, and active student initiatives originating at IMAC, UET Lahore.",
  alternates: { canonical: "https://askme.pk/wings" },
};

export default async function WingsPage() {
  const wings = await getAllWings(false).catch(() => WINGS);
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
      <div className="max-w-4xl border-b border-void-border pb-12 mb-12">
        <div className="text-xs font-mono uppercase tracking-widest text-cyan-axon mb-3">
          DIRECTORATE MATRIX // {wings.length} TEAMS
        </div>
        <h1 className="font-serif text-3xl sm:text-5xl font-normal text-ink leading-tight">
          Specialized Engineering Directorates &amp; Spin-Off Wings
        </h1>
        <p className="mt-6 text-base sm:text-lg text-slate-700 dark:text-slate-300 font-sans leading-relaxed">
          AXON structures its operations across {wings.length} dedicated
          directorates. Each wing functions with autonomous research roadmaps,
          industry partnerships, laboratory equipment access at IMAC, and
          student project supervision.
        </p>
      </div>

      <div className="space-y-10">
        {wings.map((wing, index) => (
          <article
            key={wing.id}
            id={wing.id}
            className="p-8 rounded-xl bg-void-card border border-void-border hover:border-cyan-axon/40 transition-colors scroll-mt-24"
          >
            <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-void-border font-mono text-xs mb-6">
              <div className="flex items-center gap-3">
                <span className="px-2 py-0.5 rounded bg-void-subtle border border-void-border text-cyan-axon font-bold">
                  {wing.code}
                </span>
                <span className="text-ink-muted">
                  INDEX: {String(index + 1).padStart(2, "0")} / {wings.length}
                </span>
                <span className="text-ink-muted">|</span>
                <span className="text-slate-700 dark:text-slate-300">
                  {wing.directorate}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-circuit-green"></span>
                <span className="text-circuit-green font-medium uppercase">
                  {wing.status}
                </span>
                <span className="text-ink-muted">•</span>
                <span className="text-ink-muted">
                  {wing.initiativesCount} Active Initiatives
                </span>
              </div>
            </div>

            <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6">
              <div className="max-w-3xl">
                <h2 className="font-serif text-2xl sm:text-3xl font-bold text-ink mb-2">
                  <Link
                    href={`/wings/${wing.slug}`}
                    className="hover:text-cyan-axon transition-colors"
                  >
                    {wing.name}
                  </Link>
                </h2>
                <p className="text-sm font-mono text-cyan-axon mb-4">
                  {wing.tagline}
                </p>
                <p className="text-sm text-slate-700 dark:text-slate-300 font-sans leading-relaxed">
                  {wing.mandate}
                </p>
              </div>

              <div className="p-4 rounded-xl bg-void-subtle border border-void-border font-mono text-xs shrink-0 w-full lg:w-72 space-y-3">
                <div className="text-[10px] text-ink-muted uppercase border-b border-void-border pb-1.5">
                  WING LEADERSHIP
                </div>
                {wing.leadUsername ? (
                  <Link
                    href={`/portfolio/${wing.leadUsername}`}
                    className="block hover:text-cyan-axon transition-colors"
                  >
                    <div className="text-[10px] text-cyan-axon uppercase">
                      DIRECTOR
                    </div>
                    <div className="font-serif text-base font-bold text-ink">
                      {wing.lead}
                    </div>
                  </Link>
                ) : (
                  <div>
                    <div className="text-[10px] text-cyan-axon uppercase">
                      DIRECTOR
                    </div>
                    <div className="font-serif text-base font-bold text-ink-muted">
                      Unassigned (Open Seat)
                    </div>
                  </div>
                )}
                {wing.coLeadUsername ? (
                  <Link
                    href={`/portfolio/${wing.coLeadUsername}`}
                    className="block pt-2 border-t border-void-border hover:text-cyan-axon transition-colors"
                  >
                    <div className="text-[10px] text-ink-muted uppercase">
                      CO-DIRECTOR
                    </div>
                    <div className="font-serif text-sm font-semibold text-slate-800 dark:text-slate-200">
                      {wing.coLead}
                    </div>
                  </Link>
                ) : (
                  <div className="pt-2 border-t border-void-border">
                    <div className="text-[10px] text-ink-muted uppercase">
                      CO-DIRECTOR
                    </div>
                    <div className="font-serif text-sm font-semibold text-ink-muted">
                      Unassigned (Open Seat)
                    </div>
                  </div>
                )}
                <div className="pt-2 border-t border-void-border text-[10px] text-ink-muted">
                  IMAC, UET Lahore Chapter Node
                </div>
              </div>
            </div>

            <div className="mt-8 pt-6 border-t border-void-border grid grid-cols-1 md:grid-cols-2 gap-6 font-mono text-xs">
              <div>
                <div className="text-ink-muted text-[11px] uppercase tracking-wider mb-2">
                  Research &amp; Engineering Pillars
                </div>
                <div className="flex flex-wrap gap-2">
                  {wing.focus.map((item) => (
                    <span
                      key={item}
                      className="px-2.5 py-1 rounded bg-void-subtle border border-void-border text-ink"
                    >
                      {item}
                    </span>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-ink-muted text-[11px] uppercase tracking-wider mb-2">
                  Standard Toolchains &amp; Environments
                </div>
                <div className="flex flex-wrap gap-2">
                  {wing.tools.map((tool) => (
                    <span
                      key={tool}
                      className="px-2.5 py-1 rounded bg-void-subtle border border-void-border text-cyan-axon"
                    >
                      {tool}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="mt-6 pt-4 border-t border-void-border flex flex-wrap items-center justify-between gap-4 font-mono text-xs">
              <Link
                href={`/wings/${wing.slug}`}
                className="text-slate-700 dark:text-slate-300 hover:text-cyan-axon underline"
              >
                View Directorate Charter &amp; Projects (/wings/{wing.slug})
              </Link>
              <Link
                href={`/join?wing=${wing.id}`}
                className="px-4 py-2 bg-void-subtle border border-cyan-axon text-cyan-axon hover:bg-cyan-axon hover:text-white dark:hover:text-[#07090E] rounded font-semibold transition-colors flex items-center gap-1.5"
              >
                <span>Apply to Join This Directorate</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
