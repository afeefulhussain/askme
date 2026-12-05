import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import {
  canAccessAdmin,
  canUploadCertificateCsv,
  isSuperAdmin,
} from "@/lib/auth";
import {
  appendAuditLog,
  findCertificateRecipientEmail,
  issueCertificateRecord,
  queryCertificates,
  toggleCertificateStatus,
  updateCertificateRecord,
} from "@/lib/db";
import {
  sendCertificateIssuedEmail,
  type EmailSendResult,
} from "@/lib/email";
import { getAuthenticatedContext } from "@/lib/sessionContext";
import {
  certificateCreateSchema,
  certificateUpdateSchema,
} from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const ctx = await getAuthenticatedContext();
    if (!ctx) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      );
    }
    const session = ctx.session;

    if (
      canAccessAdmin(session.rbacRole) ||
      ctx.permissions.can_issue_certificates
    ) {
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
    const ctx = await getAuthenticatedContext();
    if (
      !ctx ||
      !canUploadCertificateCsv(
        ctx.member.rbacRole,
        ctx.member.wingId,
        ctx.permissions
      )
    ) {
      return NextResponse.json(
        {
          error:
            "Unauthorized: Certificate issuance permission is disabled for this account.",
        },
        { status: 403 }
      );
    }
    const session = ctx.session;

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
      recipientEmail: d.recipientEmail || undefined,
      eventOrRole: d.eventOrRole,
      memberId: d.memberId,
      issueDate: d.issueDate,
      certCode: d.certCode,
      codePrefix: d.codePrefix,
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

    let emailStatus: EmailSendResult | undefined;
    const resolvedEmail =
      d.recipientEmail?.trim() ||
      (await findCertificateRecipientEmail(
        certificate.memberId,
        certificate.recipientName
      ).catch(() => null));

    if (resolvedEmail) {
      try {
        emailStatus = await sendCertificateIssuedEmail({
          email: resolvedEmail,
          recipientName: certificate.recipientName,
          certCode: certificate.certCode,
          eventOrRole: certificate.eventOrRole,
          issueDate: certificate.issueDate,
          type: certificate.type,
          issuerAuthority: certificate.issuerAuthority,
        });
      } catch (emailErr) {
        console.error("[AXON CERT EMAIL ERROR]", emailErr);
        emailStatus = {
          sent: false,
          provider: "resend",
          error:
            emailErr instanceof Error ? emailErr.message : "Email dispatch failed",
        };
      }
    }

    return NextResponse.json({ certificate, emailStatus }, { status: 201 });
  } catch (err) {
    return handleApiError(err, "Failed to issue certificate.");
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const ctx = await getAuthenticatedContext();
    if (
      !ctx ||
      !canUploadCertificateCsv(
        ctx.member.rbacRole,
        ctx.member.wingId,
        ctx.permissions
      )
    ) {
      return NextResponse.json(
        {
          error:
            "Unauthorized: Certificate management permission is disabled for this account.",
        },
        { status: 403 }
      );
    }
    const session = ctx.session;

    const raw = await req.json();
    const parsed = certificateUpdateSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Valid certificate code is required.",
        },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const hasMetadataEdit =
      d.recipientName !== undefined ||
      d.eventOrRole !== undefined ||
      d.memberId !== undefined ||
      d.issueDate !== undefined ||
      d.type !== undefined;

    if (hasMetadataEdit) {
      if (!isSuperAdmin(session.rbacRole)) {
        return NextResponse.json(
          {
            error:
              "Forbidden: Only Super Admin may edit metadata on issued certificates.",
          },
          { status: 403 }
        );
      }

      const updated = await updateCertificateRecord(
        d,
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
    }

    if (d.status !== undefined) {
      if (!isSuperAdmin(session.rbacRole)) {
        const updated = await toggleCertificateStatus(
          d.certCode,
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
      }
      const updated = await updateCertificateRecord(
        { certCode: d.certCode, status: d.status },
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
    }

    const updated = await toggleCertificateStatus(
      d.certCode,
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
    return handleApiError(err, "Failed to update certificate.");
  }
}

export const PUT = PATCH;
