import { getSupabaseAdmin } from "@/lib/supabase";

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: number;
}

const memoryWindows = new Map<string, { count: number; resetAt: number }>();

/**
 * Sliding-window rate limiter backed persistently by PostgreSQL (`rate_limits` table)
 * across multi-isolate Cloudflare Workers, falling back to isolate memory if DB is unconfigured.
 */
export async function checkRateLimit(
  bucketKey: string,
  maxRequests: number,
  windowMs: number
): Promise<RateLimitResult> {
  const now = Date.now();
  const nextReset = now + windowMs;
  const sb = getSupabaseAdmin();

  if (sb) {
    try {
      const { data: existing } = await sb
        .from("rate_limits")
        .select("key,count,reset_at")
        .eq("key", bucketKey)
        .maybeSingle();

      if (!existing || Number(existing.reset_at) <= now) {
        await sb.from("rate_limits").upsert(
          { key: bucketKey, count: 1, reset_at: nextReset },
          { onConflict: "key" }
        );
        return {
          allowed: true,
          remaining: Math.max(0, maxRequests - 1),
          resetAt: nextReset,
        };
      }

      const currentCount = Number(existing.count) || 0;
      const existingReset = Number(existing.reset_at);
      if (currentCount >= maxRequests) {
        return { allowed: false, remaining: 0, resetAt: existingReset };
      }

      const nextCount = currentCount + 1;
      await sb
        .from("rate_limits")
        .update({ count: nextCount })
        .eq("key", bucketKey);

      return {
        allowed: true,
        remaining: Math.max(0, maxRequests - nextCount),
        resetAt: existingReset,
      };
    } catch {
      // Fall through safely to isolate window on transient table/network error
    }
  }

  const prev = memoryWindows.get(bucketKey);
  if (!prev || prev.resetAt <= now) {
    memoryWindows.set(bucketKey, { count: 1, resetAt: nextReset });
    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - 1),
      resetAt: nextReset,
    };
  }

  if (prev.count >= maxRequests) {
    return { allowed: false, remaining: 0, resetAt: prev.resetAt };
  }

  prev.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - prev.count),
    resetAt: prev.resetAt,
  };
}

export function getClientIp(headers: Headers): string {
  return (
    headers.get("cf-connecting-ip") ||
    headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    headers.get("x-real-ip") ||
    "unknown"
  );
}
