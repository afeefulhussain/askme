import { NextRequest, NextResponse } from "next/server";
import { canAccessDashboard, getServerSession } from "@/lib/auth";
import { tryGetCloudflareContext } from "@/lib/cloudflare";
import { getClientIp, checkRateLimit } from "@/lib/rateLimit";
import { getSupabaseAdmin } from "@/lib/supabase";

export const dynamic = "force-dynamic";

const ALLOWED_BUCKETS = new Set([
  "avatars",
  "project-covers",
  "resumes",
  "event-posters",
  "event-galleries",
  "onboarding-avatars",
]);
const IMAGE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
]);
const RESUME_TYPES = new Set(["application/pdf"]);
const MAX_BYTES = 5 * 1024 * 1024; // 5 MB

function getSafeExtension(mimeType: string, originalName: string): string {
  if (mimeType === "image/png") return ".png";
  if (mimeType === "image/jpeg") return ".jpg";
  if (mimeType === "image/webp") return ".webp";
  if (mimeType === "application/pdf") return ".pdf";
  const match = originalName.toLowerCase().match(/\.[a-z0-9]+$/);
  const ext = match?.[0] || "";
  return [".png", ".jpg", ".jpeg", ".webp", ".pdf"].includes(ext)
    ? ext
    : ".bin";
}

export async function POST(req: NextRequest) {
  const ip = getClientIp(req.headers);
  const rl = await checkRateLimit(`upload:${ip}`, 20, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many file uploads. Please wait a minute and try again." },
      { status: 429 }
    );
  }

  const session = await getServerSession();

  try {
    const formData = await req.formData();
    const bucket = String(formData.get("bucket") || "avatars");
    const file = formData.get("file");

    if (!ALLOWED_BUCKETS.has(bucket)) {
      return NextResponse.json(
        { error: "Unsupported storage bucket." },
        { status: 400 }
      );
    }

    const isPublicOnboarding = bucket === "onboarding-avatars";
    if (!isPublicOnboarding && (!session || !canAccessDashboard(session.rbacRole))) {
      return NextResponse.json(
        {
          error:
            "Access Denied: Only approved AXON members may upload media or resumes.",
        },
        { status: 403 }
      );
    }

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "File payload is required." },
        { status: 400 }
      );
    }

    const maxAllowed = isPublicOnboarding ? 2 * 1024 * 1024 : MAX_BYTES;
    if (file.size <= 0 || file.size > maxAllowed) {
      return NextResponse.json(
        {
          error: isPublicOnboarding
            ? "Profile photo must be between 1 byte and 2 MB."
            : "File size must be between 1 byte and 5 MB.",
        },
        { status: 400 }
      );
    }

    const validMime =
      bucket === "resumes"
        ? RESUME_TYPES.has(file.type)
        : isPublicOnboarding
        ? file.type === "image/png" ||
          file.type === "image/jpeg" ||
          file.type === "image/webp"
        : IMAGE_TYPES.has(file.type);
    if (!validMime) {
      return NextResponse.json(
        {
          error:
            bucket === "resumes"
              ? "Resumes must be PDF files."
              : "Images must be PNG, JPEG, or WebP.",
        },
        { status: 400 }
      );
    }

    const ownerPrefix = session?.username || "applicant";
    const ext = getSafeExtension(file.type, file.name);
    const rand = Math.random().toString(36).slice(2, 6);
    const filename = `${ownerPrefix}-${Date.now()}-${rand}${ext}`;
    const storagePath = `${ownerPrefix}/${filename}`;
    const buffer = await file.arrayBuffer();

    // 1. Prefer Supabase Storage when configured
    const sb = getSupabaseAdmin();
    if (sb) {
      const { error } = await sb.storage
        .from(bucket)
        .upload(storagePath, buffer, {
          contentType: file.type,
          upsert: true,
        });

      if (!error) {
        const { data } = sb.storage.from(bucket).getPublicUrl(storagePath);
        return NextResponse.json(
          { url: data.publicUrl, bucket, storage: "supabase" },
          { status: 201 }
        );
      }

      if (bucket === "event-galleries") {
        const fallbackPath = `galleries/${storagePath}`;
        const { error: fallbackErr } = await sb.storage
          .from("event-posters")
          .upload(fallbackPath, buffer, {
            contentType: file.type,
            upsert: true,
          });
        if (!fallbackErr) {
          const { data } = sb.storage
            .from("event-posters")
            .getPublicUrl(fallbackPath);
          return NextResponse.json(
            { url: data.publicUrl, bucket: "event-posters", storage: "supabase" },
            { status: 201 }
          );
        }
      }
      console.error("[AXON SUPABASE STORAGE ERROR]", error.message);
    }

    // 2. Fallback to Cloudflare R2 Bucket binding (AXON_MEDIA) when bound in wrangler.jsonc
    const cf = tryGetCloudflareContext();
    if (cf?.env?.AXON_MEDIA) {
      const r2Key = `${bucket}/${storagePath}`;
      await cf.env.AXON_MEDIA.put(r2Key, buffer, {
        httpMetadata: { contentType: file.type },
      });
      const cdnBase = process.env.AXON_MEDIA_PUBLIC_URL?.replace(/\/+$/, "");
      const url = cdnBase ? `${cdnBase}/${r2Key}` : `/api/media/${r2Key}`;
      return NextResponse.json(
        { url, bucket, storage: "cloudflare-r2" },
        { status: 201 }
      );
    }

    return NextResponse.json(
      {
        error:
          "Object storage is not configured. Set Supabase Storage credentials (NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY) or bind AXON_MEDIA R2 bucket.",
      },
      { status: 503 }
    );
  } catch {
    return NextResponse.json(
      { error: "Failed to process file upload." },
      { status: 400 }
    );
  }
}
