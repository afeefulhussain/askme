import type { AxonEvent } from "@/lib/types";

export interface EventRegistrationState {
  closed: boolean;
  reason: string | null;
}

export function getTodayPktDateString(): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Karachi",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  } catch {
    return new Date().toISOString().split("T")[0];
  }
}

/**
 * Computes whether an event's registration is closed due to:
 * - Explicit toggle (`registrationOpen === false`)
 * - Cancelled / Archived / Completed / Rejected / Pending status
 * - Event date in the past (PKT timezone)
 * - Capacity reached (`attendeeCount >= capacity`)
 */
export function getEventRegistrationState(
  event: Pick<
    AxonEvent,
    "status" | "date" | "capacity" | "attendeeCount" | "registrationOpen"
  >
): EventRegistrationState {
  if (event.registrationOpen === false) {
    return {
      closed: true,
      reason: "Registrations have been closed by the event organizers.",
    };
  }

  if (
    event.status === "Cancelled" ||
    event.status === "Archived" ||
    event.status === "Completed" ||
    event.status === "Rejected" ||
    event.status === "Pending Approval"
  ) {
    return {
      closed: true,
      reason: `Registrations closed — event status is ${event.status}.`,
    };
  }

  const todayPkt = getTodayPktDateString();
  if (/^\d{4}-\d{2}-\d{2}$/.test(event.date) && event.date < todayPkt) {
    return {
      closed: true,
      reason: "Registration deadline has passed.",
    };
  }

  if (
    typeof event.capacity === "number" &&
    event.capacity > 0 &&
    typeof event.attendeeCount === "number" &&
    event.attendeeCount >= event.capacity
  ) {
    return {
      closed: true,
      reason: "Maximum participant capacity has been reached.",
    };
  }

  return { closed: false, reason: null };
}
