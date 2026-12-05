import React from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, ArrowUpRight, Calendar, Star } from "lucide-react";
import { GitHubIcon } from "@/components/BrandIcons";
import { EVENTS, PROJECTS, WINGS } from "@/data/axonData";
import { getAllWings, queryEvents, queryProjects } from "@/lib/db";
import { isSupabaseConfigured } from "@/lib/supabase";

export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const wings = await getAllWings(false).catch(() => WINGS);
  const wing = wings.find((w) => w.slug === slug);
  if (!wing) return { title: "Directorate Not Found" };
  return {
    title: wing.name,
    description: `${wing.tagline} ${wing.mandate}`,
    alternates: { canonical: `https://askme.pk/wings/${wing.slug}` },
  };
}

export default async function WingDetailPage({ params }: PageProps) {
  const { slug } = await params;
  const wings = await getAllWings(false).catch(() => WINGS);
  const wing = wings.find((w) => w.slug === slug);
  if (!wing) notFound();

  const [projRes, evRes] = await Promise.all([
    queryProjects({
      wing: wing.id,
      includeUnapproved: false,
      limit: 20,
    }).catch(() => ({ items: [] })),
    queryEvents({
      wing: wing.id,
      includeUnapproved: false,
      limit: 20,
    }).catch(() => ({ items: [] })),
  ]);

  const useFallback = !isSupabaseConfigured();

  const wingProjects =
    projRes.items.length > 0 || !useFallback
      ? projRes.items
      : PROJECTS.filter(
          (p) => p.wingId === wing.id && p.status === "Verified & Active"
        );
  const wingEvents =
    evRes.items.length > 0 || !useFallback
      ? evRes.items
      : EVENTS.filter(
          (e) =>
            e.wingId === wing.id &&
            e.status !== "Pending Approval" &&
            e.status !== "Rejected"
        );

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
      <Link
        href="/wings"
        className="inline-flex items-center gap-2 text-xs font-mono text-ink-muted hover:text-cyan-axon mb-8"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>Return to Directorates Index</span>
      </Link>

      <div className="border-b border-void-border pb-8 mb-10">
        <div className="flex flex-wrap items-center gap-3 font-mono text-xs mb-4">
          <span className="px-2.5 py-0.5 rounded bg-void-card border border-void-border text-cyan-axon font-bold">
            {wing.code}
          </span>
          <span className="text-circuit-green uppercase font-semibold">
            STATUS: {wing.status}
          </span>
          <span className="text-ink-muted">/</span>
          <span className="text-ink-muted">
            {wing.initiativesCount} Active Initiatives
          </span>
        </div>

        <h1 className="font-serif text-3xl sm:text-5xl font-normal text-ink leading-tight">
          {wing.name}
        </h1>
        <p className="mt-3 font-mono text-sm text-cyan-axon">{wing.tagline}</p>
        <p className="mt-4 text-base text-slate-700 dark:text-slate-300 font-sans leading-relaxed max-w-3xl">
          {wing.mandate}
        </p>

        <div className="mt-8 flex flex-wrap items-center gap-4 font-mono text-xs">
          <Link
            href={`/join?wing=${wing.id}`}
            className="px-6 py-3 bg-cyan-axon text-white dark:text-[#07090E] font-bold uppercase rounded hover:opacity-90 transition-opacity flex items-center gap-2"
          >
            <span>Apply to Join {wing.code}</span>
            <ArrowUpRight className="w-4 h-4" />
          </Link>
          {wing.leadUsername ? (
            <Link
              href={`/portfolio/${wing.leadUsername}`}
              className="px-5 py-3 bg-void-card border border-void-border text-ink hover:border-cyan-axon rounded transition-colors"
            >
              Director: {wing.lead} →
            </Link>
          ) : (
            <span className="px-5 py-3 bg-void-card border border-void-border text-ink-muted rounded">
              Director: Unassigned (Open Seat)
            </span>
          )}
          {wing.coLeadUsername ? (
            <Link
              href={`/portfolio/${wing.coLeadUsername}`}
              className="px-5 py-3 bg-void-card border border-void-border text-ink hover:border-cyan-axon rounded transition-colors"
            >
              Co-Director: {wing.coLead} →
            </Link>
          ) : (
            <span className="px-5 py-3 bg-void-card border border-void-border text-ink-muted rounded">
              Co-Director: Unassigned (Open Seat)
            </span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mb-12 font-mono text-xs">
        <div className="p-6 rounded-xl bg-void-card border border-void-border">
          <h2 className="text-ink uppercase text-[11px] font-bold mb-3">
            Technical Focus &amp; Research Pillars
          </h2>
          <div className="flex flex-wrap gap-2">
            {(wing.focus.length > 0 ? wing.focus : ["General Directorate Operations"]).map((f) => (
              <span
                key={f}
                className="px-3 py-1 bg-void-subtle border border-void-border text-ink rounded"
              >
                {f}
              </span>
            ))}
          </div>
        </div>

        <div className="p-6 rounded-xl bg-void-card border border-void-border">
          <h2 className="text-ink uppercase text-[11px] font-bold mb-3">
            Approved Engineering Toolchains
          </h2>
          <div className="flex flex-wrap gap-2">
            {(wing.tools.length > 0 ? wing.tools : ["AXON Core Workspace"]).map((t) => (
              <span
                key={t}
                className="px-3 py-1 bg-void-subtle border border-void-border text-cyan-axon rounded"
              >
                {t}
              </span>
            ))}
          </div>
        </div>
      </div>

      {wingProjects.length > 0 && (
        <section className="mb-12">
          <h2 className="font-serif text-2xl font-bold text-ink mb-4">
            Verified Directorate Repositories
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {wingProjects.map((p) => (
              <div
                key={p.id}
                className="p-6 rounded-xl bg-void-card border border-void-border flex flex-col justify-between"
              >
                <div>
                  <div className="flex justify-between font-mono text-xs text-ink-muted mb-2">
                    <span>{p.author.name}</span>
                    <span className="flex items-center gap-1 text-amber-500">
                      <Star className="w-3.5 h-3.5" />
                      {p.stars}
                    </span>
                  </div>
                  <h3 className="font-serif text-lg font-bold text-ink mb-2">
                    <Link
                      href={`/projects/${p.slug}`}
                      className="hover:text-cyan-axon"
                    >
                      {p.title}
                    </Link>
                  </h3>
                  <p className="text-xs text-ink-muted font-sans mb-4">
                    {p.summary}
                  </p>
                </div>
                <a
                  href={p.githubRepo}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-mono text-xs text-cyan-axon hover:underline inline-flex items-center gap-1.5"
                >
                  <GitHubIcon className="w-3.5 h-3.5" />
                  <span>Inspect on GitHub</span>
                </a>
              </div>
            ))}
          </div>
        </section>
      )}

      {wingEvents.length > 0 && (
        <section>
          <h2 className="font-serif text-2xl font-bold text-ink mb-4">
            Directorate Workshops &amp; Symposia
          </h2>
          <div className="space-y-4">
            {wingEvents.map((e) => (
              <Link
                key={e.id}
                href={`/events/${e.slug}`}
                className="block p-5 rounded-xl bg-void-card border border-void-border hover:border-cyan-axon/50 transition-colors"
              >
                <div className="flex items-center justify-between font-mono text-xs text-ink-muted mb-1">
                  <span className="text-circuit-green">{e.status}</span>
                  <span className="flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-cyan-axon" />
                    {e.date}
                  </span>
                </div>
                <div className="font-serif text-lg font-bold text-ink">
                  {e.title}
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
