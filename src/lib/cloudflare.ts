import { getCloudflareContext } from "@opennextjs/cloudflare";

export interface AxonCfEnv {
  AXON_MEDIA?: {
    put: (
      key: string,
      value: ArrayBuffer | ArrayBufferView,
      options?: { httpMetadata?: { contentType?: string } }
    ) => Promise<unknown>;
    get: (key: string) => Promise<{
      body: ReadableStream | null;
      httpMetadata?: { contentType?: string };
      size?: number;
    } | null>;
  };
}

/**
 * Safely retrieves the Cloudflare Workers context when executing inside OpenNext/Workers.
 * Returns null cleanly during `next dev`, Node `next start`, or static build steps.
 */
export function tryGetCloudflareContext(): {
  env: AxonCfEnv;
  ctx: { waitUntil: (p: Promise<unknown>) => void };
} | null {
  try {
    const context = getCloudflareContext();
    if (!context) return null;
    return context as unknown as {
      env: AxonCfEnv;
      ctx: { waitUntil: (p: Promise<unknown>) => void };
    };
  } catch {
    return null;
  }
}

/**
 * Keeps background promises alive on Cloudflare Workers via `ctx.waitUntil(...)`.
 * In Node runtimes outside Workers, executes asynchronously without blocking response.
 */
export function runInBackground(promise: Promise<unknown>): void {
  const cf = tryGetCloudflareContext();
  if (cf?.ctx?.waitUntil) {
    cf.ctx.waitUntil(
      promise.catch((err) => {
        console.error("[AXON BACKGROUND TASK ERROR]", err);
      })
    );
    return;
  }
  void promise.catch((err) => {
    console.error("[AXON BACKGROUND TASK ERROR]", err);
  });
}
