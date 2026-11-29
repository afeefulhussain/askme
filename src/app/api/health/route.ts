import { NextResponse } from "next/server";
import { getHealthMetrics } from "@/lib/db";
import { isSupabaseConfigured } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export async function GET() {
  const metrics = await getHealthMetrics();
  const status = !isSupabaseConfigured()
    ? "database_unconfigured"
    : metrics.membersCount === 0 || metrics.keyWarning || metrics.seedError
    ? "database_needs_setup"
    : "operational";

  return NextResponse.json({
    status,
    domain: "https://askme.pk",
    node: "IMAC-UET-LAHORE-CF-WORKER",
    directorates: metrics.wingsCount,
    events: metrics.eventsCount,
    members: metrics.membersCount,
    certificates: metrics.certificatesCount,
    projects: metrics.projectsCount,
    supabaseConfigured: isSupabaseConfigured(),
    supabaseKeyKind: metrics.keyKind,
    seedDiagnostic: metrics.keyWarning || metrics.seedError || null,
    resendConfigured: Boolean(process.env.RESEND_API_KEY),
    timestamp: new Date().toISOString(),
  });
}
