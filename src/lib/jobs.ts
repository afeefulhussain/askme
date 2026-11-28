import {
  appendAuditLog,
  bulkIssueCertificates,
  listBackgroundJobsFromDb,
} from "@/lib/db";
import { runInBackground } from "@/lib/cloudflare";
import { getSupabaseAdmin } from "@/lib/supabase";
import type { BackgroundJob, PortalRole, VerifiedCertificate } from "@/lib/types";

async function createJobRecord(
  type: BackgroundJob["type"],
  summary: string,
  totalCount?: number
): Promise<BackgroundJob> {
  const job: BackgroundJob = {
    id: `job-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    type,
    status: "queued",
    summary,
    processedCount: 0,
    totalCount,
    createdAt: new Date().toISOString(),
  };

  const sb = getSupabaseAdmin();
  if (sb) {
    await sb.from("background_jobs").insert({
      id: job.id,
      job_type: job.type,
      status: job.status,
      summary: job.summary,
      processed_count: 0,
      total_count: totalCount || 0,
      created_at: job.createdAt,
    });
  }
  return job;
}

async function updateJobStatus(
  id: string,
  patch: Partial<BackgroundJob>
): Promise<void> {
  const sb = getSupabaseAdmin();
  if (!sb) return;
  await sb
    .from("background_jobs")
    .update({
      ...(patch.status ? { status: patch.status } : {}),
      ...(patch.processedCount !== undefined
        ? { processed_count: patch.processedCount }
        : {}),
      ...(patch.error !== undefined ? { last_error: patch.error } : {}),
      ...(patch.completedAt !== undefined
        ? { completed_at: patch.completedAt }
        : {}),
    })
    .eq("id", id);
}

export async function listBackgroundJobs(
  limit = 20
): Promise<BackgroundJob[]> {
  return listBackgroundJobsFromDb(limit);
}

/**
 * Offloads a transactional email dispatch via Cloudflare Workers `waitUntil`
 * and persists telemetry in PostgreSQL `background_jobs`.
 */
export async function enqueueEmailDispatchJob<T>(
  summary: string,
  task: () => Promise<T>
): Promise<BackgroundJob> {
  const job = await createJobRecord("EMAIL_DISPATCH", summary, 1);

  runInBackground(
    (async () => {
      await updateJobStatus(job.id, { status: "processing" });
      try {
        await task();
        await updateJobStatus(job.id, {
          status: "completed",
          processedCount: 1,
          completedAt: new Date().toISOString(),
        });
      } catch (err) {
        await updateJobStatus(job.id, {
          status: "failed",
          error: err instanceof Error ? err.message : "Email dispatch failed",
          completedAt: new Date().toISOString(),
        });
      }
    })()
  );

  return job;
}

export interface CsvCertificateRowInput {
  recipientName: string;
  eventOrRole: string;
  issueDate?: string;
  certCode?: string;
  memberId?: string;
  type?: VerifiedCertificate["type"];
}

/**
 * Batches bulk CSV certificate imports into PostgreSQL cleanly with `waitUntil`.
 */
export async function enqueueBulkCertificateImportJob(
  rows: CsvCertificateRowInput[],
  actorName: string,
  actorRole: PortalRole
): Promise<{ job: BackgroundJob; previewCount: number }> {
  const job = await createJobRecord(
    "BULK_CSV_IMPORT",
    `Bulk certificate CSV import (${rows.length} rows) queued by ${actorName}`,
    rows.length
  );

  const CHUNK_SIZE = 25;

  runInBackground(
    (async () => {
      await updateJobStatus(job.id, { status: "processing", processedCount: 0 });
      let processed = 0;

      try {
        for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
          const chunk = rows.slice(i, i + CHUNK_SIZE);
          await bulkIssueCertificates(chunk, actorName, actorRole);
          processed += chunk.length;
          await updateJobStatus(job.id, { processedCount: processed });
        }

        await appendAuditLog(
          actorName,
          actorRole,
          "BULK_CERTIFICATE_CSV_COMPLETED",
          `Processed ${processed} certificate records (Job ${job.id})`
        );

        await updateJobStatus(job.id, {
          status: "completed",
          processedCount: processed,
          completedAt: new Date().toISOString(),
        });
      } catch (err) {
        await updateJobStatus(job.id, {
          status: "failed",
          processedCount: processed,
          error: err instanceof Error ? err.message : "CSV job error",
          completedAt: new Date().toISOString(),
        });
      }
    })()
  );

  return { job, previewCount: rows.length };
}
