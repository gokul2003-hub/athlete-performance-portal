/**
 * Scoring: normalize each raw metric to 0-100 using documented benchmarks,
 * then combine into a weighted total (equal weights by default, env-configurable).
 *
 * Benchmarks (linear interpolation, clamped to [0, 100]):
 *   Sprint (100 m, seconds) : 11.0 s => 100 | 18.0 s => 0   (lower is better)
 *   Jump (broad jump, cm)   : 240 cm => 100 | 100 cm => 0    (higher is better)
 *   Plank (seconds)         : 300 s  => 100 | 30 s  => 0     (higher is better)
 *   Agility (shuttle, sec)  : 12.0 s => 100 | 20.0 s => 0    (lower is better)
 *
 * A value better than "best" scores 100; worse than "worst" scores 0.
 */
import { VIDEO_TYPES, type VideoType } from "./constants";

export type Benchmark = {
  best: number; // raw value that maps to 100
  worst: number; // raw value that maps to 0
  higherIsBetter: boolean;
  unit: "s" | "cm";
};

export const BENCHMARKS: Record<VideoType, Benchmark> = {
  SPRINT: { best: 11.0, worst: 18.0, higherIsBetter: false, unit: "s" },
  JUMP: { best: 240, worst: 100, higherIsBetter: true, unit: "cm" },
  PLANK: { best: 300, worst: 30, higherIsBetter: true, unit: "s" },
  AGILITY: { best: 12.0, worst: 20.0, higherIsBetter: false, unit: "s" },
};

export function normalizeScore(type: VideoType, value: number): number {
  const b = BENCHMARKS[type];
  if (!Number.isFinite(value)) return 0;
  // Positive span for both directions: higher-is-better uses (best - worst),
  // lower-is-better uses (worst - best).
  const span = b.higherIsBetter ? b.best - b.worst : b.worst - b.best;
  if (span === 0) return 100;
  const ratio = b.higherIsBetter
    ? (value - b.worst) / span
    : (b.worst - value) / span;
  const clamped = Math.min(1, Math.max(0, ratio));
  return Math.round(clamped * 1000) / 10; // 1 decimal place
}

export type Weights = Record<VideoType, number>;

/** Equal weights by default; override per metric via SCORE_WEIGHT_* env vars. */
export function getWeights(): Weights {
  const read = (name: string): number => {
    const raw = process.env[name];
    if (!raw) return 1;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? n : 1;
  };
  return {
    SPRINT: read("SCORE_WEIGHT_SPRINT"),
    JUMP: read("SCORE_WEIGHT_JUMP"),
    PLANK: read("SCORE_WEIGHT_PLANK"),
    AGILITY: read("SCORE_WEIGHT_AGILITY"),
  };
}

/**
 * Weighted average of the four scores. Returns null unless every metric is
 * present (incomplete assessments are not ranked).
 */
export function computeTotal(
  scores: Partial<Record<VideoType, number | null>>,
  weights: Weights = getWeights()
): number | null {
  let weightSum = 0;
  let acc = 0;
  for (const type of VIDEO_TYPES) {
    const score = scores[type];
    if (score === null || score === undefined || !Number.isFinite(score)) return null;
    const w = weights[type];
    weightSum += w;
    acc += score * w;
  }
  if (weightSum === 0) return null;
  return Math.round((acc / weightSum) * 10) / 10;
}
