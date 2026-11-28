import { NextResponse } from "next/server";
import { getHealthMetrics } from "@/lib/db";
import { isSupabaseConfigured } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export async function GET() {
  const metrics = await getHealthMetrics();
  return NextResponse.json({
    status: isSupabaseConfigured() ? "operational" : "database_unconfigured",
    domain: "https://askme.pk",
    node: "IMAC-UET-LAHORE-CF-WORKER",
    directorates: metrics.wingsCount,
    events: metrics.eventsCount,
    members: metrics.membersCount,
    certificates: metrics.certificatesCount,
    projects: metrics.projectsCount,
    supabaseConfigured: isSupabaseConfigured(),
    resendConfigured: Boolean(process.env.RESEND_API_KEY),
    timestamp: new Date().toISOString(),
  });
}
