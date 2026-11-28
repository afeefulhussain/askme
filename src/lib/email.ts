/**
 * Cloudflare Workers-compatible HTTP transactional email engine via Resend REST API.
 * Uses pure standard Web `fetch` (zero Node TCP/SMTP sockets).
 */

const DEFAULT_FROM = process.env.AXON_FROM_EMAIL || "AXON <axon@askme.pk>";
const SECRETARIAT_EMAIL = "axon@askme.pk";

export interface EmailSendResult {
  sent: boolean;
  provider: "resend" | "unconfigured";
  id?: string;
  error?: string;
}

async function dispatchEmail(params: {
  to: string | string[];
  subject: string;
  html: string;
  replyTo?: string;
}): Promise<EmailSendResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    return {
      sent: false,
      provider: "unconfigured",
      error: "RESEND_API_KEY not configured",
    };
  }

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: DEFAULT_FROM,
        to: Array.isArray(params.to) ? params.to : [params.to],
        subject: params.subject,
        html: params.html,
        ...(params.replyTo ? { reply_to: params.replyTo } : {}),
      }),
    });

    const data = (await res.json()) as { id?: string; message?: string };
    if (!res.ok) {
      console.error("[AXON EMAIL ERROR]", res.status, data?.message);
      return {
        sent: false,
        provider: "resend",
        error: data?.message || `HTTP ${res.status}`,
      };
    }

    return { sent: true, provider: "resend", id: data?.id };
  } catch (err) {
    console.error("[AXON EMAIL EXCEPTION]", err);
    return {
      sent: false,
      provider: "resend",
      error: err instanceof Error ? err.message : "Network error",
    };
  }
}

export async function sendOtpEmail(
  email: string,
  code: string
): Promise<EmailSendResult> {
  return dispatchEmail({
    to: email,
    subject: `${code} is your AXON Portal sign-in code`,
    html: `
      <div style="font-family:Inter,Arial,sans-serif;background:#FFFFFF;color:#0A0D14;padding:32px;border:1px solid #E2E8F0;border-radius:12px;max-width:560px;">
        <div style="font-family:monospace;color:#0284C7;font-size:12px;letter-spacing:2px;">AXON // TOGETHER WE TRANSMIT</div>
        <h2 style="font-family:'Times New Roman',Georgia,serif;color:#0A0D14;margin:16px 0 8px;">One-Time Portal Verification Code</h2>
        <p style="color:#475569;font-size:14px;line-height:1.6;">Enter this 6-digit verification code to access your AXON portal session at <strong>askme.pk</strong>. Expires in 10 minutes.</p>
        <div style="margin:24px 0;padding:16px 24px;background:#F8FAFC;border:1px solid #CBD5E1;border-radius:8px;display:inline-block;font-family:monospace;font-size:28px;font-weight:bold;letter-spacing:6px;color:#0A0D14;">
          ${code}
        </div>
        <p style="color:#64748B;font-size:12px;margin-top:20px;">IMAC, UET Lahore · Official Secretariat: axon@askme.pk</p>
      </div>
    `,
  });
}

export async function sendApplicationReceivedEmail(params: {
  email: string;
  name: string;
  applicationId: string;
  wingName: string;
  roleType: string;
}): Promise<EmailSendResult> {
  return dispatchEmail({
    to: params.email,
    subject: `AXON Application Received — Ref ${params.applicationId.toUpperCase()}`,
    html: `
      <div style="font-family:Inter,Arial,sans-serif;background:#FFFFFF;color:#0A0D14;padding:32px;border:1px solid #E2E8F0;border-radius:12px;max-width:560px;">
        <div style="font-family:monospace;color:#0284C7;font-size:11px;letter-spacing:1.5px;">ONBOARDING APPLICATION LOGGED // ASKME.PK</div>
        <h2 style="font-family:'Times New Roman',Georgia,serif;color:#0A0D14;">Hello ${params.name},</h2>
        <p style="color:#475569;font-size:14px;line-height:1.6;">We received your application for <strong>${params.roleType}</strong> in the <strong>${params.wingName}</strong> Directorate.</p>
        <p style="color:#475569;font-size:14px;line-height:1.6;">Your onboarding profile is now queued for <strong>Super Admin</strong> approval and wing appointment. Reference ID: <code>${params.applicationId.toUpperCase()}</code>.</p>
        <p style="color:#64748B;font-size:12px;margin-top:24px;">Together We Transmit — AXON Secretariat (axon@askme.pk)</p>
      </div>
    `,
  });
}

export async function sendOnboardingWelcomeEmail(params: {
  email: string;
  name: string;
  memberId: string;
  wingName: string;
  username: string;
  initialPassword?: string;
}): Promise<EmailSendResult> {
  return dispatchEmail({
    to: params.email,
    subject: `Welcome to AXON — Member ID ${params.memberId} Activated`,
    html: `
      <div style="font-family:Inter,Arial,sans-serif;background:#FFFFFF;color:#0A0D14;padding:32px;border:1px solid #E2E8F0;border-radius:12px;max-width:560px;">
        <div style="font-family:monospace;color:#047857;font-size:12px;letter-spacing:1.5px;">INDUCTION APPROVED // ${params.memberId}</div>
        <h2 style="font-family:'Times New Roman',Georgia,serif;color:#0A0D14;">Welcome to AXON, ${params.name}</h2>
        <p style="color:#475569;font-size:14px;line-height:1.6;">Your appointment in the <strong>${params.wingName}</strong> Directorate has been approved by the AXON President (SUPER_ADMIN).</p>
        <ul style="color:#334155;font-size:13px;line-height:1.9;padding-left:20px;">
          <li><strong>Member ID:</strong> ${params.memberId}</li>
          <li><strong>Login Email:</strong> ${params.email}</li>
          ${params.initialPassword ? `<li><strong>Issued Initial Password:</strong> <code>${params.initialPassword}</code> (managed by Super Admin)</li>` : ""}
          <li><strong>Public Portfolio:</strong> <a href="https://askme.pk/portfolio/${params.username}" style="color:#0284C7;">https://askme.pk/portfolio/${params.username}</a></li>
          <li><strong>Digital ID & Dashboard:</strong> <a href="https://askme.pk/dashboard" style="color:#0284C7;">https://askme.pk/dashboard</a></li>
          <li><strong>Verification Seal:</strong> <a href="https://askme.pk/verify?code=${params.memberId}" style="color:#0284C7;">https://askme.pk/verify?code=${params.memberId}</a></li>
        </ul>
        <p style="color:#64748B;font-size:12px;margin-top:20px;">Together We Transmit — AXON Secretariat (axon@askme.pk)</p>
      </div>
    `,
  });
}

export async function sendEventRsvpConfirmationEmail(params: {
  email: string;
  name: string;
  eventTitle: string;
  eventSlug: string;
  date: string;
  time: string;
  location: string;
}): Promise<EmailSendResult> {
  return dispatchEmail({
    to: params.email,
    subject: `Registration Confirmed: ${params.eventTitle}`,
    html: `
      <div style="font-family:Inter,Arial,sans-serif;background:#FFFFFF;color:#0A0D14;padding:32px;border:1px solid #E2E8F0;border-radius:12px;max-width:560px;">
        <div style="font-family:monospace;color:#047857;font-size:11px;letter-spacing:1.5px;">EVENT RSVP CONFIRMED // ASKME.PK</div>
        <h2 style="font-family:'Times New Roman',Georgia,serif;color:#0A0D14;">Seat Confirmed for ${params.name}</h2>
        <p style="color:#475569;font-size:14px;line-height:1.6;">You are registered for <strong>${params.eventTitle}</strong>.</p>
        <p style="color:#334155;font-size:13px;line-height:1.8;">
          <strong>Date:</strong> ${params.date}<br/>
          <strong>Time:</strong> ${params.time}<br/>
          <strong>Location:</strong> ${params.location}<br/>
          <strong>Event Page:</strong> <a href="https://askme.pk/events/${params.eventSlug}" style="color:#0284C7;">https://askme.pk/events/${params.eventSlug}</a>
        </p>
        <p style="color:#64748B;font-size:12px;margin-top:20px;">AXON Events Directorate · axon@askme.pk</p>
      </div>
    `,
  });
}

export async function sendEventPublishedNotice(params: {
  eventTitle: string;
  slug: string;
  date: string;
  location: string;
}): Promise<EmailSendResult> {
  return dispatchEmail({
    to: SECRETARIAT_EMAIL,
    subject: `[AXON Event Live] ${params.eventTitle} (${params.date})`,
    html: `
      <div style="font-family:Inter,Arial,sans-serif;background:#FFFFFF;color:#0A0D14;padding:24px;border:1px solid #E2E8F0;border-radius:12px;">
        <div style="font-family:monospace;color:#0284C7;font-size:11px;">EVENT APPROVED & PUBLISHED // ASKME.PK</div>
        <h3 style="color:#0A0D14;margin-top:8px;">${params.eventTitle}</h3>
        <p style="color:#475569;font-size:13px;">Scheduled for ${params.date} at ${params.location}.</p>
        <p><a href="https://askme.pk/events/${params.slug}" style="color:#0284C7;">https://askme.pk/events/${params.slug}</a></p>
      </div>
    `,
  });
}

export async function sendContactRoutingEmail(params: {
  name: string;
  organization: string;
  email: string;
  subject: string;
  message: string;
}): Promise<EmailSendResult> {
  return dispatchEmail({
    to: SECRETARIAT_EMAIL,
    replyTo: params.email,
    subject: `[AXON Inquiry] ${params.subject} — ${params.name}`,
    html: `
      <div style="font-family:Inter,Arial,sans-serif;background:#FFFFFF;color:#0A0D14;padding:24px;border:1px solid #E2E8F0;border-radius:12px;">
        <h3 style="color:#0284C7;margin-top:0;">New Institutional Inquiry (${params.subject})</h3>
        <p><strong>Sender:</strong> ${params.name} (${params.email})</p>
        <p><strong>Organization:</strong> ${params.organization}</p>
        <div style="padding:16px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;color:#0A0D14;white-space:pre-wrap;">${params.message}</div>
      </div>
    `,
  });
}
