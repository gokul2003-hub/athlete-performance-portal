/**
 * Ranking: dense ranking over weighted totals.
 *
 *  - A participant is ranked only when ALL 4 videos are Completed with a metric
 *    value; otherwise they are "Not ranked yet".
 *  - Dense ranking: equal totals share a rank; the next distinct total gets
 *    rank + 1 (e.g. 1, 1, 2, 3).
 *  - Percentile = round(100 * (N - count(score strictly greater)) / N);
 *    top ranked participants are at the 100th percentile, ties share a value.
 */
import type { VideoType } from "./constants";
import { VIDEO_TYPES } from "./constants";
import { computeTotal, normalizeScore, type Weights } from "./scoring";

export type RankableVideo = {
  type: string;
  status: string;
  metricValue: number | null;
};

export type RankableParticipant = {
  id: string;
  participantId: string;
  name: string;
  centerId: string;
  districtId: string;
  videos: RankableVideo[];
};

export type ScoreBreakdown = Record<VideoType, number | null>;

export type RankedEntry = {
  id: string;
  participantId: string;
  name: string;
  centerId: string;
  districtId: string;
  scores: ScoreBreakdown;
  total: number; // only present on ranked entries
  rank: number; // dense rank within this ranking set
  percentile: number; // 0-100 (100 = best), computed over this set
};

export type UnrankedEntry = {
  id: string;
  participantId: string;
  name: string;
  centerId: string;
  districtId: string;
  scores: ScoreBreakdown;
  reason: "incomplete" | "under_review" | "pending";
};

export type LeaderboardRow = {
  rank: number;
  id: string;
  participantId: string;
  name: string;
  total: number;
  scores: ScoreBreakdown;
  isHighlighted: boolean;
};

export type RankingResult = {
  ranked: RankedEntry[]; // sorted desc by total (dense ranks applied)
  unranked: UnrankedEntry[];
  byId: Map<string, RankedEntry>;
  unrankedById: Map<string, UnrankedEntry>;
  counts: { ranked: number; unranked: number; total: number };
};

function scoreVideos(videos: RankableVideo[]): {
  scores: ScoreBreakdown;
  complete: boolean;
  underReview: boolean;
  pending: boolean;
} {
  const scores = {
    SPRINT: null,
    JUMP: null,
    PLANK: null,
    AGILITY: null,
  } as ScoreBreakdown;
  let complete = true;
  let underReview = false;
  let pending = false;

  const byType = new Map<string, RankableVideo>();
  for (const v of videos) byType.set(v.type, v);

  for (const type of VIDEO_TYPES) {
    const v = byType.get(type);
    if (!v || v.status !== "Completed" || v.metricValue === null) {
      complete = false;
      if (v?.status === "Under Review") underReview = true;
      else pending = true;
      continue;
    }
    scores[type] = normalizeScore(type, v.metricValue);
  }
  return { scores, complete, underReview, pending };
}

/** Score a single participant; total is null when incomplete. */
export function scoreParticipant(
  p: RankableParticipant,
  weights?: Weights
): { scores: ScoreBreakdown; total: number | null } {
  const { scores } = scoreVideos(p.videos);
  return { scores, total: computeTotal(scores, weights) };
}

/**
 * Build dense rankings for a set of participants.
 * `scope` ranking helpers (center / district) are derived from the same result.
 */
export function buildRankings(
  participants: RankableParticipant[],
  weights?: Weights
): RankingResult {
  const ranked: RankedEntry[] = [];
  const unranked: UnrankedEntry[] = [];

  for (const p of participants) {
    const { scores, complete, underReview, pending } = scoreVideos(p.videos);
    if (complete) {
      const total = computeTotal(scores, weights);
      if (total !== null) {
        ranked.push({
          id: p.id,
          participantId: p.participantId,
          name: p.name,
          centerId: p.centerId,
          districtId: p.districtId,
          scores,
          total,
          rank: 0,
          percentile: 0,
        });
        continue;
      }
    }
    unranked.push({
      id: p.id,
      participantId: p.participantId,
      name: p.name,
      centerId: p.centerId,
      districtId: p.districtId,
      scores,
      reason: underReview ? "under_review" : pending ? "pending" : "incomplete",
    });
  }

  ranked.sort(
    (a, b) => b.total - a.total || a.participantId.localeCompare(b.participantId)
  );

  applyDenseRanksAndPercentiles(ranked);

  const byId = new Map(ranked.map((e) => [e.id, e]));
  const unrankedById = new Map(unranked.map((e) => [e.id, e]));

  return {
    ranked,
    unranked,
    byId,
    unrankedById,
    counts: { ranked: ranked.length, unranked: unranked.length, total: participants.length },
  };
}

/**
 * Dense rank + percentile in a single O(n) pass over the already-sorted
 * (desc) array. Ties share both values; percentile counts strictly-greater
 * totals, so the leader is at the 100th percentile (BUG-012).
 */
function applyDenseRanksAndPercentiles(entries: RankedEntry[]): void {
  const n = entries.length;
  let currentRank = 0;
  let i = 0;
  while (i < n) {
    // entries[i..j) share the same total → same dense rank + percentile.
    currentRank += 1;
    const groupTotal = entries[i]?.total;
    let j = i;
    while (j < n && entries[j]?.total === groupTotal) j++;
    const greater = i; // sorted desc → everything before i has a greater total
    const percentile = n <= 1 ? 100 : Math.round((100 * (n - greater)) / n);
    for (let k = i; k < j; k++) {
      const entry = entries[k];
      if (!entry) continue;
      entry.rank = currentRank;
      entry.percentile = percentile;
    }
    i = j;
  }
}

/**
 * Derive a scoped ranking (center / district) from an existing full ranking —
 * one `buildRankings(all)` plus cheap filtered re-ranks instead of rebuilding
 * and re-scoring the whole table per scope (BUG-012). The filtered slice of a
 * sorted array stays sorted, so only ranks/percentiles are recomputed.
 */
export function subsetRankings(
  result: RankingResult,
  filter: { centerId?: string; districtId?: string }
): RankingResult {
  const matches = (e: { centerId: string; districtId: string }): boolean =>
    (filter.centerId === undefined || e.centerId === filter.centerId) &&
    (filter.districtId === undefined || e.districtId === filter.districtId);

  // Copies: scoped ranks/percentiles must not overwrite the overall values.
  const ranked = result.ranked.filter(matches).map((e) => ({ ...e }));
  applyDenseRanksAndPercentiles(ranked);
  const unranked = result.unranked.filter(matches);

  return {
    ranked,
    unranked,
    byId: new Map(ranked.map((e) => [e.id, e])),
    unrankedById: new Map(unranked.map((e) => [e.id, e])),
    counts: { ranked: ranked.length, unranked: unranked.length, total: ranked.length + unranked.length },
  };
}

/** Top-N leaderboard of a scope (center/district/overall), highlighting one participant. */
export function leaderboard(
  result: RankingResult,
  filter: { centerId?: string; districtId?: string },
  highlightId: string | undefined,
  limit = 10
): LeaderboardRow[] {
  const rows = result.ranked.filter(
    (e) =>
      (filter.centerId === undefined || e.centerId === filter.centerId) &&
      (filter.districtId === undefined || e.districtId === filter.districtId)
  );
  const top = rows.slice(0, limit);
  // Ensure the highlighted participant is visible even outside the top N.
  if (highlightId && !top.some((r) => r.id === highlightId)) {
    const found = rows.find((r) => r.id === highlightId);
    if (found) top.push(found);
  }
  return top.map((e) => ({
    rank: e.rank,
    id: e.id,
    participantId: e.participantId,
    name: e.name,
    total: e.total,
    scores: e.scores,
    isHighlighted: e.id === highlightId,
  }));
}
