/** @type {import('next').NextConfig} */
function normalizeBuildSupabaseUrl(raw) {
  if (!raw || typeof raw !== "string") return undefined;
  const cleaned = raw
    .replace(/\\r|\\n|\\t/gi, "")
    .replace(/[\r\n\t\u200B-\u200D\uFEFF]/g, "")
    .trim()
    .replace(
      /^[\[\(\{"'`<\u201C\u201D\u2018\u2019\s]+|[\]\)\}"'`>\u201C\u201D\u2018\u2019\s]+$/g,
      ""
    );
  const match = cleaned.match(/https?:\/\/[a-zA-Z0-9.-]+(?::\d+)?/i);
  const candidate = match ? match[0] : cleaned;
  try {
    const parsed = new URL(candidate);
    if (
      (parsed.protocol === "https:" || parsed.protocol === "http:") &&
      parsed.hostname !== "supabase.com"
    ) {
      return parsed.origin;
    }
  } catch {
    // leave runtime fallback to handle completely invalid build env values
  }
  return undefined;
}

const cleanBuildSupabaseUrl = normalizeBuildSupabaseUrl(
  process.env.NEXT_PUBLIC_SUPABASE_URL
);
if (cleanBuildSupabaseUrl) {
  process.env.NEXT_PUBLIC_SUPABASE_URL = cleanBuildSupabaseUrl;
}

const nextConfig = {
  reactStrictMode: true,
  images: {
    unoptimized: true,
    formats: ["image/avif", "image/webp"],
    dangerouslyAllowSVG: true,
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**.supabase.co",
      },
      {
        protocol: "https",
        hostname: "askme.pk",
      },
    ],
  },
  async redirects() {
    return [
      {
        source: "/:path*",
        has: [{ type: "host", value: "www.askme.pk" }],
        destination: "https://askme.pk/:path*",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
