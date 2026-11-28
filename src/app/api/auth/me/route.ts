import { NextResponse } from "next/server";
import { getServerSession, sanitizeSessionMember } from "@/lib/auth";
import { findMemberByEmail, getMemberByUsername } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ authenticated: false, user: null, member: null });
  }
  const member =
    (await getMemberByUsername(session.username)) ||
    (session.email ? await findMemberByEmail(session.email).catch(() => null) : null);

  return NextResponse.json({
    authenticated: true,
    user: session,
    member: member ? sanitizeSessionMember(member) : null,
  });
}
