import React from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowLeft,
  Star,
  GitFork,
  ExternalLink,
  CheckCircle2,
} from "lucide-react";
import { GitHubIcon } from "@/components/BrandIcons";
import { PROJECTS } from "@/data/axonData";
import { getProjectBySlug } from "@/lib/db";
import { isSupabaseConfigured } from "@/lib/supabase";

export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{
    slug: string;
  }>;
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const dbProject = await getProjectBySlug(slug).catch(() => null);
  const project =
    dbProject ||
    (!isSupabaseConfigured()
      ? PROJECTS.find(
          (p) => p.slug === slug && p.status === "Verified & Active"
        ) || null
      : null);
  if (!project) return { title: "Project Not Found" };
  return {
    title: project.title,
    description: project.summary,
    alternates: { canonical: `https://askme.pk/projects/${project.slug}` },
  };
}

export default async function ProjectDetailPage({ params }: PageProps) {
  const { slug } = await params;
  const dbProject = await getProjectBySlug(slug).catch(() => null);
  const project =
    dbProject ||
    (!isSupabaseConfigured()
      ? PROJECTS.find(
          (p) => p.slug === slug && p.status === "Verified & Active"
        ) || null
      : null);

  if (!project) {
    notFound();
  }

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
      <Link
        href="/projects"
        className="inline-flex items-center gap-2 text-xs font-mono text-ink-muted hover:text-cyan-axon mb-8"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>Return to Projects Directory</span>
      </Link>

      <div className="border-b border-void-border pb-8 mb-10">
        <div className="flex flex-wrap items-center justify-between gap-4 font-mono text-xs mb-4">
          <div className="flex items-center gap-2">
            <span className="flex items-center gap-1.5 text-circuit-green">
              <CheckCircle2 className="w-4 h-4" />
              <span>{project.status}</span>
            </span>
            <span className="text-ink-muted">/</span>
            <span className="text-slate-700 dark:text-slate-300">
              {project.author.wing}
            </span>
          </div>

          <div className="flex items-center gap-4 text-slate-700 dark:text-slate-300">
            <span className="flex items-center gap-1">
              <Star className="w-4 h-4 text-amber-500" />
              <span>{project.stars} stars</span>
            </span>
            <span className="flex items-center gap-1 text-ink-muted">
              <GitFork className="w-4 h-4" />
              <span>{project.forks} forks</span>
            </span>
          </div>
        </div>

        <h1 className="font-serif text-3xl sm:text-5xl font-normal text-ink leading-tight">
          {project.title}
        </h1>

        <p className="mt-4 text-base text-slate-700 dark:text-slate-300 font-sans leading-relaxed max-w-3xl">
          {project.summary}
        </p>

        <div className="mt-6 flex flex-wrap gap-4 font-mono text-xs">
          <a
            href={project.githubRepo}
            target="_blank"
            rel="noopener noreferrer"
            className="px-5 py-2.5 bg-void-card border border-void-border hover:border-cyan-axon text-ink rounded flex items-center gap-2 transition-colors"
          >
            <GitHubIcon className="w-4 h-4 text-cyan-axon" />
            <span>View Upstream GitHub Repository</span>
            <ExternalLink className="w-3.5 h-3.5 text-ink-muted" />
          </a>

          {project.liveDemoUrl && (
            <a
              href={project.liveDemoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-5 py-2.5 bg-cyan-axon text-white dark:text-[#07090E] font-bold uppercase rounded hover:opacity-90 transition-opacity flex items-center gap-2"
            >
              <span>Live Demonstration</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-10">
        <div className="lg:col-span-2 space-y-8">
          <div>
            <h2 className="font-serif text-2xl font-bold text-ink mb-3">
              System Architecture &amp; Design Brief
            </h2>
            <div className="p-6 bg-void-card border border-void-border rounded-lg text-sm text-slate-700 dark:text-slate-300 font-sans leading-relaxed">
              {project.architecture}
            </div>
          </div>

          <div>
            <h2 className="font-serif text-2xl font-bold text-ink mb-3">
              Core Technologies &amp; Languages
            </h2>
            <div className="flex flex-wrap gap-2 font-mono text-xs">
              {project.techStack.map((tech) => (
                <span
                  key={tech}
                  className="px-3 py-1.5 bg-void-card border border-void-border text-ink rounded"
                >
                  {tech}
                </span>
              ))}
            </div>
          </div>
        </div>

        <div>
          <div className="p-6 bg-void-card border border-void-border rounded-xl font-mono text-xs">
            <div className="text-[10px] text-ink-muted uppercase mb-3">
              VERIFIED AXON MEMBER AUTHOR
            </div>
            <div className="flex items-center gap-3 mb-4">
              <Image
                src={project.author.avatar}
                alt={project.author.name}
                width={48}
                height={48}
                className="w-12 h-12 rounded-full object-cover border border-void-border"
              />
              <div>
                <div className="font-serif text-lg font-bold text-ink">
                  {project.author.name}
                </div>
                <div className="text-cyan-axon text-[11px] font-mono">
                  {project.author.memberId}
                </div>
              </div>
            </div>

            <p className="text-[11px] text-ink-muted font-sans mb-4">
              Member engineer at AXON {project.author.wing}. Author of verified
              open-source components.
            </p>

            <Link
              href={`/portfolio/${project.author.username}`}
              className="w-full py-2.5 bg-void-subtle border border-void-border hover:border-cyan-axon text-center block text-ink rounded transition-colors text-xs"
            >
              View Full Student Portfolio
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
