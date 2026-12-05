import { NextRequest, NextResponse } from "next/server";
import { handleApiError, rateLimitedResponse } from "@/lib/apiResponse";
import { generateOtpCode, hashOtpCode } from "@/lib/auth";
import { findMemberByEmail, saveOtpChallenge } from "@/lib/db";
import { sendOtpEmail } from "@/lib/email";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";
import { otpRequestSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req.headers);
    const rate = await checkRateLimit(`auth:otp:req:${ip}`, 8, 10 * 60 * 1000);
    if (!rate.allowed) {
      return rateLimitedResponse(rate);
    }

    const raw = await req.json();
    const parsed = otpRequestSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Valid registered email address is required.",
        },
        { status: 400 }
      );
    }

    const cleanEmail = parsed.data.email.toLowerCase();
    const member = await findMemberByEmail(cleanEmail);

    if (!member) {
      return NextResponse.json(
        {
          error:
            "No active AXON account or pending application matches this email address.",
        },
        { status: 404 }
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

    const code = generateOtpCode();
    await saveOtpChallenge(cleanEmail, hashOtpCode(cleanEmail, code));

    const delivery = await sendOtpEmail(cleanEmail, code);

    return NextResponse.json({
      ok: true,
      delivered: delivery.sent,
      provider: delivery.provider,
      recipientName: member.name,
      message: delivery.sent
        ? `6-digit verification code sent via ${delivery.provider}.`
        : "OTP generated, but transactional email provider could not deliver. Check RESEND_API_KEY configuration.",
      error: delivery.error,
    });
  } catch (err) {
    return handleApiError(err, "Failed to request OTP verification code.");
  }
}
