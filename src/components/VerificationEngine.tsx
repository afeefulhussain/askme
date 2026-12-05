"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useSearchParams } from "next/navigation";
import {
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Search,
  Hash,
  Calendar,
  Building,
  Award,
  RefreshCw,
  ShieldAlert,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
} from "lucide-react";
import { buildLinkedInUrlFromCertificate } from "@/lib/linkedin";
import type { VerifiedCertificate } from "@/lib/types";

interface VerificationEngineProps {
  initialCode?: string;
}

export default function VerificationEngine({
  initialCode = "",
}: VerificationEngineProps) {
  const searchParams = useSearchParams();
  const urlCodeParam =
    searchParams.get("code") || searchParams.get("id") || initialCode || "";

  const [query, setQuery] = useState(urlCodeParam);
  const [debouncedQuery, setDebouncedQuery] = useState(urlCodeParam);
  const [results, setResults] = useState<
    VerifiedCertificate[] | "not_found" | null
  >(null);
  const [directoryRows, setDirectoryRows] = useState<VerifiedCertificate[]>([]);
  const [dirPage, setDirPage] = useState(1);
  const [dirTotalPages, setDirTotalPages] = useState(1);
  const [dirTotal, setDirTotal] = useState(0);
  const [dirLoading, setDirLoading] = useState(false);

  const [hasSearched, setHasSearched] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSearch = useCallback(
    async (codeToSearch?: string) => {
      const code = (codeToSearch ?? query).trim();
      if (!code) return;

      setLoading(true);
      setHasSearched(true);

      try {
        const res = await fetch(
          `/api/verify?code=${encodeURIComponent(code)}`,
          { cache: "no-store" }
        );
        if (res.ok) {
          const data = (await res.json()) as {
            found: boolean;
            record: VerifiedCertificate | null;
            matches?: VerifiedCertificate[];
          };
          const list =
            data.matches && data.matches.length > 0
              ? data.matches
              : data.record
              ? [data.record]
              : [];
          setResults(data.found && list.length > 0 ? list : "not_found");
        } else {
          setResults("not_found");
        }
      } catch {
        setResults("not_found");
      } finally {
        setLoading(false);
      }
    },
    [query]
  );

  // 300ms debounced search synced to paginated registry table
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(query);
      setDirPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    const controller = new AbortController();
    setDirLoading(true);

    fetch(
      `/api/verify?q=${encodeURIComponent(debouncedQuery.trim())}&page=${dirPage}&limit=6`,
      { cache: "no-store", signal: controller.signal }
    )
      .then((res) => res.json())
      .then(
        (data: {
          matches?: VerifiedCertificate[];
          total?: number;
          totalPages?: number;
        }) => {
          setDirectoryRows(data.matches || []);
          setDirTotal(data.total || 0);
          setDirTotalPages(data.totalPages || 1);
        }
      )
      .catch(() => {
        // Ignore aborts cleanly
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setDirLoading(false);
        }
      });

    return () => controller.abort();
  }, [debouncedQuery, dirPage]);

  useEffect(() => {
    const clean = urlCodeParam.trim();
    if (clean) {
      setQuery(clean);
      setDebouncedQuery(clean);
      void handleSearch(clean);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlCodeParam]);

  return (
    <div className="w-full space-y-8">
      {/* Search Input Box */}
      <search className="block bg-void-card border border-void-border p-6 rounded-lg">
        <label
          htmlFor="verify-code-input"
          className="block text-xs font-mono uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-2"
        >
          Search by Full Name, Certificate Serial ID, or Member ID
        </label>
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <input
              id="verify-code-input"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleSearch()}
              placeholder="e.g. Afeef Ul Hussain, AXN-26-313, or AXN-CERT-9042"
              className="w-full bg-void-400 border border-void-border rounded px-4 py-3 pr-20 font-mono text-sm text-ink placeholder-slate-500 focus:outline-none focus:border-cyan-axon transition-colors"
            />
            <span className="absolute right-3 top-3.5 text-xs font-mono text-ink-muted">
              SHA-160
            </span>
          </div>
          <button
            type="button"
            onClick={() => handleSearch()}
            disabled={loading}
            className="px-6 py-3 bg-cyan-axon hover:opacity-90 text-white dark:text-[#07090E] font-mono text-xs uppercase font-bold tracking-wider rounded transition-opacity flex items-center justify-center gap-2 disabled:opacity-60"
          >
            {loading ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : (
              <Search className="w-4 h-4" />
            )}
            <span>Verify Record</span>
          </button>
        </div>

        {/* Quick sample chips */}
        <div className="mt-4 flex flex-wrap items-center gap-2 text-xs font-mono">
          <span className="text-ink-muted text-[11px]">Registry Samples:</span>
          {[
            "AXN-26-313",
            "AXN-CERT-9042",
            "AXN-CERT-8819",
            "Afeef Ul Hussain",
          ].map((sample) => (
            <button
              key={sample}
              type="button"
              onClick={() => {
                setQuery(sample);
                void handleSearch(sample);
              }}
              className="px-2 py-0.5 bg-void-subtle border border-void-border hover:border-cyan-axon/60 text-slate-700 dark:text-slate-300 rounded text-[11px] transition-colors"
            >
              {sample}
            </button>
          ))}
        </div>
      </search>

      {/* Verification Result Output */}
      {hasSearched && (
        <div className="space-y-6 transition-all">
          {loading ? (
            <div className="p-8 text-center bg-void-card border border-void-border rounded-lg">
              <RefreshCw className="w-6 h-6 text-cyan-axon animate-spin mx-auto mb-2" />
              <div className="text-xs font-mono text-ink-muted">
                Querying AXON Institutional Cryptographic Registry...
              </div>
            </div>
          ) : Array.isArray(results) && results.length > 0 ? (
            <>
              {results.length > 1 && (
                <div className="text-xs font-mono text-circuit-green">
                  Found {results.length} verified records matching &quot;{query}&quot;
                </div>
              )}
              {results.map((result) => (
                <div
                  key={result.certCode}
                  className={`bg-void-card border rounded-lg p-6 sm:p-8 relative overflow-hidden ${
                    result.status === "Active"
                      ? "border-circuit-green/40"
                      : "border-red-500/50"
                  }`}
                >
                  <div
                    className={`absolute -right-8 -bottom-8 pointer-events-none ${
                      result.status === "Active"
                        ? "text-circuit-green/[0.04]"
                        : "text-red-500/[0.05]"
                    }`}
                  >
                    <ShieldCheck className="w-64 h-64" />
                  </div>

                  {/* Status Header */}
                  <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-6 border-b border-void-border">
                    <div className="flex items-center gap-3">
                      <div
                        className={`w-10 h-10 rounded-full border flex items-center justify-center ${
                          result.status === "Active"
                            ? "bg-circuit-green/10 border-circuit-green text-circuit-green"
                            : "bg-red-500/10 border-red-500 text-red-500"
                        }`}
                      >
                        {result.status === "Active" ? (
                          <CheckCircle2 className="w-6 h-6" />
                        ) : (
                          <ShieldAlert className="w-6 h-6" />
                        )}
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`font-mono text-xs uppercase px-2 py-0.5 rounded border font-bold ${
                              result.status === "Active"
                                ? "bg-circuit-green/15 text-circuit-green border-circuit-green/35"
                                : "bg-red-500/15 text-red-500 border-red-500/40"
                            }`}
                          >
                            {result.status === "Active"
                              ? "AUTHENTIC // STATUS: ACTIVE"
                              : "INVALIDATED // STATUS: REVOKED"}
                          </span>
                          <span className="text-xs font-mono text-ink-muted">
                            {result.type}
                          </span>
                        </div>
                        <h3 className="font-serif text-xl sm:text-2xl font-bold text-ink mt-1">
                          {result.recipientName}
                        </h3>
                      </div>
                    </div>

                    <div className="text-left sm:text-right font-mono text-xs">
                      <div className="text-ink-muted">CREDENTIAL SERIAL</div>
                      <div className="text-cyan-axon font-bold text-sm tracking-wider">
                        {result.certCode}
                      </div>
                    </div>
                  </div>

                  {/* Verification Details Grid */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 py-6 font-mono text-xs border-b border-void-border">
                    <div className="space-y-4">
                      <div>
                        <div className="text-ink-muted flex items-center gap-1.5 mb-1">
                          <Award className="w-3.5 h-3.5 text-cyan-axon" />
                          <span>OFFICIAL CITATION / ROLE</span>
                        </div>
                        <div className="text-ink font-sans text-sm font-medium">
                          {result.eventOrRole}
                        </div>
                      </div>

                      <div>
                        <div className="text-ink-muted flex items-center gap-1.5 mb-1">
                          <Building className="w-3.5 h-3.5 text-cyan-axon" />
                          <span>ISSUER AUTHORITY</span>
                        </div>
                        <div className="text-slate-700 dark:text-slate-300">
                          {result.issuerAuthority}
                        </div>
                      </div>
                    </div>

                    <div className="space-y-4">
                      <div>
                        <div className="text-ink-muted flex items-center gap-1.5 mb-1">
                          <Calendar className="w-3.5 h-3.5 text-cyan-axon" />
                          <span>DATE OF OFFICIAL ISSUANCE</span>
                        </div>
                        <div className="text-ink">{result.issueDate}</div>
                      </div>

                      <div>
                        <div className="text-ink-muted flex items-center gap-1.5 mb-1">
                          <Hash className="w-3.5 h-3.5 text-cyan-axon" />
                          <span>CRYPTOGRAPHIC AUDIT HASH</span>
                        </div>
                        <div className="text-ink-muted text-[11px] break-all select-all bg-void-subtle p-2 rounded border border-void-border">
                          {result.hash}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Institutional Footer Seal & 1-Click Add to LinkedIn */}
                  <div className="pt-4 flex flex-col sm:flex-row items-start sm:items-center justify-between text-[11px] font-mono text-ink-muted gap-3">
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          result.status === "Active"
                            ? "bg-circuit-green"
                            : "bg-red-500"
                        }`}
                      ></span>
                      <span>
                        {result.status === "Active"
                          ? "RECORD PERMANENTLY ANCHORED IN AXON REGISTRY"
                          : "CREDENTIAL REVOKED BY AXON EXECUTIVE COUNCIL"}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      {result.status === "Active" && (
                        <a
                          href={buildLinkedInUrlFromCertificate(result)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-[#0A66C2] hover:opacity-90 text-white font-sans text-xs font-semibold transition-opacity"
                        >
                          <span>Add to LinkedIn</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                      <span className="text-ink-muted">
                        ASKME.PK // IMAC NODE 01
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </>
          ) : (
            <div className="bg-void-card border border-red-500/30 rounded-lg p-6 sm:p-8 text-center">
              <AlertCircle className="w-10 h-10 text-red-500 mx-auto mb-3" />
              <h3 className="text-lg font-serif font-bold text-ink mb-2">
                Credential Record Not Found
              </h3>
              <p className="text-xs font-mono text-ink-muted max-w-md mx-auto mb-4">
                The query{" "}
                <span className="text-ink font-bold">&quot;{query}&quot;</span>{" "}
                does not match any active certificate serial or member identity
                in the AXON verification registry.
              </p>
              <div className="text-[11px] font-mono text-ink-muted">
                For administrative verification discrepancies, contact{" "}
                <a
                  href="mailto:axon@askme.pk"
                  className="text-cyan-axon underline"
                >
                  axon@askme.pk
                </a>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Server-Side Paginated Registry Directory Table (300ms Debounced) */}
      <div className="rounded-xl border border-void-border bg-void-card overflow-hidden">
        <div className="px-6 py-4 border-b border-void-border flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-serif text-lg font-bold text-ink">
              Live Credential Ledger
            </h2>
            <p className="text-[11px] font-mono text-ink-muted">
              {dirLoading
                ? "Filtering registry..."
                : `Showing ${directoryRows.length} of ${dirTotal} indexed credentials`}
            </p>
          </div>
          <span className="font-mono text-[10px] text-cyan-axon uppercase tracking-wider">
            Page {dirPage} / {dirTotalPages}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse font-mono text-xs">
            <thead>
              <tr className="border-b border-void-border text-ink-muted text-[10px] uppercase bg-void-subtle">
                <th className="py-3 px-4">Serial ID</th>
                <th className="py-3 px-4">Recipient</th>
                <th className="py-3 px-4">Citation / Role</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-void-border">
              {directoryRows.map((row) => (
                <tr key={row.certCode} className="hover:bg-void-subtle/50">
                  <td className="py-3 px-4 text-cyan-axon font-bold whitespace-nowrap">
                    {row.certCode}
                  </td>
                  <td className="py-3 px-4 text-ink font-sans font-medium">
                    {row.recipientName}
                  </td>
                  <td className="py-3 px-4 text-slate-700 dark:text-slate-300 font-sans max-w-xs truncate">
                    {row.eventOrRole}
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={`px-2 py-0.5 rounded border text-[10px] ${
                        row.status === "Active"
                          ? "bg-circuit-green/15 border-circuit-green/40 text-circuit-green"
                          : "bg-red-500/15 border-red-500/40 text-red-500"
                      }`}
                    >
                      {row.status}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => {
                        setQuery(row.certCode);
                        void handleSearch(row.certCode);
                      }}
                      className="text-cyan-axon hover:underline text-[11px]"
                    >
                      Verify
                    </button>
                  </td>
                </tr>
              ))}
              {directoryRows.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-ink-muted">
                    No indexed certificates match the current query.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="px-6 py-3 border-t border-void-border bg-void-subtle/50 flex items-center justify-between font-mono text-xs">
          <button
            type="button"
            disabled={dirPage <= 1}
            onClick={() => setDirPage((p) => Math.max(1, p - 1))}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-void-border text-ink hover:border-cyan-axon disabled:opacity-40"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>Prev</span>
          </button>
          <span className="text-[11px] text-ink-muted">
            Page {dirPage} of {dirTotalPages}
          </span>
          <button
            type="button"
            disabled={dirPage >= dirTotalPages}
            onClick={() => setDirPage((p) => Math.min(dirTotalPages, p + 1))}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-void-border text-ink hover:border-cyan-axon disabled:opacity-40"
          >
            <span>Next</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
