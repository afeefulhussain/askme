import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import { canEndorseMembers, getServerSession } from "@/lib/auth";
import {
  addDirectorEndorsement,
  appendAuditLog,
  getEndorsements,
  getMemberByUsername,
} from "@/lib/db";
import { endorsementSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const username = req.nextUrl.searchParams.get("username") || undefined;
    const list = await getEndorsements(username);
    return NextResponse.json({ endorsements: list });
  } catch (err) {
    return handleApiError(err, "Failed to query endorsements.");
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession();
    if (!session || !canEndorseMembers(session.rbacRole)) {
      return NextResponse.json(
        {
          error:
            "Unauthorized: Wing Directors, Co-Directors, Core Leads, Advisor, or Super Admin required.",
        },
        { status: 403 }
      );
    }

    const raw = await req.json();
    const parsed = endorsementSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Recipient, badge title, and technical note are required.",
        },
        { status: 400 }
      );
    }

    const recipient = await getMemberByUsername(parsed.data.recipientUsername);
    if (!recipient) {
      return NextResponse.json(
        { error: "Target AXON member does not exist." },
        { status: 404 }
      );
    }

    const endorsement = await addDirectorEndorsement({
      recipientUsername: recipient.username,
      directorName: session.name,
      directorRole: session.rbacRole,
      wingId: session.wingId,
      badgeTitle: parsed.data.badgeTitle,
      note: parsed.data.note,
    });

    await appendAuditLog(
      session.name,
      session.rbacRole,
      "ENDORSEMENT_GRANTED",
      `${endorsement.badgeTitle} -> @${recipient.username}`
    );

    return NextResponse.json({ endorsement }, { status: 201 });
  } catch (err) {
    return handleApiError(err, "Failed to submit endorsement.");
  }
}
