import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/apiResponse";
import {
  canManageProjects,
  canSubmitProjects,
  isSuperAdmin,
} from "@/lib/auth";
import {
  appendAuditLog,
  createProjectRecord,
  getMemberByUsername,
  moderateProjectRecord,
  paginateItems,
  queryProjects,
} from "@/lib/db";
import { fetchGitHubRepoMetadata } from "@/lib/github";
import { getAuthenticatedContext } from "@/lib/sessionContext";
import { projectCreateSchema, projectModerationSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const ctx = await getAuthenticatedContext();
    const session = ctx?.session || null;
    const params = req.nextUrl.searchParams;
    const scope = params.get("scope");
    const q = params.get("q") || "";
    const wing = params.get("wing") || "all";
    const page = Number(params.get("page") || "1") || 1;
    const limit = Number(params.get("limit") || "12") || 12;

    if (scope === "mine" && session) {
      const mine = await queryProjects({
        includeUnapproved: true,
        username: session.username,
        page: 1,
        limit: 50,
      });
      return NextResponse.json({ projects: mine.items });
    }

    if (scope === "all") {
      if (!ctx || !canManageProjects(ctx.member.rbacRole, ctx.permissions)) {
        return NextResponse.json(
          {
            error:
              "Forbidden: Project management permission is required to view all submitted projects.",
          },
          { status: 403 }
        );
      }
      const all = await queryProjects({
        q,
        includeUnapproved: true,
        page: 1,
        limit: 50,
      });
      const list =
        isSuperAdmin(ctx.member.rbacRole) ||
        ctx.member.rbacRole === "ADVISOR" ||
        ctx.permissions.can_manage_projects ||
        ctx.permissions.can_moderate_content
          ? all.items
          : ctx.member.rbacRole === "CORE_LEAD"
          ? all.items.filter((p) => ctx.member.supervisedWings.includes(p.wingId))
          : all.items.filter((p) => p.wingId === ctx.member.wingId);

      const paged = paginateItems(list, page, limit);
      return NextResponse.json({
        projects: paged.items,
        total: paged.total,
        page: paged.page,
        totalPages: paged.totalPages,
      });
    }

    const paged = await queryProjects({
      q,
      wing,
      includeUnapproved: false,
      page,
      limit,
    });

    return NextResponse.json({
      projects: paged.items,
      total: paged.total,
      page: paged.page,
      totalPages: paged.totalPages,
    });
  } catch (err) {
    return handleApiError(err, "Failed to query projects.");
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await getAuthenticatedContext();
    if (!ctx || !canSubmitProjects(ctx.member.rbacRole)) {
      return NextResponse.json(
        {
          error:
            "Access Denied: Only authenticated, approved AXON members may submit projects.",
        },
        { status: 403 }
      );
    }
    const session = ctx.session;

    const member = await getMemberByUsername(session.username);
    if (!member) {
      return NextResponse.json(
        { error: "Member profile not found." },
        { status: 404 }
      );
    }

    const raw = await req.json();
    const parsed = projectCreateSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "GitHub repository URL is required.",
        },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const synced = await fetchGitHubRepoMetadata(d.githubRepo);
    if (!synced) {
      return NextResponse.json(
        {
          error:
            "Invalid GitHub repository URL. Format: https://github.com/owner/repo",
        },
        { status: 400 }
      );
    }

    const project = await createProjectRecord(member, {
      title: d.title || `${synced.title}: ${synced.description.slice(0, 60)}`,
      summary: d.summary || synced.description,
      architecture:
        d.architecture ||
        `Repository ${synced.fullName} synced from GitHub (${synced.primaryLanguage}, ${synced.stars} stars).`,
      githubRepo: synced.htmlUrl,
      liveDemoUrl: d.liveDemoUrl || synced.homepage || undefined,
      coverImage: d.coverImage || undefined,
      techStack:
        d.techStack && d.techStack.length > 0 ? d.techStack : synced.languages,
      stars: synced.stars,
      forks: synced.forks,
      primaryLanguage: synced.primaryLanguage,
      wingId: d.wingId || member.wingId,
    });

    await appendAuditLog(
      session.name,
      session.rbacRole,
      "PROJECT_SUBMITTED",
      `${project.title} (${project.status})`
    );

    return NextResponse.json({ project, synced }, { status: 201 });
  } catch (err) {
    return handleApiError(err, "Failed to submit project for review.");
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const ctx = await getAuthenticatedContext();
    if (
      !ctx ||
      !canManageProjects(ctx.member.rbacRole, ctx.permissions)
    ) {
      return NextResponse.json(
        {
          error:
            "Access Denied: Project management permission is required to approve or reject submitted projects.",
        },
        { status: 403 }
      );
    }

    const raw = await req.json();
    const parsed = projectModerationSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Project ID and valid moderation status are required.",
        },
        { status: 400 }
      );
    }

    const updated = await moderateProjectRecord(
      parsed.data.id,
      parsed.data.status,
      ctx.member.name,
      ctx.member.rbacRole
    );
    if (!updated) {
      return NextResponse.json({ error: "Project not found." }, { status: 404 });
    }
    return NextResponse.json({ project: updated });
  } catch (err) {
    return handleApiError(err, "Failed to moderate project.");
  }
}
