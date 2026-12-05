import crypto from "crypto";
import { cookies } from "next/headers";
import type { SessionUser } from "@/lib/types";

export {
  canAccessDashboard,
  canSubmitProjects,
  canSubmitBlogs,
  canAccessAdmin,
  canOpenAdminWorkspace,
  isSuperAdmin,
  canResetPasswords,
  canApproveApplications,
  canOpenInterviewDesk,
  canCreateEventProposal,
  canManageEvents,
  canManageBlogs,
  canManageProjects,
  canApproveEventsAndContent,
  canUploadCertificateCsv,
  canViewFinanceAndAudit,
  canModifyFinanceLedger,
  resolveFeaturePermissions,
  getDefaultFeaturePermissions,
  normalizeTaskStatus,
  sanitizePublicMember,
  sanitizeSessionMember,
  formatRbacLabel,
} from "@/lib/rbac";

const SESSION_COOKIE_NAME = "axon_session";

function getSecret(): string {
  const configured = process.env.AXON_SESSION_SECRET?.replace(/[\r\n\t]/g, "").trim();
  if (configured && configured.length >= 16) {
    return configured;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "AXON_SESSION_SECRET environment variable (minimum 16 characters) is required in production."
    );
  }
  return "axon-imac-uet-lahore-dev-secret-only";
}

export function hashPassword(plainPassword: string, customSalt?: string): string {
  const salt = customSalt || crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(plainPassword, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(
  plainPassword: string,
  storedHash?: string
): boolean {
  if (!storedHash || !storedHash.includes(":")) return false;
  const [salt, expectedHex] = storedHash.split(":");
  if (!salt || !expectedHex) return false;

  try {
    const derived = crypto.scryptSync(plainPassword, salt, 64);
    const expected = Buffer.from(expectedHex, "hex");
    return (
      derived.length === expected.length &&
      crypto.timingSafeEqual(derived, expected)
    );
  } catch {
    return false;
  }
}

/**
 * Deterministic unique initial credential derived from name + memberId.
 * All 29 council/directorate members receive an @askme.pk ID + unique initial password.
 * Only SUPER_ADMIN can reset or rotate any user's password after seeding.
 */
export function deriveInitialPassword(
  username: string,
  memberId: string
): string {
  const cleanName = username
    .replace(/[^a-zA-Z0-9]/g, "")
    .slice(0, 12);
  const capped =
    cleanName.charAt(0).toUpperCase() + cleanName.slice(1).toLowerCase();
  const suffix = memberId.split("-").pop() || "2026";
  return `Axon!${capped}#${suffix}`;
}

export function generateSixDigitOtp(): string {
  return String(crypto.randomInt(100000, 999999));
}

export function hashOtp(email: string, code: string): string {
  return crypto
    .createHmac("sha256", getSecret())
    .update(`${email.trim().toLowerCase()}:${code.trim()}`)
    .digest("hex");
}

export const generateOtpCode = generateSixDigitOtp;
export const hashOtpCode = hashOtp;
export { canWriteBlogs, canEndorseMembers } from "@/lib/rbac";

export function verifyOtpHash(
  email: string,
  code: string,
  expectedHash: string
): boolean {
  const actual = Buffer.from(hashOtp(email, code));
  const expected = Buffer.from(expectedHash);
  return (
    actual.length === expected.length && crypto.timingSafeEqual(actual, expected)
  );
}

type SignedSessionPayload = SessionUser & { exp: number };

export function signSession(user: SessionUser): string {
  const exp = Date.now() + SESSION_COOKIE_OPTIONS.maxAge * 1000;
  const signedPayload: SignedSessionPayload = { ...user, exp };
  const payload = Buffer.from(JSON.stringify(signedPayload), "utf8").toString(
    "base64url"
  );
  const sig = crypto
    .createHmac("sha256", getSecret())
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

export function verifySessionToken(
  token: string | undefined
): SessionUser | null {
  if (!token || !token.includes(".")) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;

  const expectedSig = crypto
    .createHmac("sha256", getSecret())
    .update(payload)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (
    sigBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(sigBuf, expectedBuf)
  ) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8")
    ) as Partial<SignedSessionPayload>;
    if (!parsed.username || !parsed.rbacRole) return null;
    if (typeof parsed.exp !== "number" || Date.now() > parsed.exp) {
      return null;
    }
    const { exp: _exp, ...sessionUser } = parsed;
    void _exp;
    return sessionUser as SessionUser;
  } catch {
    return null;
  }
}

export async function getServerSession(): Promise<SessionUser | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    return verifySessionToken(token);
  } catch {
    return null;
  }
}

export const SESSION_COOKIE_OPTIONS = {
  name: SESSION_COOKIE_NAME,
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge: 60 * 60 * 24 * 7,
};
