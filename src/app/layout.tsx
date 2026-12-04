import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import SiteShell from "@/components/SiteShell";
import ThemeProvider from "@/components/ThemeProvider";
import { EVENTS, WINGS } from "@/data/axonData";
import { getAllWings, getUpcomingPublishedEvents } from "@/lib/db";
import { isSupabaseConfigured } from "@/lib/supabase";

const inter = localFont({
  src: "./fonts/inter-latin.woff2",
  weight: "100 900",
  style: "normal",
  variable: "--font-inter",
  display: "swap",
});

const lora = localFont({
  src: [
    { path: "./fonts/lora-latin.woff2", weight: "400 700", style: "normal" },
    {
      path: "./fonts/lora-italic-latin.woff2",
      weight: "400 700",
      style: "italic",
    },
  ],
  variable: "--font-serif",
  display: "swap",
});

const jetbrainsMono = localFont({
  src: "./fonts/jetbrains-mono-latin.woff2",
  weight: "100 800",
  style: "normal",
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL("https://askme.pk"),
  title: {
    default: "AXON — Together We Transmit | Independent Tech & Leadership Organization",
    template: "%s | AXON",
  },
  description:
    "AXON — Together We Transmit. An independent technology, innovation, and leadership umbrella organization originating at IMAC, UET Lahore, uniting 11 specialized wings and student chapters across Pakistan.",
  keywords: [
    "AXON Organization",
    "Together We Transmit",
    "askme.pk",
    "AXON Pakistan",
    "AXON Events",
    "IMAC UET Lahore",
    "student tech webinars",
    "AI/CS community Lahore",
    "university tech organizations Pakistan",
  ],
  icons: {
    icon: [
      { url: "/assets/axon-mark.svg", type: "image/svg+xml" },
      { url: "/favicon.ico", sizes: "any" },
      { url: "/favicon.png", type: "image/png" },
    ],
    apple: "/apple-touch-icon.png",
  },
  alternates: {
    canonical: "https://askme.pk/",
  },
  authors: [{ name: "AXON Executive Council" }],
  openGraph: {
    type: "website",
    locale: "en_US",
    url: "https://askme.pk/",
    siteName: "AXON Umbrella Organization",
    title: "AXON — Together We Transmit | Independent Tech & Leadership Organization",
    description:
      "Together We Transmit. Empowering the next generation of tech builders through workshops, events, and 11 collaborative technical & operational wings.",
    images: [
      {
        url: "/assets/og-cover.png",
        width: 1200,
        height: 630,
        alt: "AXON — Together We Transmit Official Network Banner",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "AXON — Together We Transmit | Independent Tech & Leadership Organization",
    description:
      "Together We Transmit. Empowering student builders through 11 technical and operational wings at IMAC, UET Lahore.",
    images: ["/assets/og-cover.png"],
  },
  robots: {
    index: true,
    follow: true,
  },
};

const jsonLdOrg = {
  "@context": "https://schema.org",
  "@type": "Organization",
  name: "AXON",
  slogan: "Together We Transmit.",
  url: "https://askme.pk",
  logo: "https://askme.pk/assets/axon-logo-white.png",
  sameAs: [
    "https://linkedin.com/company/axon-org",
    "https://instagram.com/axon.org",
    "https://github.com/axon-org",
  ],
  contactPoint: {
    "@type": "ContactPoint",
    email: "axon@askme.pk",
    contactType: "Administrative",
  },
  foundingLocation: {
    "@type": "Place",
    name: "IMAC, University of Engineering & Technology (UET) Lahore",
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [dbEvents, dbWings] = await Promise.all([
    getUpcomingPublishedEvents().catch(() => []),
    getAllWings(false).catch(() => WINGS),
  ]);
  const sourceEvents =
    dbEvents.length > 0 || isSupabaseConfigured()
      ? dbEvents
      : EVENTS.filter(
          (e) => e.status === "Registrations Open" || e.status === "Scheduled"
        );

  const upcomingEvents = sourceEvents.map((e) => ({
    slug: e.slug,
    title: e.title,
    date: e.date,
    location: e.location,
    status: e.status,
  }));

  const footerWings = (dbWings.length > 0 ? dbWings : WINGS).map((w) => ({
    id: w.id,
    slug: w.slug,
    name: w.name,
    code: w.code,
  }));

  return (
    <html
      lang="en"
      className={`${inter.variable} ${lora.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <meta name="color-scheme" content="light dark" />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLdOrg) }}
        />
      </head>
      <body className="min-h-screen flex flex-col bg-void text-ink font-sans selection:bg-cyan-axon selection:text-white dark:selection:text-[#07090E] antialiased">
        <ThemeProvider>
          <SiteShell upcomingEvents={upcomingEvents} wings={footerWings}>
            {children}
          </SiteShell>
        </ThemeProvider>
      </body>
    </html>
  );
}
