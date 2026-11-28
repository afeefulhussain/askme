import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import {
  canAccessAdmin,
  canApproveEventsAndContent,
  canWriteBlogs,
  getServerSession,
} from "@/lib/auth";
import {
  appendAuditLog,
  createBlogDraft,
  getMemberByUsername,
  moderateBlogRecord,
  queryBlogs,
} from "@/lib/db";
import { blogCreateSchema, blogModerationSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession();
    const scope = req.nextUrl.searchParams.get("scope");

    const all = await queryBlogs({ includeUnapproved: true, page: 1, limit: 50 });

    if (scope === "mine" && session) {
      return NextResponse.json({
        blogs: all.items.filter(
          (b) => b.author.username === session.username
        ),
      });
    }

    if (scope === "all" && session && canAccessAdmin(session.rbacRole)) {
      return NextResponse.json({ blogs: all.items });
    }

    return NextResponse.json({
      blogs: all.items.filter((b) => b.status === "Published"),
    });
  } catch (err) {
    return handleApiError(err, "Failed to query research articles.");
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession();
    if (!session || !canWriteBlogs(session.rbacRole)) {
      return NextResponse.json(
        { error: "Access Denied: Only approved AXON members may author articles." },
        { status: 403 }
      );
    }

    const member = await getMemberByUsername(session.username);
    if (!member) {
      return NextResponse.json(
        { error: "Author profile not found." },
        { status: 404 }
      );
    }

    const raw = await req.json();
    const parsed = blogCreateSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Title, summary, and article content are required.",
        },
        { status: 400 }
      );
    }

    const blog = await createBlogDraft(member, {
      title: parsed.data.title,
      summary: parsed.data.summary,
      content: parsed.data.content,
      tags: parsed.data.tags || ["Engineering", "AXON"],
    });

    await appendAuditLog(
      session.name,
      session.rbacRole,
      "BLOG_SUBMITTED",
      `${blog.title} (${blog.status})`
    );

    return NextResponse.json({ blog }, { status: 201 });
  } catch (err) {
    return handleApiError(err, "Failed to submit research blog.");
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const session = await getServerSession();
    if (!session || !canApproveEventsAndContent(session.rbacRole)) {
      return NextResponse.json(
        {
          error:
            "Access Denied: Only the Super Admin may approve or reject blog articles.",
        },
        { status: 403 }
      );
    }

    const raw = await req.json();
    const parsed = blogModerationSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Article ID and valid status are required.",
        },
        { status: 400 }
      );
    }

    const updated = await moderateBlogRecord(
      parsed.data.id,
      parsed.data.status,
      session.name,
      session.rbacRole
    );
    if (!updated) {
      return NextResponse.json({ error: "Article not found." }, { status: 404 });
    }
    return NextResponse.json({ blog: updated });
  } catch (err) {
    return handleApiError(err, "Failed to moderate article.");
  }
}
