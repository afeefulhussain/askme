import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import { queryCertificates, verifyCredentialQuery } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const params = req.nextUrl.searchParams;
    const code = params.get("code") || "";

    if (!code.trim() && (params.has("q") || params.has("page") || params.has("limit"))) {
      const q = params.get("q") || "";
      const type = params.get("type") || "all";
      const status = params.get("status") || "all";
      const page = Number(params.get("page") || "1") || 1;
      const limit = Number(params.get("limit") || "12") || 12;

      const paged = await queryCertificates({ q, type, status, page, limit });
      return NextResponse.json({
        found: paged.items.length > 0,
        matches: paged.items,
        total: paged.total,
        page: paged.page,
        limit: paged.limit,
        totalPages: paged.totalPages,
      });
    }

    if (!code.trim()) {
      return NextResponse.json(
        { error: "Verification serial code, Member ID, or name is required." },
        { status: 400 }
      );
    }

    const { matches, record } = await verifyCredentialQuery(code);
    if (!record) {
      return NextResponse.json(
        { found: false, record: null, matches: [] },
        { status: 404 }
      );
    }

    return NextResponse.json({
      found: true,
      record,
      matches: matches.length > 0 ? matches : [record],
    });
  } catch (err) {
    return handleApiError(err, "Failed to verify credential.");
  }
}
