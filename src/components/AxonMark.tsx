import React from "react";

interface AxonMarkProps {
  className?: string;
}

/**
 * Official AXON Emblem:
 * Bold stylized "A", upper-left precision gear, sweeping orbital slash,
 * and upper-right circuit-node ring. Uses `currentColor` to adapt cleanly
 * across light and dark surfaces.
 */
export default function AxonMark({ className = "w-8 h-8" }: AxonMarkProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 120 120"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      {/* Upper-left partial mechanical gear/cog */}
      <path
        d="M25 63 L23.5 58.4 L17.6 59.6 L17.6 52.1 L23.1 51.8 A21 21 0 0 1 24.3 46.8 L18.6 44.8 L22.2 38.1 L27.5 41.1 A21 21 0 0 1 31.1 37.5 L27.4 32.7 L33.9 29.0 L36.8 34.3 A21 21 0 0 1 41.1 33.2 L40.2 27.3 L47.8 27.3 L47.6 33.3 L46.4 40.2 A14 14 0 1 0 31.3 59.9 Z"
        fill="currentColor"
      />
      {/* Stylized bold capital "A" */}
      <path
        d="M62 25 L98 93 L80 93 L61.5 52 L44 82 L32 93 L18 93 Z"
        fill="currentColor"
      />
      {/* Sweeping wave / curved slash & orbital arc */}
      <path
        d="M34 93 C44 74, 62 66, 86 54 C94 50, 98 46, 100 43 C96 51, 88 57, 75 63 C57 71, 44 79, 41 93 Z"
        fill="currentColor"
      />
      <path
        d="M73 51 C89 47, 99 54, 93 66 C90 71, 86 74, 83 75"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      {/* Upper-right circuit-node ring */}
      <circle
        cx="101.5"
        cy="40.5"
        r="5.5"
        stroke="currentColor"
        strokeWidth="3.2"
      />
    </svg>
  );
}
