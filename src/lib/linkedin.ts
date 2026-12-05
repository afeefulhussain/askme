import type { VerifiedCertificate } from "@/lib/types";

export interface LinkedInCertificationParams {
  name: string;
  issueYear?: number;
  issueMonth?: number;
  certId: string;
  certUrl?: string;
}

const DEFAULT_VERIFY_ORIGIN = "https://askme.pk";

/**
 * Extracts integer year and 1-based month from an ISO date string (YYYY-MM-DD or YYYY-MM).
 */
export function parseIssueDateParts(issueDate?: string): {
  issueYear?: number;
  issueMonth?: number;
} {
  const clean = (issueDate || "").trim();
  const match = clean.match(/^(\d{4})(?:-(\d{1,2}))?/);
  if (!match) return {};
  const year = Number(match[1]);
  const month = match[2] ? Number(match[2]) : undefined;
  return {
    issueYear: Number.isInteger(year) && year >= 2000 && year <= 2100 ? year : undefined,
    issueMonth:
      month && Number.isInteger(month) && month >= 1 && month <= 12
        ? month
        : undefined,
  };
}

/**
 * Builds LinkedIn's official 1-click "Add to Profile -> Licenses & Certifications" deep-link URL.
 */
export function buildLinkedInCertificationUrl({
  name,
  issueYear,
  issueMonth,
  certId,
  certUrl,
}: LinkedInCertificationParams): string {
  const cleanCode = certId.trim();
  const resolvedVerifyUrl =
    certUrl?.trim() ||
    `${DEFAULT_VERIFY_ORIGIN}/verify?code=${encodeURIComponent(cleanCode)}`;

  const params = new URLSearchParams({
    startTask: "CERTIFICATION_NAME",
    name: name.trim() || "AXON Verified Credential",
    organizationName: "AXON",
    certId: cleanCode,
    certUrl: resolvedVerifyUrl,
  });

  if (issueYear) {
    params.set("issueYear", String(issueYear));
  }
  if (issueMonth) {
    params.set("issueMonth", String(issueMonth));
  }

  return `https://www.linkedin.com/profile/add?${params.toString()}`;
}

export function buildLinkedInUrlFromCertificate(
  cert: Pick<VerifiedCertificate, "certCode" | "eventOrRole" | "issueDate">,
  origin = DEFAULT_VERIFY_ORIGIN
): string {
  const { issueYear, issueMonth } = parseIssueDateParts(cert.issueDate);
  const baseOrigin = origin.replace(/\/+$/, "");
  return buildLinkedInCertificationUrl({
    name: cert.eventOrRole,
    issueYear,
    issueMonth,
    certId: cert.certCode,
    certUrl: `${baseOrigin}/verify?code=${encodeURIComponent(cert.certCode)}`,
  });
}
