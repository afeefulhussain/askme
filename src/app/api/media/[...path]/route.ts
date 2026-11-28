import { NextRequest, NextResponse } from "next/server";
import { tryGetCloudflareContext } from "@/lib/cloudflare";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  const { path } = await context.params;
  const key = path.join("/");
  if (!key || key.includes("..")) {
    return NextResponse.json({ error: "Invalid media key." }, { status: 400 });
  }

  const cf = tryGetCloudflareContext();
  if (!cf?.env?.AXON_MEDIA) {
    return NextResponse.json(
      { error: "R2 media binding unavailable." },
      { status: 404 }
    );
  }

  const obj = await cf.env.AXON_MEDIA.get(key);
  if (!obj || !obj.body) {
    return NextResponse.json({ error: "Object not found." }, { status: 404 });
  }

  return new NextResponse(obj.body, {
    status: 200,
    headers: {
      "Content-Type":
        obj.httpMetadata?.contentType || "application/octet-stream",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
