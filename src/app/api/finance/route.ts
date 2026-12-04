import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import {
  canModifyFinanceLedger,
  canViewFinanceAndAudit,
} from "@/lib/auth";
import {
  createFinanceRecord,
  deleteFinanceRecord,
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
    if (!ctx || !canModifyFinanceLedger(ctx.member.rbacRole)) {
      return NextResponse.json(
        {
          error:
            "Forbidden: Only SUPER_ADMIN may edit or moderate finance ledger records.",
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
      {
        status: parsed.data.status,
        title: parsed.data.title,
        wingId: parsed.data.wingId,
        category: parsed.data.category,
        amountPkr: parsed.data.amountPkr,
        date: parsed.data.date,
      },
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

export async function DELETE(req: NextRequest) {
  try {
    const ctx = await getAuthenticatedContext();
    if (!ctx || !canModifyFinanceLedger(ctx.member.rbacRole)) {
      return NextResponse.json(
        {
          error:
            "Forbidden: Non-super-admin accounts cannot delete finance ledger entries.",
        },
        { status: 403 }
      );
    }

    const queryId = req.nextUrl.searchParams.get("id")?.trim();
    const body = !queryId
      ? ((await req.json().catch(() => null)) as { id?: string } | null)
      : null;
    const id = queryId || body?.id?.trim();

    if (!id) {
      return NextResponse.json(
        { error: "Finance record id is required." },
        { status: 400 }
      );
    }

    const deleted = await deleteFinanceRecord(
      id,
      ctx.member.name,
      ctx.member.rbacRole
    );
    if (!deleted) {
      return NextResponse.json(
        { error: "Finance record not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({ deleted: true, id });
  } catch (err) {
    return handleApiError(err, "Failed to delete finance record.");
  }
}
