import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import { isSuperAdmin } from "@/lib/auth";
import {
  getAllSessionMembers,
  getAllWings,
  getOrganizationSettings,
  getRoleHistory,
  updateMemberGovernance,
  updateOrganizationSettings,
} from "@/lib/db";
import { getAuthenticatedContext } from "@/lib/sessionContext";
import {
  memberGovernanceUpdateSchema,
  organizationSettingsSchema,
} from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const ctx = await getAuthenticatedContext();
    if (!ctx || !isSuperAdmin(ctx.member.rbacRole)) {
      return NextResponse.json(
        {
          error:
            "Forbidden: Only SUPER_ADMIN may access governance settings and role history.",
        },
        { status: 403 }
      );
    }

    const [organizationSettings, roleHistory, members, wings] =
      await Promise.all([
        getOrganizationSettings(),
        getRoleHistory(80),
        getAllSessionMembers(),
        getAllWings(true),
      ]);

    return NextResponse.json({
      organizationSettings,
      roleHistory,
      members,
      wings,
    });
  } catch (err) {
    return handleApiError(err, "Failed to load governance configuration.");
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const ctx = await getAuthenticatedContext();
    if (!ctx || !isSuperAdmin(ctx.member.rbacRole)) {
      return NextResponse.json(
        {
          error:
            "Forbidden: Only SUPER_ADMIN may modify hierarchy, role titles, reporting lines, or user feature toggles.",
        },
        { status: 403 }
      );
    }

    const raw = (await req.json()) as Record<string, unknown>;

    if (raw.kind === "settings") {
      const parsed = organizationSettingsSchema.safeParse(raw);
      if (!parsed.success) {
        return NextResponse.json(
          {
            error:
              parsed.error.issues[0]?.message ||
              "Valid top title and role titles are required.",
          },
          { status: 400 }
        );
      }

      const settings = await updateOrganizationSettings(
        parsed.data,
        ctx.member.name,
        ctx.member.rbacRole
      );
      return NextResponse.json({ organizationSettings: settings });
    }

    const parsed = memberGovernanceUpdateSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Valid member governance payload is required.",
        },
        { status: 400 }
      );
    }

    const updatedMember = await updateMemberGovernance(
      parsed.data,
      ctx.member.name,
      ctx.member.rbacRole
    );
    if (!updatedMember) {
      return NextResponse.json(
        { error: "Target member not found." },
        { status: 404 }
      );
    }

    const [roleHistory, wings] = await Promise.all([
      getRoleHistory(80),
      getAllWings(true),
    ]);
    return NextResponse.json({ member: updatedMember, roleHistory, wings });
  } catch (err) {
    return handleApiError(err, "Failed to save governance changes.");
  }
}
