import React from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getEndorsements, getMemberByUsername, queryProjects } from "@/lib/db";
import { sanitizePublicMember } from "@/lib/rbac";
import {
  DEMO_PORTFOLIO_PROFILE,
  toMemberPortfolioProfile,
} from "@/lib/portfolio";
import PortfolioProfileClient from "@/components/PortfolioProfileClient";

export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{
    slug: string;
  }>;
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

  const member = await getMemberByUsername(slug).catch(() => null);
  if (!member || member.rbacRole === "PENDING_APPLICANT" || !member.isPublic) {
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

  const memberRaw = await getMemberByUsername(slug).catch(() => null);

  if (
    !memberRaw ||
    memberRaw.rbacRole === "PENDING_APPLICANT" ||
    !memberRaw.isPublic
  ) {
    notFound();
  }

  const safeMember = sanitizePublicMember(memberRaw);

  const [projectsRes, memberEndorsements] = await Promise.all([
    queryProjects({
      includeUnapproved: false,
      username: safeMember.username,
      limit: 20,
    }).catch(() => ({ items: [] })),
    getEndorsements(safeMember.username).catch(() => []),
  ]);

  const profile = toMemberPortfolioProfile(
    {
      ...memberRaw,
      ...safeMember,
      reportsTo: undefined,
      supervisedWings: [],
      portalResponsibilities: undefined,
      passwordHash: undefined,
    },
    projectsRes.items,
    memberEndorsements
  );

  return <PortfolioProfileClient profile={profile} />;
}
