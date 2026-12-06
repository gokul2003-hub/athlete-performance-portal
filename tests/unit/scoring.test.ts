import { afterEach, describe, expect, it } from "vitest";
import {
  BENCHMARKS,
  computeTotal,
  getWeights,
  normalizeScore,
} from "@/lib/scoring";

describe("normalizeScore", () => {
  it("maps the best benchmark to 100 and the worst to 0", () => {
    expect(normalizeScore("SPRINT", BENCHMARKS.SPRINT.best)).toBe(100);
    expect(normalizeScore("SPRINT", BENCHMARKS.SPRINT.worst)).toBe(0);
    expect(normalizeScore("JUMP", BENCHMARKS.JUMP.best)).toBe(100);
    expect(normalizeScore("JUMP", BENCHMARKS.JUMP.worst)).toBe(0);
    expect(normalizeScore("PLANK", BENCHMARKS.PLANK.best)).toBe(100);
    expect(normalizeScore("PLANK", BENCHMARKS.PLANK.worst)).toBe(0);
    expect(normalizeScore("AGILITY", BENCHMARKS.AGILITY.best)).toBe(100);
    expect(normalizeScore("AGILITY", BENCHMARKS.AGILITY.worst)).toBe(0);
  });

  it("interpolates linearly for lower-is-better metrics", () => {
    // SPRINT: 11.0 => 100, 18.0 => 0. Midpoint 14.5 => 50.
    expect(normalizeScore("SPRINT", 14.5)).toBe(50);
    // One quarter of the way from worst: 16.25 => 25
    expect(normalizeScore("SPRINT", 16.25)).toBe(25);
  });

  it("interpolates linearly for higher-is-better metrics", () => {
    // JUMP: 100 => 0, 240 => 100. Midpoint 170 => 50.
    expect(normalizeScore("JUMP", 170)).toBe(50);
    // PLANK: 30 => 0, 300 => 100. 165 => 50.
    expect(normalizeScore("PLANK", 165)).toBe(50);
  });

  it("clamps values beyond the benchmarks", () => {
    expect(normalizeScore("SPRINT", 8)).toBe(100); // faster than best
    expect(normalizeScore("SPRINT", 25)).toBe(0); // slower than worst
    expect(normalizeScore("JUMP", 400)).toBe(100);
    expect(normalizeScore("JUMP", 50)).toBe(0);
    expect(normalizeScore("PLANK", 1000)).toBe(100);
    expect(normalizeScore("AGILITY", 5)).toBe(100);
  });

  it("returns a number rounded to one decimal", () => {
    const s = normalizeScore("SPRINT", 12.34);
    expect(Number.isFinite(s)).toBe(true);
    expect(Math.round(s * 10) / 10).toBe(s);
  });

  it("handles non-finite input safely", () => {
    expect(normalizeScore("JUMP", Number.NaN)).toBe(0);
  });
});

describe("computeTotal", () => {
  const all = { SPRINT: 80, JUMP: 60, PLANK: 100, AGILITY: 40 };

  it("averages four scores with equal weights by default", () => {
    expect(computeTotal(all)).toBe(70); // (80+60+100+40)/4
  });

  it("returns null when any score is missing", () => {
    expect(computeTotal({ ...all, PLANK: null })).toBeNull();
    expect(computeTotal({})).toBeNull();
  });

  it("respects custom weights", () => {
    const total = computeTotal(all, {
      SPRINT: 2,
      JUMP: 1,
      PLANK: 1,
      AGILITY: 1,
    });
    // (80*2 + 60 + 100 + 40) / 5 = 360/5 = 72
    expect(total).toBe(72);
  });

  it("rounds to one decimal place", () => {
    const total = computeTotal({ SPRINT: 33, JUMP: 34, PLANK: 35, AGILITY: 36 });
    expect(total).toBe(34.5);
  });
});

describe("getWeights", () => {
  const ORIGINAL = process.env.SCORE_WEIGHT_SPRINT;

  afterEach(() => {
    if (ORIGINAL === undefined) delete process.env.SCORE_WEIGHT_SPRINT;
    else process.env.SCORE_WEIGHT_SPRINT = ORIGINAL;
  });

  it("defaults to 1 when unset", () => {
    delete process.env.SCORE_WEIGHT_SPRINT;
    expect(getWeights().SPRINT).toBe(1);
  });

  it("reads a positive number from env", () => {
    process.env.SCORE_WEIGHT_SPRINT = "3";
    expect(getWeights().SPRINT).toBe(3);
  });

  it("falls back to 1 for invalid values", () => {
    process.env.SCORE_WEIGHT_SPRINT = "not-a-number";
    expect(getWeights().SPRINT).toBe(1);
    process.env.SCORE_WEIGHT_SPRINT = "-2";
    expect(getWeights().SPRINT).toBe(1);
  });
});
