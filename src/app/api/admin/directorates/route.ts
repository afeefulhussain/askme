import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import { isSuperAdmin } from "@/lib/auth";
import { getAllWings, upsertDirectorateRecord } from "@/lib/db";
import { getAuthenticatedContext } from "@/lib/sessionContext";
import { directorateUpsertSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const ctx = await getAuthenticatedContext();
    const includeArchived = Boolean(ctx && isSuperAdmin(ctx.member.rbacRole));
    const directorates = await getAllWings(includeArchived);
    return NextResponse.json({ directorates });
  } catch (err) {
    return handleApiError(err, "Failed to fetch directorates.");
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await getAuthenticatedContext();
    if (!ctx || !isSuperAdmin(ctx.member.rbacRole)) {
      return NextResponse.json(
        {
          error:
            "Forbidden: Only SUPER_ADMIN may add or modify directorates/wings.",
        },
        { status: 403 }
      );
    }

    const raw = await req.json();
    const parsed = directorateUpsertSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Valid directorate details are required.",
        },
        { status: 400 }
      );
    }

    const directorate = await upsertDirectorateRecord(
      parsed.data,
      ctx.member.name,
      ctx.member.rbacRole
    );

    return NextResponse.json(
      { directorate },
      { status: parsed.data.id ? 200 : 201 }
    );
  } catch (err) {
    return handleApiError(err, "Failed to save directorate.");
  }
}

export const PATCH = POST;
