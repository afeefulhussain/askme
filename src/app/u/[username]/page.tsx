import { permanentRedirect } from "next/navigation";

interface PageProps {
  params: Promise<{
    username: string;
  }>;
}

export default async function LegacyMemberPortfolioRedirect({
  params,
}: PageProps) {
  const { username } = await params;
  permanentRedirect(`/portfolio/${encodeURIComponent(username)}`);
}
