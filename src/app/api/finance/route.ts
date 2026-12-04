import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import {
  canModifyFinanceLedger,
  canViewFinanceAndAudit,
} from "@/lib/auth";
import {
  createFinanceRecord,
  getFinanceAndAuditData,
  moderateFinanceRecord,
} from "@/lib/db";
import { getAuthenticatedContext } from "@/lib/sessionContext";
import { financeCreateSchema, financeModerationSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const ctx = await getAuthenticatedContext();
    if (
      !ctx ||
      !canViewFinanceAndAudit(ctx.member.rbacRole, ctx.permissions)
    ) {
      return NextResponse.json(
        { error: "Unauthorized: Finance viewing permission required." },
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
    const ctx = await getAuthenticatedContext();
    if (
      !ctx ||
      !canViewFinanceAndAudit(ctx.member.rbacRole, ctx.permissions)
    ) {
      return NextResponse.json(
        {
          error:
            "Unauthorized: Finance audit permission is disabled for this account.",
        },
        { status: 403 }
      );
    }
    const session = ctx.session;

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

export async function POST(req: NextRequest) {
  try {
    const ctx = await getAuthenticatedContext();
    if (!ctx || !canModifyFinanceLedger(ctx.member.rbacRole)) {
      return NextResponse.json(
        {
          error:
            "Forbidden: Core Finance Auditor and Advisor accounts cannot add new finance entries. Only SUPER_ADMIN is permitted.",
        },
        { status: 403 }
      );
    }
    const session = ctx.session;

    const raw = await req.json();
    const parsed = financeCreateSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message || "Invalid finance entry payload.",
        },
        { status: 400 }
      );
    }

    const record = await createFinanceRecord(
      parsed.data,
      session.name,
      session.rbacRole
    );
    return NextResponse.json({ record }, { status: 201 });
  } catch (err) {
    return handleApiError(err, "Failed to create finance record.");
  }
}

export async function DELETE() {
  return NextResponse.json(
    {
      error:
        "Forbidden: Finance ledger records are immutable and cannot be deleted.",
    },
    { status: 403 }
  );
}
