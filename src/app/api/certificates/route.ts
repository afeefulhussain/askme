import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import {
  canAccessAdmin,
  canUploadCertificateCsv,
  getServerSession,
  isSuperAdmin,
} from "@/lib/auth";
import {
  appendAuditLog,
  issueCertificateRecord,
  queryCertificates,
  toggleCertificateStatus,
} from "@/lib/db";
import { certificateCreateSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const session = await getServerSession();
    if (!session) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      );
    }

    if (canAccessAdmin(session.rbacRole)) {
      const all = await queryCertificates({ limit: 50 });
      return NextResponse.json({ certificates: all.items });
    }

    const mine = await queryCertificates({
      q: session.memberId || session.name,
      limit: 50,
    });
    return NextResponse.json({
      certificates: mine.items.filter(
        (c) =>
          c.memberId === session.memberId ||
          c.recipientName.toLowerCase() === session.name.toLowerCase()
      ),
    });
  } catch (err) {
    return handleApiError(err, "Failed to load certificates.");
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession();
    if (!session || !canUploadCertificateCsv(session.rbacRole, session.wingId)) {
      return NextResponse.json(
        {
          error:
            "Unauthorized: Only Technical Directorate leadership or Super Admin may issue credentials.",
        },
        { status: 403 }
      );
    }

    const raw = await req.json();
    const parsed = certificateCreateSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Recipient name and citation are required.",
        },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const certificate = await issueCertificateRecord({
      recipientName: d.recipientName,
      eventOrRole: d.eventOrRole,
      memberId: d.memberId,
      issueDate: d.issueDate,
      certCode: d.certCode,
      issuerAuthority: isSuperAdmin(session.rbacRole)
        ? "AXON Executive Council & IMAC Directorate"
        : "AXON Technical Directorate & Executive Council",
      type: d.type || "Technical Distinction",
    });

    await appendAuditLog(
      session.name,
      session.rbacRole,
      "CERTIFICATE_ISSUED",
      `${certificate.certCode} -> ${certificate.recipientName}`
    );

    return NextResponse.json({ certificate }, { status: 201 });
  } catch (err) {
    return handleApiError(err, "Failed to issue certificate.");
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const session = await getServerSession();
    if (!session || !canUploadCertificateCsv(session.rbacRole, session.wingId)) {
      return NextResponse.json(
        {
          error:
            "Unauthorized: Technical Directorate leadership or Super Admin required.",
        },
        { status: 403 }
      );
    }

    const body = (await req.json()) as { certCode?: string };
    if (!body.certCode?.trim()) {
      return NextResponse.json(
        { error: "Certificate code is required." },
        { status: 400 }
      );
    }

    const updated = await toggleCertificateStatus(
      body.certCode,
      session.name,
      session.rbacRole
    );
    if (!updated) {
      return NextResponse.json(
        { error: "Certificate not found." },
        { status: 404 }
      );
    }
    return NextResponse.json({ certificate: updated });
  } catch (err) {
    return handleApiError(err, "Failed to update certificate status.");
  }
}
