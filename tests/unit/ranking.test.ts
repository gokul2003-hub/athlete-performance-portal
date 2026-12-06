import { describe, expect, it } from "vitest";
import {
  buildRankings,
  leaderboard,
  scoreParticipant,
  subsetRankings,
  type RankableParticipant,
} from "@/lib/ranking";

function p(
  id: string,
  centerId: string,
  districtId: string,
  videos: Array<[string, string, number | null]>
): RankableParticipant {
  return {
    id,
    participantId: `ATH-CHN-${id}`,
    name: `Athlete ${id}`,
    centerId,
    districtId,
    videos: videos.map(([type, status, metricValue]) => ({ type, status, metricValue })),
  };
}

const COMPLETED = (sprint: number, jump: number, plank: number, agility: number): Array<[string, string, number | null]> => [
  ["SPRINT", "Completed", sprint],
  ["JUMP", "Completed", jump],
  ["PLANK", "Completed", plank],
  ["AGILITY", "Completed", agility],
];

describe("scoreParticipant", () => {
  it("produces scores for all four types", () => {
    const { scores, total } = scoreParticipant(p("1", "c1", "d1", COMPLETED(12, 190, 180, 14)));
    expect(scores.SPRINT).not.toBeNull();
    expect(scores.JUMP).not.toBeNull();
    expect(scores.PLANK).not.toBeNull();
    expect(scores.AGILITY).not.toBeNull();
    expect(total).not.toBeNull();
  });

  it("returns null total when a video is missing", () => {
    const { total } = scoreParticipant(
      p("1", "c1", "d1", [
        ["SPRINT", "Completed", 12],
        ["JUMP", "Completed", 190],
        ["PLANK", "Pending", null],
        ["AGILITY", "Completed", 14],
      ])
    );
    expect(total).toBeNull();
  });

  it("returns null total when a video is Under Review (even with a metric)", () => {
    const { total, scores } = scoreParticipant(
      p("1", "c1", "d1", [
        ["SPRINT", "Completed", 12],
        ["JUMP", "Under Review", 190],
        ["PLANK", "Completed", 180],
        ["AGILITY", "Completed", 14],
      ])
    );
    expect(total).toBeNull();
    expect(scores.JUMP).toBeNull();
  });
});

describe("buildRankings — dense ranking with ties", () => {
  const participants: RankableParticipant[] = [
    // Totals: A=50, B=60, C=60, D=30 (ranks: B=C=1, A=2, D=3 under dense ranking)
    p("a", "c1", "d1", COMPLETED(18, 100, 30, 20)), // worst on all -> lowest
    p("b", "c1", "d1", COMPLETED(11, 240, 300, 12)), // best on all -> 100? no: all best => 100
    p("c", "c2", "d1", COMPLETED(11, 240, 300, 12)), // identical to b -> tie
    p("d", "c2", "d2", COMPLETED(18, 100, 30, 20)), // identical to a
  ];

  it("assigns the same rank to equal totals and dense-following ranks", () => {
    const result = buildRankings(participants);
    expect(result.counts.ranked).toBe(4);
    const a = result.byId.get("a")!;
    const b = result.byId.get("b")!;
    const c = result.byId.get("c")!;
    const d = result.byId.get("d")!;
    expect(b.total).toBe(100);
    expect(a.total).toBe(0);
    expect(b.rank).toBe(1);
    expect(c.rank).toBe(1); // tie shares rank
    expect(a.rank).toBe(2);
    expect(d.rank).toBe(2); // tie shares rank
    // Dense: next distinct total gets rank+1 (not rank+count)
    expect(result.ranked.map((r) => r.rank)).toEqual([1, 1, 2, 2]);
  });

  it("computes percentiles (top = 100, ties share)", () => {
    const result = buildRankings(participants);
    const b = result.byId.get("b")!;
    const c = result.byId.get("c")!;
    const a = result.byId.get("a")!;
    expect(b.percentile).toBe(100);
    expect(c.percentile).toBe(100);
    // 2 of 4 have greater totals (b and c) => percentile = 100*(4-2)/4 = 50
    expect(a.percentile).toBe(50);
  });

  it("marks participants with pending / under-review videos as unranked", () => {
    const result = buildRankings([
      ...participants,
      p("e", "c1", "d1", [
        ["SPRINT", "Completed", 12],
        ["JUMP", "Pending", null],
        ["PLANK", "Completed", 180],
        ["AGILITY", "Completed", 14],
      ]),
      p("f", "c1", "d1", [
        ["SPRINT", "Completed", 12],
        ["JUMP", "Under Review", 190],
        ["PLANK", "Completed", 180],
        ["AGILITY", "Completed", 14],
      ]),
    ]);
    expect(result.counts.ranked).toBe(4);
    expect(result.unrankedById.get("e")?.reason).toBe("pending");
    expect(result.unrankedById.get("f")?.reason).toBe("under_review");
    expect(result.byId.has("e")).toBe(false);
    expect(result.byId.has("f")).toBe(false);
  });

  it("handles an empty set", () => {
    const result = buildRankings([]);
    expect(result.counts.total).toBe(0);
    expect(result.ranked).toEqual([]);
  });

  it("gives everyone rank 1 at the 100th percentile when only one is ranked", () => {
    const result = buildRankings([p("solo", "c1", "d1", COMPLETED(12, 190, 180, 14))]);
    expect(result.ranked[0]?.rank).toBe(1);
    expect(result.ranked[0]?.percentile).toBe(100);
  });
});

describe("leaderboard", () => {
  const participants: RankableParticipant[] = [
    p("top1", "c1", "d1", COMPLETED(11, 240, 300, 12)),
    p("top2", "c1", "d1", COMPLETED(11, 240, 300, 12)), // tie with top1
    p("top3", "c1", "d1", COMPLETED(13, 200, 250, 15)),
    p("other-center", "c2", "d1", COMPLETED(11, 240, 300, 12)),
  ];

  it("filters to the scope and keeps ranks of that scope", () => {
    // Ranks come from a ranking built over the scope (as the page does).
    const scoped = buildRankings(participants.filter((x) => x.centerId === "c1"));
    const rows = leaderboard(scoped, { centerId: "c1" }, undefined, 10);
    expect(rows).toHaveLength(3);
    expect(rows.map((r) => r.rank)).toEqual([1, 1, 2]);
    expect(rows.some((r) => r.id === "other-center")).toBe(false);
  });

  it("limits to top N but appends the highlighted participant", () => {
    const many: RankableParticipant[] = [];
    for (let i = 0; i < 15; i++) {
      // Distinct descending totals: better sprint time for lower i
      many.push(p(`x${i}`, "c1", "d1", COMPLETED(11 + i * 0.5, 100 + i, 30 + i * 10, 12 + i * 0.5)));
    }
    const result = buildRankings(many);
    const rows = leaderboard(result, { centerId: "c1" }, "x14", 10);
    expect(rows).toHaveLength(11); // top 10 + highlighted
    expect(rows[rows.length - 1]?.id).toBe("x14");
    expect(rows[rows.length - 1]?.isHighlighted).toBe(true);
  });

  it("highlights the current participant inside the top 10", () => {
    const result = buildRankings(participants);
    const rows = leaderboard(result, { centerId: "c1" }, "top3", 10);
    const highlighted = rows.filter((r) => r.isHighlighted);
    expect(highlighted).toHaveLength(1);
    expect(highlighted[0]?.id).toBe("top3");
  });
});

describe("subsetRankings (scoped re-rank from one full ranking)", () => {
  const participants: RankableParticipant[] = [
    p("a", "c1", "d1", COMPLETED(18, 100, 30, 20)), // total 0
    p("b", "c1", "d1", COMPLETED(11, 240, 300, 12)), // total 100
    p("c", "c2", "d1", COMPLETED(11, 240, 300, 12)), // total 100 (tie with b)
    p("d", "c2", "d2", COMPLETED(18, 100, 30, 20)), // total 0
  ];

  it("re-ranks a center scope independently of the overall ranking", () => {
    const overall = buildRankings(participants);
    const c1 = subsetRankings(overall, { centerId: "c1" });
    expect(c1.counts.total).toBe(2);
    expect(c1.byId.get("b")!.rank).toBe(1);
    expect(c1.byId.get("a")!.rank).toBe(2);
    expect(c1.byId.get("b")!.percentile).toBe(100);
    expect(c1.byId.get("a")!.percentile).toBe(50); // 100*(2-1)/2 — worst of 2
  });

  it("re-ranks a district scope with dense ties", () => {
    const overall = buildRankings(participants);
    const d1 = subsetRankings(overall, { districtId: "d1" });
    expect(d1.counts.total).toBe(3); // a, b, c
    expect(d1.byId.get("b")!.rank).toBe(1);
    expect(d1.byId.get("c")!.rank).toBe(1); // tie shares the rank
    expect(d1.byId.get("a")!.rank).toBe(2); // dense: next distinct total
    expect(d1.byId.get("b")!.percentile).toBe(100);
    expect(d1.byId.get("a")!.percentile).toBe(33); // 100*(3-2)/3
  });

  it("does not mutate the overall ranking (scoped ranks live on copies)", () => {
    const overall = buildRankings(participants);
    const d2 = subsetRankings(overall, { districtId: "d2" });
    expect(d2.byId.get("d")!.rank).toBe(1); // only member of its district
    expect(overall.byId.get("d")!.rank).toBe(2); // overall value untouched
  });

  it("keeps unranked participants in the scope counts", () => {
    const overall = buildRankings([
      ...participants,
      p("e", "c1", "d1", [
        ["SPRINT", "Completed", 12],
        ["JUMP", "Pending", null],
        ["PLANK", "Completed", 180],
        ["AGILITY", "Completed", 14],
      ]),
    ]);
    const c1 = subsetRankings(overall, { centerId: "c1" });
    expect(c1.counts.total).toBe(3);
    expect(c1.counts.unranked).toBe(1);
    expect(c1.unrankedById.get("e")?.reason).toBe("pending");
  });
});
