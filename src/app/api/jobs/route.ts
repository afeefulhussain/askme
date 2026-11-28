import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import { canAccessAdmin, getServerSession } from "@/lib/auth";
import { listBackgroundJobs } from "@/lib/jobs";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession();
    if (!session || !canAccessAdmin(session.rbacRole)) {
      return NextResponse.json(
        { error: "Unauthorized: Leadership access required." },
        { status: 403 }
      );
    }

    const limit = Number(req.nextUrl.searchParams.get("limit") || "20") || 20;
    const jobs = await listBackgroundJobs(Math.min(50, limit));
    return NextResponse.json({ jobs });
  } catch (err) {
    return handleApiError(err, "Failed to query background jobs.");
  }
}
