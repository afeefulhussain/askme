"use client";

import React, { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  Star,
  GitFork,
  ExternalLink,
  CheckCircle2,
  Search,
  Filter,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { GitHubIcon } from "@/components/BrandIcons";
import type { Project, Wing } from "@/lib/types";

interface ProjectsDirectoryClientProps {
  projects: Project[];
  wings: Wing[];
}

export default function ProjectsDirectoryClient({
  projects: initialProjects,
  wings,
}: ProjectsDirectoryClientProps) {
  const [selectedWing, setSelectedWing] = useState<string>("all");
  const [selectedStack, setSelectedStack] = useState<string>("All");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [page, setPage] = useState(1);

  const [rows, setRows] = useState<Project[]>(initialProjects.slice(0, 8));
  const [total, setTotal] = useState(initialProjects.length);
  const [totalPages, setTotalPages] = useState(
    Math.max(1, Math.ceil(initialProjects.length / 8))
  );
  const [loading, setLoading] = useState(false);
  const didMountRef = useRef(false);

  const allStacks = Array.from(
    new Set(initialProjects.flatMap((p) => p.techStack))
  ).slice(0, 12);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput);
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    const params = new URLSearchParams({
      q: debouncedQuery.trim(),
      wing: selectedWing,
      page: String(page),
      limit: "8",
    });

    fetch(`/api/projects?${params.toString()}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then((res) => res.json())
      .then(
        (data: { projects?: Project[]; total?: number; totalPages?: number }) => {
          if (Array.isArray(data.projects)) {
            setRows(data.projects);
            setTotal(data.total ?? data.projects.length);
            setTotalPages(data.totalPages ?? 1);
          }
        }
      )
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [debouncedQuery, selectedWing, page]);

  const filteredProjects = rows.filter(
    (proj) => selectedStack === "All" || proj.techStack.includes(selectedStack)
  );

  return (
    <>
      {/* Filter and Search Bar */}
      <search className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4 mb-6 font-mono text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <Filter className="w-3.5 h-3.5 text-ink-muted" />
            <select
              aria-label="Filter projects by directorate"
              value={selectedWing}
              onChange={(e) => {
                setSelectedWing(e.target.value);
                setPage(1);
              }}
              className="bg-void-400 border border-void-border rounded px-3 py-2 text-ink font-mono focus:outline-none focus:border-cyan-axon text-xs"
            >
              <option value="all">All Directorates</option>
              {wings.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </div>

          <select
            aria-label="Filter projects by technology stack"
            value={selectedStack}
            onChange={(e) => setSelectedStack(e.target.value)}
            className="bg-void-400 border border-void-border rounded px-3 py-2 text-ink font-mono focus:outline-none focus:border-cyan-axon text-xs"
          >
            <option value="All">All Tech Stacks</option>
            {allStacks.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <div className="relative min-w-[260px]">
          <input
            aria-label="Search repositories"
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Filter by tech stack, author, or keyword..."
            className="w-full bg-void-400 border border-void-border rounded px-3 py-2 pl-8 text-xs text-ink placeholder-slate-500 focus:outline-none focus:border-cyan-axon"
          />
          <Search className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-2.5" />
        </div>
      </search>

      <div className="mb-4 flex items-center justify-between font-mono text-[11px] text-ink-muted">
        <span>
          {loading
            ? "Searching verified repositories..."
            : `Showing ${filteredProjects.length} of ${total} verified builds`}
        </span>
        <span>
          Page {page} / {totalPages}
        </span>
      </div>

      {/* Projects Grid */}
      {filteredProjects.length === 0 ? (
        <div className="p-12 text-center bg-void-card border border-void-border rounded-xl font-mono text-xs text-ink-muted">
          No verified repositories match your search filters.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          {filteredProjects.map((project) => (
            <article
              key={project.id}
              className="bg-void-card border border-void-border hover:border-cyan-axon/50 rounded-xl overflow-hidden flex flex-col justify-between transition-colors"
            >
              <div>
                {project.coverImage && (
                  <Link
                    href={`/projects/${project.slug}`}
                    className="block relative aspect-[16/10] w-full bg-void-subtle border-b border-void-border overflow-hidden"
                  >
                    <Image
                      src={project.coverImage}
                      alt={`${project.title} architecture cover`}
                      width={640}
                      height={400}
                      loading="lazy"
                      className="w-full h-full object-cover hover:scale-[1.02] transition-transform duration-300"
                    />
                  </Link>
                )}

                <div className="p-6 sm:p-8 pb-4">
                  <div className="flex items-center justify-between font-mono text-xs mb-4">
                    <span className="flex items-center gap-1.5 text-circuit-green">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span className="font-semibold">{project.status}</span>
                    </span>
                    <div className="flex items-center gap-4 text-slate-700 dark:text-slate-300">
                      <span className="flex items-center gap-1">
                        <Star className="w-3.5 h-3.5 text-amber-500" />
                        {project.stars}
                      </span>
                      <span className="flex items-center gap-1 text-ink-muted">
                        <GitFork className="w-3.5 h-3.5" />
                        {project.forks}
                      </span>
                    </div>
                  </div>

                  <h2 className="font-serif text-2xl font-bold text-ink mb-3 hover:text-cyan-axon transition-colors">
                    <Link href={`/projects/${project.slug}`}>
                      {project.title}
                    </Link>
                  </h2>

                  <p className="text-xs text-slate-700 dark:text-slate-300 font-sans leading-relaxed mb-4">
                    {project.summary}
                  </p>

                  <div className="p-3 bg-void-subtle rounded border border-void-border text-[11px] font-mono text-ink-muted mb-5">
                    <div className="text-[10px] text-cyan-axon uppercase mb-1">
                      SYSTEM ARCHITECTURE:
                    </div>
                    {project.architecture}
                  </div>

                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {project.techStack.map((tech) => (
                      <span
                        key={tech}
                        className="px-2.5 py-1 bg-void-subtle border border-void-border text-[11px] font-mono text-slate-700 dark:text-slate-300 rounded"
                      >
                        {tech}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <div className="px-6 sm:px-8 py-4 border-t border-void-border flex items-center justify-between font-mono text-xs">
                <Link
                  href={`/portfolio/${project.author.username}`}
                  className="flex items-center gap-2.5 text-ink hover:text-cyan-axon transition-colors"
                >
                  <Image
                    src={project.author.avatar}
                    alt={project.author.name}
                    width={28}
                    height={28}
                    loading="lazy"
                    className="w-7 h-7 rounded-full object-cover border border-void-border"
                  />
                  <div>
                    <div className="font-medium text-ink">
                      {project.author.name}
                    </div>
                    <div className="text-[10px] text-ink-muted">
                      {project.author.memberId}
                    </div>
                  </div>
                </Link>

                <div className="flex items-center gap-3">
                  {project.liveDemoUrl && (
                    <a
                      href={project.liveDemoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-ink-muted hover:text-cyan-axon flex items-center gap-1"
                    >
                      <span>Demo</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                  <a
                    href={project.githubRepo}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-ink-muted hover:text-ink flex items-center gap-1"
                  >
                    <GitHubIcon className="w-3.5 h-3.5" />
                    <span>Repo</span>
                  </a>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {totalPages > 1 && (
        <div className="mt-8 flex items-center justify-between border-t border-void-border pt-6 font-mono text-xs">
          <button
            type="button"
            disabled={page <= 1 || loading}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded border border-void-border bg-void-card text-ink hover:border-cyan-axon disabled:opacity-40"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Previous</span>
          </button>
          <span className="text-ink-muted">
            Page {page} of {totalPages}
          </span>
          <button
            type="button"
            disabled={page >= totalPages || loading}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded border border-void-border bg-void-card text-ink hover:border-cyan-axon disabled:opacity-40"
          >
            <span>Next</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </>
  );
}
