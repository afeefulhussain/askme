import { NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/sessionContext";

export const dynamic = "force-dynamic";

export async function GET() {
  const ctx = await getAuthenticatedContext();
  if (!ctx) {
    return NextResponse.json({
      authenticated: false,
      user: null,
      member: null,
      permissions: null,
      settings: null,
    });
  }

  return NextResponse.json({
    authenticated: true,
    user: ctx.session,
    member: ctx.member,
    permissions: ctx.permissions,
    settings: ctx.settings,
  });
}
