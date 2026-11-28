import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import { canViewFinanceAndAudit, getServerSession } from "@/lib/auth";
import { getFinanceAndAuditData, moderateFinanceRecord } from "@/lib/db";
import { financeModerationSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const session = await getServerSession();
    if (!session || !canViewFinanceAndAudit(session.rbacRole)) {
      return NextResponse.json(
        { error: "Unauthorized: Finance Auditor or Executive access required." },
        { status: 403 }
      );
    }
    const { financeRecords } = await getFinanceAndAuditData();
    return NextResponse.json({ financeRecords });
  } catch (err) {
    return handleApiError(err, "Failed to fetch finance ledger.");
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const session = await getServerSession();
    if (!session || !canViewFinanceAndAudit(session.rbacRole)) {
      return NextResponse.json(
        {
          error:
            "Unauthorized: Only Finance Auditor or Super Admin may update ledger status.",
        },
        { status: 403 }
      );
    }

    const raw = await req.json();
    const parsed = financeModerationSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message || "Invalid finance record payload.",
        },
        { status: 400 }
      );
    }

    const updated = await moderateFinanceRecord(
      parsed.data.id,
      parsed.data.status,
      session.name,
      session.rbacRole
    );
    if (!updated) {
      return NextResponse.json(
        { error: "Finance record not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({ record: updated });
  } catch (err) {
    return handleApiError(err, "Failed to update finance record.");
  }
}
