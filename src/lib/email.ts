/**
 * Cloudflare Workers-compatible HTTP transactional email engine via Resend REST API.
 * Uses pure standard Web `fetch` (zero Node TCP/SMTP sockets).
 */

import {
  buildLinkedInCertificationUrl,
  buildLinkedInUrlFromCertificate,
  parseIssueDateParts,
} from "@/lib/linkedin";

const DEFAULT_FROM = process.env.AXON_FROM_EMAIL || "AXON <axon@askme.pk>";
const SECRETARIAT_EMAIL = "axon@askme.pk";

export const AXON_INSTAGRAM_URL =
  "https://www.instagram.com/axonsocietyuet?dmpr=emhzcTZyNXZhYmFw";
export const AXON_LINKEDIN_URL = "https://www.linkedin.com/company/axon-org/";
export const AXON_WHATSAPP_COMMUNITY_URL =
  "https://chat.whatsapp.com/FMlMPfZsSkHA3LQfu0pCT7?s=cl&p=a&iam=2";

export interface EmailSendResult {
  sent: boolean;
  provider: "resend" | "unconfigured";
  id?: string;
  error?: string;
}

interface EmailAttachment {
  filename: string;
  content: string;
  content_type?: string;
}

function escapeEmailHtml(value: string | undefined): string {
  return (value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderEmailFooter(dark = false): string {
  const border = dark ? "#1E2738" : "#E2E8F0";
  const text = dark ? "#94A3B8" : "#64748B";
  const link = dark ? "#00F0FF" : "#0284C7";
  return `
    <div style="margin-top:24px;padding-top:16px;border-top:1px solid ${border};font-size:12px;line-height:1.7;color:${text};">
      <div>Together We Transmit · IMAC, UET Lahore · <a href="https://askme.pk" style="color:${link};text-decoration:none;">askme.pk</a></div>
      <div style="margin-top:6px;">
        Official Channels:
        <a href="${AXON_INSTAGRAM_URL}" target="_blank" rel="noopener noreferrer" style="color:${link};text-decoration:none;font-weight:600;">Instagram</a>
        &nbsp;·&nbsp;
        <a href="${AXON_LINKEDIN_URL}" target="_blank" rel="noopener noreferrer" style="color:${link};text-decoration:none;font-weight:600;">LinkedIn</a>
        &nbsp;·&nbsp;
        <a href="mailto:${SECRETARIAT_EMAIL}" style="color:${link};text-decoration:none;">${SECRETARIAT_EMAIL}</a>
      </div>
    </div>
  `;
}

async function dispatchEmail(params: {
  to: string | string[];
  subject: string;
  html: string;
  replyTo?: string;
  attachments?: EmailAttachment[];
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
        ...(params.attachments && params.attachments.length > 0
          ? { attachments: params.attachments }
          : {}),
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
      <div style="font-family:Inter,Arial,sans-serif;background:#FFFFFF;color:#0A0D14;padding:32px;border:1px solid #E2E8F0;border-radius:12px;max-width:580px;margin:0 auto;">
        <div style="font-family:monospace;color:#0284C7;font-size:12px;letter-spacing:2px;">AXON // TOGETHER WE TRANSMIT</div>
        <h2 style="font-family:'Times New Roman',Georgia,serif;color:#0A0D14;margin:16px 0 8px;">One-Time Portal Verification Code</h2>
        <p style="color:#475569;font-size:14px;line-height:1.6;">Enter this 6-digit verification code to access your AXON portal session at <strong>askme.pk</strong>. Expires in 10 minutes.</p>
        <div style="margin:24px 0;padding:16px 24px;background:#F8FAFC;border:1px solid #CBD5E1;border-radius:8px;display:inline-block;font-family:monospace;font-size:28px;font-weight:bold;letter-spacing:6px;color:#0A0D14;">
          ${escapeEmailHtml(code)}
        </div>
        ${renderEmailFooter(false)}
      </div>
    `,
  });
}

export async function sendApplicationReceivedEmail(params: {
  email: string;
  name: string;
  applicationId: string;
  applicationCode?: string;
  wingName: string;
  roleType: string;
}): Promise<EmailSendResult> {
  const displayCode =
    params.applicationCode || params.applicationId.toUpperCase();
  return dispatchEmail({
    to: params.email,
    subject: `AXON Application Received — Interview ID ${displayCode}`,
    html: `
      <div style="font-family:Inter,Arial,sans-serif;background:#0A0D14;color:#F8FAFC;padding:32px;border:1px solid #1E2738;border-radius:12px;max-width:600px;margin:0 auto;">
        <div style="font-family:monospace;color:#00F0FF;font-size:11px;letter-spacing:1.8px;text-transform:uppercase;">
          AXON INDUCTIONS // APPLICATION CONFIRMED
        </div>
        <h2 style="font-family:'Times New Roman',Georgia,serif;color:#FFFFFF;margin:14px 0 8px;font-weight:normal;font-size:25px;">
          Hello ${escapeEmailHtml(params.name)},
        </h2>
        <p style="color:#CBD5E1;font-size:14px;line-height:1.65;">
          Thank you for applying to AXON. We have logged your induction application for the
          <strong style="color:#FFFFFF;">${escapeEmailHtml(params.wingName)}</strong> Directorate (<strong style="color:#FFFFFF;">${escapeEmailHtml(params.roleType)}</strong>).
        </p>

        <div style="margin:22px 0;padding:18px 20px;background:#0D121D;border:1px solid #1E2738;border-radius:10px;">
          <div style="font-family:monospace;font-size:11px;color:#94A3B8;text-transform:uppercase;letter-spacing:1px;">
            Your Unique Interview ID
          </div>
          <div style="font-family:monospace;font-size:22px;font-weight:bold;color:#10B981;letter-spacing:1.5px;margin-top:6px;">
            ${escapeEmailHtml(displayCode)}
          </div>
          <div style="font-size:12px;color:#94A3B8;margin-top:8px;">
            Selected Directorate: <strong style="color:#F8FAFC;">${escapeEmailHtml(params.wingName)}</strong>
          </div>
        </div>

        <div style="font-size:13px;color:#CBD5E1;line-height:1.65;">
          <strong style="color:#00F0FF;">Next Steps:</strong>
          <ol style="margin:8px 0 0;padding-left:18px;color:#CBD5E1;">
            <li>Keep your Interview ID (<code>${escapeEmailHtml(displayCode)}</code>) ready for check-in.</li>
            <li>Our Core &amp; Induction Panel will review your profile and email your scheduled interview slot and Google Calendar invite.</li>
            <li>Once approved, sign in using your email or username and the password you created during registration.</li>
          </ol>
        </div>

        ${renderEmailFooter(true)}
      </div>
    `,
  });
}

function formatPktDateTimeUtc(dateStr: string, timeStr: string): string {
  const cleanDate = dateStr.trim();
  const timeMatch = timeStr.trim().match(/^(\d{1,2}):(\d{2})/);
  const hh = timeMatch ? String(timeMatch[1]).padStart(2, "0") : "14";
  const mm = timeMatch ? String(timeMatch[2]).padStart(2, "0") : "00";
  const dt = new Date(`${cleanDate}T${hh}:${mm}:00+05:00`);
  if (Number.isNaN(dt.getTime())) {
    return cleanDate.replace(/-/g, "") + "T090000Z";
  }
  return dt
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
}

function escapeIcsText(val: string): string {
  return val
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

export async function sendInterviewInviteEmail(params: {
  email: string;
  name: string;
  applicationCode: string;
  wingName: string;
  date: string;
  startTime: string;
  endTime: string;
  venue: string;
  interviewer?: string;
  notes?: string;
}): Promise<EmailSendResult> {
  const startUtc = formatPktDateTimeUtc(params.date, params.startTime);
  const endUtc = formatPktDateTimeUtc(params.date, params.endTime);
  const summary = `AXON Induction Interview — ${params.applicationCode} (${params.wingName})`;
  const description = [
    `Candidate: ${params.name}`,
    `Interview ID: ${params.applicationCode}`,
    `Directorate: ${params.wingName}`,
    `Schedule: ${params.date} | ${params.startTime} - ${params.endTime} PKT`,
    params.interviewer ? `Interviewer: ${params.interviewer}` : "",
    params.notes ? `Notes: ${params.notes}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const gcalUrl =
    "https://calendar.google.com/calendar/render?" +
    new URLSearchParams({
      action: "TEMPLATE",
      text: summary,
      dates: `${startUtc}/${endUtc}`,
      details: description,
      location: params.venue,
    }).toString();

  const icsBody = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//AXON askme.pk//Interview Desk//EN",
    "METHOD:REQUEST",
    "BEGIN:VEVENT",
    `UID:${params.applicationCode.toLowerCase()}-${startUtc}@askme.pk`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z")}`,
    `DTSTART:${startUtc}`,
    `DTEND:${endUtc}`,
    `SUMMARY:${escapeIcsText(summary)}`,
    `DESCRIPTION:${escapeIcsText(description)}`,
    `LOCATION:${escapeIcsText(params.venue)}`,
    "STATUS:CONFIRMED",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");

  return dispatchEmail({
    to: params.email,
    subject: `AXON Interview Invitation — ${params.applicationCode} (${params.date})`,
    html: `
      <div style="font-family:Inter,Arial,sans-serif;background:#0A0D14;color:#F8FAFC;padding:32px;border:1px solid #1E2738;border-radius:12px;max-width:600px;margin:0 auto;">
        <div style="font-family:monospace;color:#00F0FF;font-size:11px;letter-spacing:1.8px;text-transform:uppercase;">AXON // INTERVIEW DESK INVITATION</div>
        <h2 style="font-family:'Times New Roman',Georgia,serif;color:#FFFFFF;margin:14px 0 8px;font-weight:normal;font-size:24px;">
          Hello ${escapeEmailHtml(params.name)},
        </h2>
        <p style="color:#CBD5E1;font-size:14px;line-height:1.6;">
          Your AXON induction interview for the <strong style="color:#FFFFFF;">${escapeEmailHtml(params.wingName)}</strong> Directorate has been scheduled. Please keep your Interview ID ready at check-in.
        </p>

        <div style="margin:22px 0;padding:18px 20px;background:#0D121D;border:1px solid #1E2738;border-radius:10px;font-size:13px;line-height:1.85;color:#E2E8F0;">
          <div><strong style="color:#00F0FF;font-family:monospace;">INTERVIEW ID:</strong> <span style="font-family:monospace;font-weight:bold;color:#10B981;">${escapeEmailHtml(params.applicationCode)}</span></div>
          <div><strong style="color:#94A3B8;font-family:monospace;">DATE:</strong> ${escapeEmailHtml(params.date)}</div>
          <div><strong style="color:#94A3B8;font-family:monospace;">TIME:</strong> ${escapeEmailHtml(params.startTime)} – ${escapeEmailHtml(params.endTime)} PKT</div>
          <div><strong style="color:#94A3B8;font-family:monospace;">VENUE / LINK:</strong> ${escapeEmailHtml(params.venue)}</div>
          ${params.interviewer ? `<div><strong style="color:#94A3B8;font-family:monospace;">PANEL LEAD:</strong> ${escapeEmailHtml(params.interviewer)}</div>` : ""}
        </div>

        <div style="margin:24px 0;">
          <a href="${gcalUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:12px 22px;background:#10B981;color:#0A0D14;font-weight:bold;font-size:13px;text-decoration:none;border-radius:8px;">
            Add to Google Calendar
          </a>
        </div>

        <p style="color:#94A3B8;font-size:12px;line-height:1.6;">
          An <code>.ics</code> calendar invite file is also attached so you can add this slot directly to Apple Calendar, Outlook, or your mobile device.
        </p>
        ${renderEmailFooter(true)}
      </div>
    `,
    attachments: [
      {
        filename: `axon-interview-${params.applicationCode.toLowerCase()}.ics`,
        content: Buffer.from(icsBody, "utf8").toString("base64"),
        content_type: "text/calendar; method=REQUEST; charset=utf-8",
      },
    ],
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
  const { issueYear, issueMonth } = parseIssueDateParts(
    new Date().toISOString().split("T")[0]
  );
  const linkedInUrl = buildLinkedInCertificationUrl({
    name: `${params.wingName} Member Appointment — AXON`,
    issueYear,
    issueMonth,
    certId: params.memberId,
    certUrl: `https://askme.pk/verify?code=${encodeURIComponent(params.memberId)}`,
  });

  return dispatchEmail({
    to: params.email,
    subject: "Welcome to AXON — Now You Are a Member",
    html: `
      <div style="font-family:Inter,Arial,sans-serif;background:#0A0D14;color:#F8FAFC;padding:32px;border:1px solid #1E2738;border-radius:12px;max-width:600px;margin:0 auto;">
        <div style="font-family:monospace;color:#10B981;font-size:11px;letter-spacing:1.8px;text-transform:uppercase;">
          INDUCTION APPROVED // NOW YOU ARE A MEMBER
        </div>
        <h2 style="font-family:'Times New Roman',Georgia,serif;color:#FFFFFF;margin:14px 0 8px;font-weight:normal;font-size:26px;">
          Welcome to AXON, ${escapeEmailHtml(params.name)}
        </h2>
        <p style="color:#CBD5E1;font-size:14px;line-height:1.65;">
          Congratulations — your induction into the <strong style="color:#FFFFFF;">${escapeEmailHtml(params.wingName)}</strong> Directorate has been approved. Your official digital identity and member workspace are now live on <strong style="color:#00F0FF;">askme.pk</strong>.
        </p>

        <div style="margin:22px 0;padding:18px 20px;background:#0D121D;border:1px solid #1E2738;border-radius:10px;font-size:13px;line-height:1.9;color:#E2E8F0;">
          <div><strong style="color:#00F0FF;font-family:monospace;">MEMBER ID:</strong> <span style="font-family:monospace;font-weight:bold;color:#10B981;">${escapeEmailHtml(params.memberId)}</span></div>
          <div><strong style="color:#94A3B8;font-family:monospace;">DIRECTORATE:</strong> ${escapeEmailHtml(params.wingName)}</div>
          <div><strong style="color:#94A3B8;font-family:monospace;">USERNAME:</strong> <code>${escapeEmailHtml(params.username)}</code></div>
          <div><strong style="color:#94A3B8;font-family:monospace;">LOGIN EMAIL:</strong> ${escapeEmailHtml(params.email)}</div>
          ${
            params.initialPassword
              ? `<div><strong style="color:#94A3B8;font-family:monospace;">INITIAL PASSWORD:</strong> <code>${escapeEmailHtml(params.initialPassword)}</code></div>`
              : `<div><strong style="color:#94A3B8;font-family:monospace;">PASSWORD:</strong> Sign in with the password you created during registration on /join.</div>`
          }
        </div>

        <div style="margin:24px 0;">
          <a href="https://askme.pk/login" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:12px 24px;background:#00F0FF;color:#0A0D14;font-weight:bold;font-size:13px;text-decoration:none;border-radius:8px;margin-right:10px;margin-bottom:8px;">
            Sign In to AXON Portal (/login)
          </a>
          <a href="${AXON_WHATSAPP_COMMUNITY_URL}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:12px 22px;background:#10B981;color:#0A0D14;font-weight:bold;font-size:13px;text-decoration:none;border-radius:8px;margin-right:10px;margin-bottom:8px;">
            Join AXON WhatsApp Community
          </a>
          <a href="${linkedInUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:12px 20px;background:#0A66C2;color:#FFFFFF;font-weight:bold;font-size:13px;text-decoration:none;border-radius:8px;margin-bottom:8px;">
            Add to LinkedIn
          </a>
        </div>

        <div style="margin:16px 0;padding:14px 16px;background:#0D121D;border:1px solid #1E2738;border-radius:8px;font-size:12px;color:#CBD5E1;line-height:1.6;">
          <strong style="color:#10B981;">Community Onboarding:</strong> Connect with fellow members and directorate leads in our official WhatsApp community:
          <div style="margin-top:4px;word-break:break-all;">
            <a href="${AXON_WHATSAPP_COMMUNITY_URL}" target="_blank" rel="noopener noreferrer" style="color:#00F0FF;">${AXON_WHATSAPP_COMMUNITY_URL}</a>
          </div>
        </div>

        <div style="font-size:12px;color:#94A3B8;line-height:1.8;">
          <div>Public Portfolio: <a href="https://askme.pk/portfolio/${escapeEmailHtml(params.username)}" style="color:#00F0FF;">https://askme.pk/portfolio/${escapeEmailHtml(params.username)}</a></div>
          <div>Member Dashboard &amp; ID Card: <a href="https://askme.pk/dashboard" style="color:#00F0FF;">https://askme.pk/dashboard</a></div>
          <div>Verification Seal: <a href="https://askme.pk/verify?code=${encodeURIComponent(params.memberId)}" style="color:#00F0FF;">https://askme.pk/verify?code=${escapeEmailHtml(params.memberId)}</a></div>
        </div>

        ${renderEmailFooter(true)}
      </div>
    `,
  });
}

export async function sendTaskAssignedEmail(params: {
  email: string;
  assigneeName: string;
  assignerName: string;
  taskTitle: string;
  description?: string;
  priority?: string;
  dueDate: string;
  wingName: string;
}): Promise<EmailSendResult> {
  const priorityLabel = params.priority || "Medium";
  return dispatchEmail({
    to: params.email,
    subject: `[AXON Task Assigned] ${params.taskTitle} (Due ${params.dueDate})`,
    html: `
      <div style="font-family:Inter,Arial,sans-serif;background:#0A0D14;color:#F8FAFC;padding:32px;border:1px solid #1E2738;border-radius:12px;max-width:600px;margin:0 auto;">
        <div style="font-family:monospace;color:#00F0FF;font-size:11px;letter-spacing:1.8px;text-transform:uppercase;">
          AXON TASK BOARD // NEW DELIVERABLE ASSIGNED
        </div>
        <h2 style="font-family:'Times New Roman',Georgia,serif;color:#FFFFFF;margin:14px 0 8px;font-weight:normal;font-size:24px;">
          Hello ${escapeEmailHtml(params.assigneeName)},
        </h2>
        <p style="color:#CBD5E1;font-size:14px;line-height:1.6;">
          <strong style="color:#FFFFFF;">${escapeEmailHtml(params.assignerName)}</strong> assigned a new task under the <strong style="color:#FFFFFF;">${escapeEmailHtml(params.wingName)}</strong> Directorate.
        </p>

        <div style="margin:20px 0;padding:18px 20px;background:#0D121D;border:1px solid #1E2738;border-radius:10px;font-size:13px;line-height:1.85;color:#E2E8F0;">
          <div style="font-size:16px;font-weight:bold;color:#FFFFFF;margin-bottom:6px;">${escapeEmailHtml(params.taskTitle)}</div>
          ${params.description ? `<div style="color:#CBD5E1;margin-bottom:10px;line-height:1.6;">${escapeEmailHtml(params.description)}</div>` : ""}
          <div><strong style="color:#94A3B8;font-family:monospace;">PRIORITY:</strong> <span style="color:#10B981;font-family:monospace;font-weight:bold;">${escapeEmailHtml(priorityLabel.toUpperCase())}</span></div>
          <div><strong style="color:#94A3B8;font-family:monospace;">DUE DATE:</strong> ${escapeEmailHtml(params.dueDate)}</div>
          <div><strong style="color:#94A3B8;font-family:monospace;">ASSIGNED BY:</strong> ${escapeEmailHtml(params.assignerName)}</div>
        </div>

        <div style="margin:24px 0;">
          <a href="https://askme.pk/dashboard?tab=tasks" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:12px 22px;background:#10B981;color:#0A0D14;font-weight:bold;font-size:13px;text-decoration:none;border-radius:8px;">
            Open Task Board (/dashboard)
          </a>
        </div>

        ${renderEmailFooter(true)}
      </div>
    `,
  });
}

export async function sendTaskReminderEmail(params: {
  email: string;
  assigneeName: string;
  assignerName: string;
  taskTitle: string;
  description?: string;
  priority?: string;
  status: string;
  dueDate: string;
  wingName: string;
}): Promise<EmailSendResult> {
  const priorityLabel = params.priority || "Medium";
  return dispatchEmail({
    to: params.email,
    subject: `[AXON Task Reminder] ${params.taskTitle} (Due ${params.dueDate})`,
    html: `
      <div style="font-family:Inter,Arial,sans-serif;background:#0A0D14;color:#F8FAFC;padding:32px;border:1px solid #1E2738;border-radius:12px;max-width:600px;margin:0 auto;">
        <div style="font-family:monospace;color:#F59E0B;font-size:11px;letter-spacing:1.8px;text-transform:uppercase;">
          AXON TASK REMINDER // ACTION REQUIRED
        </div>
        <h2 style="font-family:'Times New Roman',Georgia,serif;color:#FFFFFF;margin:14px 0 8px;font-weight:normal;font-size:24px;">
          Reminder for ${escapeEmailHtml(params.assigneeName)}
        </h2>
        <p style="color:#CBD5E1;font-size:14px;line-height:1.6;">
          <strong style="color:#FFFFFF;">${escapeEmailHtml(params.assignerName)}</strong> sent a status reminder for your active deliverable in <strong style="color:#FFFFFF;">${escapeEmailHtml(params.wingName)}</strong>.
        </p>

        <div style="margin:20px 0;padding:18px 20px;background:#0D121D;border:1px solid #1E2738;border-radius:10px;font-size:13px;line-height:1.85;color:#E2E8F0;">
          <div style="font-size:16px;font-weight:bold;color:#FFFFFF;margin-bottom:6px;">${escapeEmailHtml(params.taskTitle)}</div>
          ${params.description ? `<div style="color:#CBD5E1;margin-bottom:10px;line-height:1.6;">${escapeEmailHtml(params.description)}</div>` : ""}
          <div><strong style="color:#94A3B8;font-family:monospace;">CURRENT STATUS:</strong> <span style="color:#00F0FF;font-family:monospace;">${escapeEmailHtml(params.status)}</span></div>
          <div><strong style="color:#94A3B8;font-family:monospace;">PRIORITY:</strong> <span style="color:#F59E0B;font-family:monospace;font-weight:bold;">${escapeEmailHtml(priorityLabel.toUpperCase())}</span></div>
          <div><strong style="color:#94A3B8;font-family:monospace;">DUE DATE:</strong> ${escapeEmailHtml(params.dueDate)}</div>
          <div><strong style="color:#94A3B8;font-family:monospace;">REMINDER FROM:</strong> ${escapeEmailHtml(params.assignerName)}</div>
        </div>

        <div style="margin:24px 0;">
          <a href="https://askme.pk/dashboard?tab=tasks" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:12px 22px;background:#00F0FF;color:#0A0D14;font-weight:bold;font-size:13px;text-decoration:none;border-radius:8px;">
            Update Task on /dashboard
          </a>
        </div>

        ${renderEmailFooter(true)}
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
      <div style="font-family:Inter,Arial,sans-serif;background:#FFFFFF;color:#0A0D14;padding:32px;border:1px solid #E2E8F0;border-radius:12px;max-width:580px;margin:0 auto;">
        <div style="font-family:monospace;color:#047857;font-size:11px;letter-spacing:1.5px;">EVENT RSVP CONFIRMED // ASKME.PK</div>
        <h2 style="font-family:'Times New Roman',Georgia,serif;color:#0A0D14;">Seat Confirmed for ${escapeEmailHtml(params.name)}</h2>
        <p style="color:#475569;font-size:14px;line-height:1.6;">You are registered for <strong>${escapeEmailHtml(params.eventTitle)}</strong>.</p>
        <p style="color:#334155;font-size:13px;line-height:1.8;">
          <strong>Date:</strong> ${escapeEmailHtml(params.date)}<br/>
          <strong>Time:</strong> ${escapeEmailHtml(params.time)}<br/>
          <strong>Location:</strong> ${escapeEmailHtml(params.location)}<br/>
          <strong>Event Page:</strong> <a href="https://askme.pk/events/${escapeEmailHtml(params.eventSlug)}" style="color:#0284C7;">https://askme.pk/events/${escapeEmailHtml(params.eventSlug)}</a>
        </p>
        ${renderEmailFooter(false)}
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
      <div style="font-family:Inter,Arial,sans-serif;background:#FFFFFF;color:#0A0D14;padding:24px;border:1px solid #E2E8F0;border-radius:12px;max-width:580px;margin:0 auto;">
        <div style="font-family:monospace;color:#0284C7;font-size:11px;">EVENT APPROVED &amp; PUBLISHED // ASKME.PK</div>
        <h3 style="color:#0A0D14;margin-top:8px;">${escapeEmailHtml(params.eventTitle)}</h3>
        <p style="color:#475569;font-size:13px;">Scheduled for ${escapeEmailHtml(params.date)} at ${escapeEmailHtml(params.location)}.</p>
        <p><a href="https://askme.pk/events/${escapeEmailHtml(params.slug)}" style="color:#0284C7;">https://askme.pk/events/${escapeEmailHtml(params.slug)}</a></p>
        ${renderEmailFooter(false)}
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
      <div style="font-family:Inter,Arial,sans-serif;background:#FFFFFF;color:#0A0D14;padding:24px;border:1px solid #E2E8F0;border-radius:12px;max-width:580px;margin:0 auto;">
        <h3 style="color:#0284C7;margin-top:0;">New Institutional Inquiry (${escapeEmailHtml(params.subject)})</h3>
        <p><strong>Sender:</strong> ${escapeEmailHtml(params.name)} (${escapeEmailHtml(params.email)})</p>
        <p><strong>Organization:</strong> ${escapeEmailHtml(params.organization)}</p>
        <div style="padding:16px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;color:#0A0D14;white-space:pre-wrap;">${escapeEmailHtml(params.message)}</div>
        ${renderEmailFooter(false)}
      </div>
    `,
  });
}

export async function sendCertificateIssuedEmail(params: {
  email: string;
  recipientName: string;
  certCode: string;
  eventOrRole: string;
  issueDate: string;
  type: string;
  issuerAuthority: string;
}): Promise<EmailSendResult> {
  const verifyUrl = `https://askme.pk/verify?code=${encodeURIComponent(params.certCode)}`;
  const linkedInUrl = buildLinkedInUrlFromCertificate({
    certCode: params.certCode,
    eventOrRole: params.eventOrRole,
    issueDate: params.issueDate,
  });

  return dispatchEmail({
    to: params.email,
    subject: `AXON Verified Credential Issued — ${params.certCode}`,
    html: `
      <div style="font-family:Inter,Arial,sans-serif;background:#0A0D14;color:#F8FAFC;padding:32px;border:1px solid #1E2738;border-radius:12px;max-width:600px;margin:0 auto;">
        <div style="font-family:monospace;color:#10B981;font-size:11px;letter-spacing:1.8px;text-transform:uppercase;">
          AXON CREDENTIAL REGISTRY // VERIFIED SEAL
        </div>
        <h2 style="font-family:'Times New Roman',Georgia,serif;color:#FFFFFF;margin:14px 0 8px;font-weight:normal;font-size:25px;">
          Congratulations, ${escapeEmailHtml(params.recipientName)}
        </h2>
        <p style="color:#CBD5E1;font-size:14px;line-height:1.65;">
          A new cryptographic credential has been anchored to your name on <strong style="color:#00F0FF;">askme.pk</strong> and is ready for one-click verification or addition to your LinkedIn profile.
        </p>

        <div style="margin:22px 0;padding:18px 20px;background:#0D121D;border:1px solid #1E2738;border-radius:10px;font-size:13px;line-height:1.9;color:#E2E8F0;">
          <div><strong style="color:#00F0FF;font-family:monospace;">CREDENTIAL CODE:</strong> <span style="font-family:monospace;font-weight:bold;color:#10B981;">${escapeEmailHtml(params.certCode)}</span></div>
          <div><strong style="color:#94A3B8;font-family:monospace;">CITATION / ROLE:</strong> ${escapeEmailHtml(params.eventOrRole)}</div>
          <div><strong style="color:#94A3B8;font-family:monospace;">CATEGORY:</strong> ${escapeEmailHtml(params.type)}</div>
          <div><strong style="color:#94A3B8;font-family:monospace;">ISSUED DATE:</strong> ${escapeEmailHtml(params.issueDate)}</div>
          <div><strong style="color:#94A3B8;font-family:monospace;">ISSUER AUTHORITY:</strong> ${escapeEmailHtml(params.issuerAuthority)}</div>
        </div>

        <div style="margin:24px 0;">
          <a href="${linkedInUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:12px 22px;background:#0A66C2;color:#FFFFFF;font-weight:bold;font-size:13px;text-decoration:none;border-radius:8px;margin-right:10px;margin-bottom:8px;">
            Add to LinkedIn
          </a>
          <a href="${verifyUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:12px 22px;background:#10B981;color:#0A0D14;font-weight:bold;font-size:13px;text-decoration:none;border-radius:8px;margin-bottom:8px;">
            Open Verification Seal
          </a>
        </div>

        <div style="font-size:12px;color:#94A3B8;line-height:1.7;">
          Public Verification URL: <a href="${verifyUrl}" style="color:#00F0FF;">${verifyUrl}</a>
        </div>
        ${renderEmailFooter(true)}
      </div>
    `,
  });
}
