/** Shared domain constants (single source of truth; mirrored by zod schemas). */

export const ROLES = ["ADMIN", "PARTICIPANT"] as const;
export type Role = (typeof ROLES)[number];

export const VIDEO_TYPES = ["SPRINT", "JUMP", "PLANK", "AGILITY"] as const;
export type VideoType = (typeof VIDEO_TYPES)[number];

export const VIDEO_STATUSES = ["Completed", "Pending", "Under Review"] as const;
export type VideoStatus = (typeof VIDEO_STATUSES)[number];

export const VIDEO_META: Record<
  VideoType,
  { label: string; shortLabel: string; unit: "s" | "cm"; description: string }
> = {
  SPRINT: {
    label: "Sprint",
    shortLabel: "Sprint",
    unit: "s",
    description: "100 m sprint — seconds (lower is better)",
  },
  JUMP: {
    label: "Jump",
    shortLabel: "Jump",
    unit: "cm",
    description: "Standing broad jump — centimetres (higher is better)",
  },
  PLANK: {
    label: "Plank",
    shortLabel: "Plank",
    unit: "s",
    description: "Plank hold — seconds (higher is better)",
  },
  AGILITY: {
    label: "Agility / Shuttle Run",
    shortLabel: "Agility",
    unit: "s",
    description: "Shuttle run — seconds (lower is better)",
  },
};

export const SESSION_COOKIE = "app_session";
export const OTP_TTL_SECONDS = 5 * 60; // 5 minutes
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_COOLDOWN_SECONDS = 30;
export const OTP_MAX_SENDS_PER_HOUR = 5;
export const OTP_LENGTH = 6;
export const SESSION_TTL_DAYS = 7;
