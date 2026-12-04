import { MetadataRoute } from "next";
import { WINGS } from "@/data/axonData";
import {
  getAllWings,
  getPublicMembers,
  queryBlogs,
  queryEvents,
  queryProjects,
} from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = "https://askme.pk";

  const [eventsRes, blogsRes, projectsRes, members, wings] = await Promise.all([
    queryEvents({ includeUnapproved: false, page: 1, limit: 50 }).catch(() => ({
      items: [],
    })),
    queryBlogs({ includeUnapproved: false, page: 1, limit: 50 }).catch(() => ({
      items: [],
    })),
    queryProjects({ includeUnapproved: false, page: 1, limit: 50 }).catch(
      () => ({ items: [] })
    ),
    getPublicMembers().catch(() => []),
    getAllWings(false).catch(() => WINGS),
  ]);

  const staticRoutes = [
    "",
    "/about",
    "/wings",
    "/events",
    "/projects",
    "/blogs",
    "/talent",
    "/join",
    "/contact",
    "/verify",
  ].map((route) => ({
    url: `${baseUrl}${route}`,
    lastModified: new Date(),
    changeFrequency: "weekly" as const,
    priority: route === "" ? 1.0 : 0.8,
  }));

  const wingRoutes = wings.map((w) => ({
    url: `${baseUrl}/wings/${w.slug}`,
    lastModified: new Date(),
    changeFrequency: "monthly" as const,
    priority: 0.75,
  }));

  const eventRoutes = eventsRes.items.map((e) => ({
    url: `${baseUrl}/events/${e.slug}`,
    lastModified: new Date(e.date),
    changeFrequency: "weekly" as const,
    priority: 0.7,
  }));

  const blogRoutes = blogsRes.items.map((b) => ({
    url: `${baseUrl}/blogs/${b.slug}`,
    lastModified: new Date(b.publishedAt),
    changeFrequency: "monthly" as const,
    priority: 0.7,
  }));

  const projectRoutes = projectsRes.items.map((p) => ({
    url: `${baseUrl}/projects/${p.slug}`,
    lastModified: new Date(),
    changeFrequency: "weekly" as const,
    priority: 0.6,
  }));

  const memberRoutes = members.map((m) => ({
    url: `${baseUrl}/portfolio/${m.username}`,
    lastModified: new Date(),
    changeFrequency: "weekly" as const,
    priority: 0.8,
  }));

  return [
    ...staticRoutes,
    ...wingRoutes,
    ...eventRoutes,
    ...blogRoutes,
    ...projectRoutes,
    ...memberRoutes,
  ];
}
