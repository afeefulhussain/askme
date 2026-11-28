import { NextRequest, NextResponse } from "next/server";
import { handleApiError, rateLimitedResponse } from "@/lib/apiResponse";
import { canAccessAdmin, getServerSession } from "@/lib/auth";
import { createInquiryRecord, getInquiries } from "@/lib/db";
import { sendContactRoutingEmail } from "@/lib/email";
import { enqueueEmailDispatchJob } from "@/lib/jobs";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";
import { contactSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const session = await getServerSession();
    if (!session || !canAccessAdmin(session.rbacRole)) {
      return NextResponse.json(
        { error: "Unauthorized: Leadership access required." },
        { status: 403 }
      );
    }
    const inquiries = await getInquiries();
    return NextResponse.json({ inquiries });
  } catch (err) {
    return handleApiError(err, "Failed to load inquiries.");
  }
}

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req.headers);
    const rate = await checkRateLimit(`contact:${ip}`, 8, 15 * 60 * 1000);
    if (!rate.allowed) {
      return rateLimitedResponse(rate);
    }

    const raw = await req.json();
    const parsed = contactSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Name, valid email, and message are required.",
        },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const inquiry = await createInquiryRecord({
      name: d.name,
      organization: d.organization,
      email: d.email,
      subject: d.subject,
      message: d.message,
    });

    const job = await enqueueEmailDispatchJob(
      `Contact routing -> ${d.email} (${d.subject})`,
      () =>
        sendContactRoutingEmail({
          name: d.name,
          organization: d.organization,
          email: d.email,
          subject: d.subject,
          message: d.message,
        })
    );

    return NextResponse.json(
      { inquiry, routedVia: "queued-async", jobId: job.id },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err, "Failed to dispatch inquiry.");
  }
}
