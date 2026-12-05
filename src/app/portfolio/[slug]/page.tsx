import React from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  CERTIFICATES_DATABASE,
  INITIAL_ENDORSEMENTS,
  MEMBERS_PORTFOLIOS,
  PROJECTS,
} from "@/data/axonData";
import {
  getEndorsements,
  getMemberByUsername,
  queryCertificates,
  queryProjects,
} from "@/lib/db";
import { sanitizePublicMember } from "@/lib/rbac";
import {
  DEMO_PORTFOLIO_PROFILE,
  toMemberPortfolioProfile,
} from "@/lib/portfolio";
import { isSupabaseConfigured } from "@/lib/supabase";
import type { AxonMember } from "@/lib/types";
import PortfolioProfileClient from "@/components/PortfolioProfileClient";

export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{
    slug: string;
  }>;
}

async function resolvePublicMember(slug: string): Promise<AxonMember | null> {
  if (isSupabaseConfigured()) {
    const dbMember = await getMemberByUsername(slug).catch(() => null);
    if (
      !dbMember ||
      dbMember.rbacRole === "PENDING_APPLICANT" ||
      dbMember.accountStatus === "removed" ||
      !dbMember.isPublic
    ) {
      return null;
    }
    return dbMember;
  }

  const staticMember = MEMBERS_PORTFOLIOS[slug] || null;
  if (
    !staticMember ||
    staticMember.rbacRole === "PENDING_APPLICANT" ||
    staticMember.accountStatus === "removed" ||
    !staticMember.isPublic
  ) {
    return null;
  }
  return staticMember;
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { slug: rawSlug } = await params;
  const slug = decodeURIComponent(rawSlug).toLowerCase();
  if (slug === "demo") {
    return {
      title: `${DEMO_PORTFOLIO_PROFILE.fullName} — Member Portfolio`,
      description: DEMO_PORTFOLIO_PROFILE.headline,
    };
  }

  const member = await resolvePublicMember(slug);
  if (!member) {
    return { title: "Member Portfolio" };
  }

  return {
    title: `${member.name} — ${member.wing} | AXON Portfolio`,
    description: member.headline,
  };
}

export default async function DynamicPortfolioPage({ params }: PageProps) {
  const { slug: rawSlug } = await params;
  const slug = decodeURIComponent(rawSlug).toLowerCase();

  if (slug === "demo") {
    return <PortfolioProfileClient profile={DEMO_PORTFOLIO_PROFILE} isDemo />;
  }

  const memberRaw = await resolvePublicMember(slug);
  if (!memberRaw) {
    notFound();
  }

  const safeMember = sanitizePublicMember(memberRaw);

  const [projectsItems, memberEndorsements, memberCertificates] =
    isSupabaseConfigured()
      ? await Promise.all([
          queryProjects({
            includeUnapproved: false,
            username: safeMember.username,
            limit: 20,
          })
            .then((res) => res.items)
            .catch(() => []),
          getEndorsements(safeMember.username).catch(() => []),
          queryCertificates({
            q: safeMember.memberId || safeMember.name,
            limit: 20,
          })
            .then((res) =>
              res.items.filter(
                (c) =>
                  c.status === "Active" &&
                  (c.memberId === safeMember.memberId ||
                    c.recipientName.toLowerCase() ===
                      safeMember.name.toLowerCase())
              )
            )
            .catch(() => []),
        ])
      : [
          PROJECTS.filter(
            (p) =>
              p.status === "Verified & Active" &&
              p.author.username.toLowerCase() ===
                safeMember.username.toLowerCase()
          ),
          INITIAL_ENDORSEMENTS.filter(
            (e) =>
              e.recipientUsername.toLowerCase() ===
              safeMember.username.toLowerCase()
          ),
          CERTIFICATES_DATABASE.filter(
            (c) =>
              c.status === "Active" &&
              (c.memberId === safeMember.memberId ||
                c.recipientName.toLowerCase() ===
                  safeMember.name.toLowerCase())
          ),
        ];

  const baseProfile = toMemberPortfolioProfile(
    {
      ...memberRaw,
      ...safeMember,
      reportsTo: undefined,
      supervisedWings: [],
      portalResponsibilities: undefined,
      passwordHash: undefined,
    },
    projectsItems,
    memberEndorsements
  );

  const profile = {
    ...baseProfile,
    certificates: memberCertificates.map((c) => ({
      certCode: c.certCode,
      eventOrRole: c.eventOrRole,
      issueDate: c.issueDate,
      type: c.type,
    })),
  };

  return <PortfolioProfileClient profile={profile} />;
}
