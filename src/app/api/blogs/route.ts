import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import {
  canManageBlogs,
  canWriteBlogs,
} from "@/lib/auth";
import {
  appendAuditLog,
  createBlogDraft,
  getMemberByUsername,
  moderateBlogRecord,
  queryBlogs,
} from "@/lib/db";
import { getAuthenticatedContext } from "@/lib/sessionContext";
import { blogCreateSchema, blogModerationSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await getAuthenticatedContext();
    const session = ctx?.session || null;
    const scope = req.nextUrl.searchParams.get("scope");

    const all = await queryBlogs({ includeUnapproved: true, page: 1, limit: 50 });

    if (scope === "mine" && session) {
      return NextResponse.json({
        blogs: all.items.filter(
          (b) => b.author.username === session.username
        ),
      });
    }

    if (scope === "all") {
      if (!ctx || !canManageBlogs(ctx.member.rbacRole, ctx.permissions)) {
        return NextResponse.json(
          {
            error:
              "Forbidden: Blog management permission is required to view all blog submissions.",
          },
          { status: 403 }
        );
      }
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
    const ctx = await getAuthenticatedContext();
    if (!ctx || !canWriteBlogs(ctx.member.rbacRole)) {
      return NextResponse.json(
        { error: "Access Denied: Only approved AXON members may author articles." },
        { status: 403 }
      );
    }
    const session = ctx.session;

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
    const ctx = await getAuthenticatedContext();
    if (
      !ctx ||
      !canManageBlogs(ctx.member.rbacRole, ctx.permissions)
    ) {
      return NextResponse.json(
        {
          error:
            "Access Denied: Blog management permission is required to approve or reject articles.",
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
      ctx.member.name,
      ctx.member.rbacRole
    );
    if (!updated) {
      return NextResponse.json({ error: "Article not found." }, { status: 404 });
    }
    return NextResponse.json({ blog: updated });
  } catch (err) {
    return handleApiError(err, "Failed to moderate article.");
  }
}
