import { NextResponse } from "next/server";
import { DatabaseNotConfiguredError } from "@/lib/db";
import type { RateLimitResult } from "@/lib/rateLimit";

/**
 * Unified API error responder mapping PostgreSQL/storage unavailability to HTTP 503
 * rather than masking backend outages as validation errors.
 */
export function handleApiError(err: unknown, fallbackMessage: string) {
  if (err instanceof DatabaseNotConfiguredError) {
    return NextResponse.json(
      {
        error: err.message,
        code: "BACKEND_NOT_CONFIGURED",
      },
      { status: 503 }
    );
  }

  return NextResponse.json(
    {
      error: err instanceof Error && err.message ? err.message : fallbackMessage,
    },
    { status: 400 }
  );
}

/**
 * Standard HTTP 429 rate-limit response with Retry-After header.
 */
export function rateLimitedResponse(rate: RateLimitResult) {
  const retryAfter = Math.max(1, Math.ceil((rate.resetAt - Date.now()) / 1000));
  return NextResponse.json(
    {
      error: `Too many requests. Please wait ${retryAfter}s before trying again.`,
    },
    {
      status: 429,
      headers: {
        "Retry-After": String(retryAfter),
        "X-RateLimit-Remaining": "0",
      },
    }
  );
}
