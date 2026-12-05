import React from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import {
  Calendar,
  Clock,
  MapPin,
  ArrowLeft,
  ExternalLink,
} from "lucide-react";
import { EVENTS } from "@/data/axonData";
import { getEventBySlug } from "@/lib/db";
import { getEventRegistrationState } from "@/lib/eventsHelper";
import { isSupabaseConfigured } from "@/lib/supabase";

export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{
    slug: string;
  }>;
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const dbEvent = await getEventBySlug(slug).catch(() => null);
  const event =
    dbEvent ||
    (!isSupabaseConfigured()
      ? EVENTS.find(
          (e) =>
            e.slug === slug &&
            e.status !== "Pending Approval" &&
            e.status !== "Rejected"
        ) || null
      : null);

  if (!event) return { title: "Event Not Found" };
  return {
    title: event.title,
    description: event.description,
    alternates: { canonical: `https://askme.pk/events/${event.slug}` },
  };
}

export default async function EventDetailPage({ params }: PageProps) {
  const { slug } = await params;
  const dbEvent = await getEventBySlug(slug).catch(() => null);
  const event =
    dbEvent ||
    (!isSupabaseConfigured()
      ? EVENTS.find(
          (e) =>
            e.slug === slug &&
            e.status !== "Pending Approval" &&
            e.status !== "Rejected"
        ) || null
      : null);

  if (!event) {
    notFound();
  }

  const regState = getEventRegistrationState(event);

  const eventJsonLd = {
    "@context": "https://schema.org",
    "@type": "Event",
    name: event.title,
    startDate: `${event.date}T18:00:00+05:00`,
    eventAttendanceMode: event.isVirtual
      ? "https://schema.org/OnlineEventAttendanceMode"
      : "https://schema.org/OfflineEventAttendanceMode",
    eventStatus:
      event.status === "Cancelled"
        ? "https://schema.org/EventCancelled"
        : event.status === "Completed"
        ? "https://schema.org/EventMovedOnline"
        : "https://schema.org/EventScheduled",
    location: event.isVirtual
      ? {
          "@type": "VirtualLocation",
          url: `https://askme.pk/events/${event.slug}`,
        }
      : {
          "@type": "Place",
          name: event.location,
          address: {
            "@type": "PostalAddress",
            addressLocality: "Lahore",
            addressRegion: "Punjab",
            addressCountry: "PK",
          },
        },
    description: event.description,
    organizer: {
      "@type": "Organization",
      name: "AXON",
      url: "https://askme.pk",
    },
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(eventJsonLd) }}
      />

      <Link
        href="/events"
        className="inline-flex items-center gap-2 text-xs font-mono text-ink-muted hover:text-cyan-axon mb-8"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>Return to Event Directory</span>
      </Link>

      <div className="border-b border-void-border pb-8 mb-10">
        <div className="flex flex-wrap items-center gap-3 font-mono text-xs mb-4">
          <span
            className={`px-2.5 py-0.5 rounded font-bold border ${
              regState.closed
                ? "bg-red-500/15 text-red-500 border-red-500/35"
                : "bg-circuit-green/15 text-circuit-green border-circuit-green/35"
            }`}
          >
            {regState.closed && event.status === "Registrations Open"
              ? "REGISTRATIONS CLOSED"
              : event.status.toUpperCase()}
          </span>
          <span className="text-ink-muted">{event.category}</span>
          <span className="text-ink-muted">/</span>
          <span className="text-cyan-axon font-semibold">
            UET LAHORE CHAPTER
          </span>
        </div>

        <h1 className="font-serif text-3xl sm:text-5xl font-normal text-ink leading-tight">
          {event.title}
        </h1>

        <div className="mt-6 flex flex-wrap gap-6 font-mono text-xs text-slate-700 dark:text-slate-300">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-cyan-axon" />
            <span>{event.date}</span>
          </div>
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-cyan-axon" />
            <span>{event.time}</span>
          </div>
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-cyan-axon" />
            <span>{event.location}</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-10">
        <div className="lg:col-span-2 space-y-8 font-sans">
          {event.posterImage && (
            <div className="relative w-full aspect-[16/10] rounded-xl overflow-hidden border border-void-border bg-void-card">
              <Image
                src={event.posterImage}
                alt={`${event.title} Official Poster`}
                width={960}
                height={600}
                priority
                className="w-full h-full object-cover"
              />
            </div>
          )}

          {event.galleryUrls && event.galleryUrls.length > 0 && (
            <div>
              <h2 className="font-serif text-2xl font-bold text-ink mb-4">
                Event Photo Gallery
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {event.galleryUrls.map((imgUrl, gIdx) => (
                  <div
                    key={`${imgUrl}-${gIdx}`}
                    className="relative aspect-[16/10] rounded-xl overflow-hidden border border-void-border bg-void-card"
                  >
                    <Image
                      src={imgUrl}
                      alt={`${event.title} photo ${gIdx + 1}`}
                      width={640}
                      height={400}
                      loading="lazy"
                      className="w-full h-full object-cover"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          <div>
            <h2 className="font-serif text-2xl font-bold text-ink mb-3">
              Session Overview &amp; Mandate
            </h2>
            <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
              {event.description}
            </p>
          </div>

          {event.schedule && event.schedule.length > 0 && (
            <div>
              <h2 className="font-serif text-2xl font-bold text-ink mb-4">
                Event Schedule &amp; Flow
              </h2>
              <div className="space-y-3 font-mono text-xs">
                {event.schedule.map((slot, sIdx) => (
                  <div
                    key={sIdx}
                    className="p-3.5 rounded bg-void-card border border-void-border flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-3">
                      <span className="px-2 py-0.5 rounded bg-void-subtle border border-cyan-axon/30 text-cyan-axon shrink-0">
                        {slot.time}
                      </span>
                      <span className="text-ink font-sans font-medium">
                        {slot.topic}
                      </span>
                    </div>
                    {slot.speaker && (
                      <span className="text-ink-muted text-[11px]">
                        {slot.speaker}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div>
            <h2 className="font-serif text-2xl font-bold text-ink mb-4">
              Technical Syllabus &amp; Breakdown
            </h2>
            <div className="space-y-3 font-mono text-xs">
              {event.curriculum.map((item, idx) => (
                <div
                  key={idx}
                  className="p-3.5 rounded bg-void-card border border-void-border flex items-start gap-3"
                >
                  <span className="w-5 h-5 rounded-full bg-void-subtle border border-cyan-axon/40 text-cyan-axon flex items-center justify-center text-[10px] shrink-0 font-bold">
                    0{idx + 1}
                  </span>
                  <span className="text-slate-800 dark:text-slate-200 mt-0.5">
                    {item}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="space-y-6">
          <div className="p-6 rounded-xl bg-void-card border border-void-border font-mono text-xs">
            <div className="text-[10px] text-ink-muted uppercase tracking-wider mb-2">
              SESSION INSTRUCTOR
            </div>
            <div className="font-serif text-xl font-bold text-ink">
              {event.speaker.name}
            </div>
            <div className="text-cyan-axon mt-0.5">{event.speaker.title}</div>
            <div className="text-ink-muted mt-2 text-[11px]">
              {event.speaker.organization}
            </div>
            {event.speaker.username && (
              <Link
                href={`/portfolio/${event.speaker.username}`}
                className="inline-block mt-3 text-[11px] text-cyan-axon hover:underline"
              >
                View Instructor Portfolio →
              </Link>
            )}
          </div>

          {(() => {
            const externalUrl =
              event.externalRegistrationUrl ||
              (event.registrationUrl &&
              event.registrationUrl !== `/events/${event.slug}`
                ? event.registrationUrl
                : null);

            if (regState.closed) {
              return (
                <div className="p-5 rounded-xl bg-void-card border border-red-500/35 font-mono text-xs text-red-600 dark:text-red-400">
                  <strong className="uppercase">Registrations Closed</strong> —{" "}
                  {regState.reason || `Session status is ${event.status}.`}
                </div>
              );
            }

            if (externalUrl) {
              return (
                <a
                  href={externalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-3.5 px-4 rounded-xl bg-[#0F172A] dark:bg-white text-white dark:text-[#0A0D14] font-sans text-sm font-medium flex items-center justify-center gap-2 hover:opacity-90 transition-opacity"
                >
                  <span>Register / Join Session</span>
                  <ExternalLink className="w-4 h-4" />
                </a>
              );
            }

            return (
              <div className="p-5 rounded-xl bg-void-card border border-void-border font-mono text-xs text-ink-muted">
                Registration link will be posted prior to the session start time.
              </div>
            );
          })()}
        </div>
      </div>
    </div>
  );
}
