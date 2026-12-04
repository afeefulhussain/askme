import React from "react";
import Link from "next/link";
import { MapPin, Mail, ArrowUpRight } from "lucide-react";
import AxonMark from "@/components/AxonMark";
import { LinkedInIcon, InstagramIcon } from "@/components/BrandIcons";
import { AXON_ORG_METADATA, WINGS } from "@/data/axonData";

export interface FooterWingSummary {
  id: string;
  slug: string;
  name: string;
  code: string;
}

export default function Footer({
  wings = WINGS,
}: {
  wings?: FooterWingSummary[];
}) {
  const activeWings = wings.length > 0 ? wings : WINGS;
  return (
    <footer className="border-t border-void-border bg-void-500 text-ink-muted font-sans text-xs no-print">
      {/* Top Banner */}
      <div className="border-b border-void-border py-6 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-void-card border border-void-border flex items-center justify-center p-1">
              <AxonMark className="w-full h-full text-ink" />
            </div>
            <div>
              <div className="text-ink font-serif text-sm font-semibold tracking-wide">
                AXON — Together We Transmit.
              </div>
              <div className="text-[11px] text-ink-muted">
                Originating at IMAC, University of Engineering &amp; Technology
                (UET) Lahore · askme.pk
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-[11px] font-mono">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-circuit-green"></span>
              <span className="text-slate-700 dark:text-slate-300">
                {activeWings.length} DIRECTORATES OPERATIONAL
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Main Footer Sitemap Grid */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
        <div>
          <div className="text-ink font-semibold uppercase tracking-wider mb-3 text-[11px] border-b border-void-border pb-1.5">
            Institutional Base
          </div>
          <p className="text-ink-muted leading-relaxed text-xs mb-4">
            AXON is an independent technology, innovation, and leadership
            umbrella organization originating at IMAC, UET Lahore. We operate a
            multi-university network incubating specialized technical wings.
          </p>
          <div className="space-y-2 text-xs">
            <div className="flex items-start gap-2">
              <MapPin className="w-3.5 h-3.5 text-cyan-axon shrink-0 mt-0.5" />
              <span className="text-ink-muted">
                IMAC Complex, UET Lahore, Pakistan
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Mail className="w-3.5 h-3.5 text-cyan-axon shrink-0" />
              <a
                href={`mailto:${AXON_ORG_METADATA.email}`}
                className="text-slate-700 dark:text-slate-300 hover:text-cyan-axon"
              >
                {AXON_ORG_METADATA.email}
              </a>
            </div>
          </div>
        </div>

        <div>
          <div className="text-ink font-semibold uppercase tracking-wider mb-3 text-[11px] border-b border-void-border pb-1.5">
            Navigation &amp; Pillars
          </div>
          <ul className="space-y-2 text-xs">
            <li>
              <Link
                href="/about"
                className="hover:text-ink transition-colors"
              >
                Organization Vision &amp; Governance
              </Link>
            </li>
            <li>
              <Link
                href="/wings"
                className="hover:text-ink transition-colors"
              >
                Operational Directorates
              </Link>
            </li>
            <li>
              <Link
                href="/events"
                className="hover:text-ink transition-colors"
              >
                Webinars, Workshops &amp; Bootcamps
              </Link>
            </li>
            <li>
              <Link
                href="/projects"
                className="hover:text-ink transition-colors"
              >
                GitHub-Synced Student Projects
              </Link>
            </li>
            <li>
              <Link
                href="/blogs"
                className="hover:text-ink transition-colors"
              >
                Technical Papers &amp; Insights
              </Link>
            </li>
            <li>
              <Link
                href="/join"
                className="text-cyan-axon hover:underline inline-flex items-center gap-1"
              >
                <span>Inductions &amp; Membership Portal</span>
                <ArrowUpRight className="w-3 h-3" />
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <div className="text-ink font-semibold uppercase tracking-wider mb-3 text-[11px] border-b border-void-border pb-1.5">
            Directorate Wings
          </div>
          <ul className="space-y-1.5 text-xs text-ink-muted">
            {activeWings.slice(0, 6).map((wing) => (
              <li key={wing.id}>
                <Link
                  href={`/wings/${wing.slug}`}
                  className="hover:text-ink transition-colors flex items-center justify-between"
                >
                  <span>{wing.name}</span>
                  <span className="font-mono text-[10px] text-ink-muted">
                    {wing.code.includes("/") ? wing.code.split("/")[1] : wing.code}
                  </span>
                </Link>
              </li>
            ))}
            <li>
              <Link
                href="/wings"
                className="text-cyan-axon hover:underline text-[11px] block pt-1"
              >
                + View all directorates
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <div className="text-ink font-semibold uppercase tracking-wider mb-3 text-[11px] border-b border-void-border pb-1.5">
            Channels &amp; Liaison
          </div>
          <p className="text-xs text-ink-muted leading-relaxed mb-4">
            Follow official announcements, event coverage, and university chapter
            updates across our active social channels.
          </p>
          <div className="flex items-center gap-2.5 text-ink-muted">
            <a
              href={AXON_ORG_METADATA.socials.linkedin}
              target="_blank"
              rel="noopener noreferrer"
              className="p-2 rounded-lg bg-void-card border border-void-border hover:text-ink hover:border-slate-400 dark:hover:border-slate-600 transition-colors"
              aria-label="LinkedIn"
            >
              <LinkedInIcon className="w-4 h-4" />
            </a>
            <a
              href={AXON_ORG_METADATA.socials.instagram}
              target="_blank"
              rel="noopener noreferrer"
              className="p-2 rounded-lg bg-void-card border border-void-border hover:text-ink hover:border-slate-400 dark:hover:border-slate-600 transition-colors"
              aria-label="Instagram"
            >
              <InstagramIcon className="w-4 h-4" />
            </a>
          </div>
        </div>
      </div>

      {/* Bottom Bar */}
      <div className="border-t border-void-border py-4 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between text-[11px] text-ink-muted gap-2">
        <div>
          © {new Date().getFullYear()} AXON Umbrella Organization. Originating at
          IMAC, UET Lahore.
        </div>
        <div className="flex items-center gap-4">
          <Link href="/verify" className="hover:text-ink">
            Credential Verification
          </Link>
          <span className="opacity-40">/</span>
          <Link href="/contact" className="hover:text-ink">
            Institutional Liaison
          </Link>
          <span className="opacity-40">/</span>
          <Link href="/login" className="hover:text-ink">
            Portal Sign-In
          </Link>
        </div>
      </div>
    </footer>
  );
}
