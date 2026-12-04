import { NextRequest, NextResponse } from "next/server";
import { handleApiError, rateLimitedResponse } from "@/lib/apiResponse";
import {
  SESSION_COOKIE_OPTIONS,
  sanitizeSessionMember,
  signSession,
  verifyPassword,
} from "@/lib/auth";
import { appendAuditLog, findMemberByEmail, getHealthMetrics } from "@/lib/db";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";
import type { SessionUser } from "@/lib/types";
import { passwordLoginSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req.headers);
    const rate = await checkRateLimit(`auth:login:${ip}`, 15, 10 * 60 * 1000);
    if (!rate.allowed) {
      return rateLimitedResponse(rate);
    }

    const raw = await req.json();
    const parsed = passwordLoginSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Valid @askme.pk / registered email and password are required.",
        },
        { status: 400 }
      );
    }

    const email = parsed.data.email.trim().toLowerCase();
    const member = await findMemberByEmail(email, true);

    if (!member) {
      const metrics = await getHealthMetrics().catch(() => null);
      if (metrics && metrics.membersCount === 0) {
        return NextResponse.json(
          {
            error:
              metrics.keyWarning ||
              metrics.seedError ||
              "Supabase is connected but 0 council accounts are seeded yet. Run supabase/schema.sql in Supabase SQL Editor and verify SUPABASE_SERVICE_ROLE_KEY.",
          },
          { status: 503 }
        );
      }
      return NextResponse.json(
        { error: "Invalid login credentials." },
        { status: 401 }
      );
    }

    if (member.accountStatus === "removed") {
      return NextResponse.json(
        {
          error:
            "This AXON portal account has been removed or deactivated. Contact the Executive Council.",
        },
        { status: 403 }
      );
    }

    if (member.rbacRole === "PENDING_APPLICANT") {
      return NextResponse.json(
        {
          error:
            "Application pending Executive Council approval. You will receive an activation notice once approved.",
        },
        { status: 403 }
      );
    }

    if (!verifyPassword(parsed.data.password, member.passwordHash)) {
      return NextResponse.json(
        { error: "Invalid email/username or password." },
        { status: 401 }
      );
    }

    const sessionUser: SessionUser = {
      username: member.username,
      name: member.name,
      email: member.email,
      memberId: member.memberId,
      rbacRole: member.rbacRole,
      wingId: member.wingId,
      wing: member.wing,
      supervisedWings: member.supervisedWings || [],
      avatar: member.avatar,
      featurePermissions: member.featurePermissions,
    };

    const token = signSession(sessionUser);
    await appendAuditLog(
      member.name,
      member.rbacRole,
      "PASSWORD_PORTAL_SIGNIN",
      `${member.memberId} (${member.email})`
    );

    const res = NextResponse.json({
      user: sessionUser,
      member: sanitizeSessionMember(member),
    });

    res.cookies.set(SESSION_COOKIE_OPTIONS.name, token, {
      httpOnly: SESSION_COOKIE_OPTIONS.httpOnly,
      secure: SESSION_COOKIE_OPTIONS.secure,
      sameSite: SESSION_COOKIE_OPTIONS.sameSite,
      path: SESSION_COOKIE_OPTIONS.path,
      maxAge: SESSION_COOKIE_OPTIONS.maxAge,
    });

    return res;
  } catch (err) {
    return handleApiError(err, "Failed to authenticate credentials.");
  }
}
