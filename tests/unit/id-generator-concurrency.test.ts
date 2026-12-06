/**
 * Integration test: participant ID allocation is safe under concurrency.
 * Uses a throwaway SQLite database (never the dev database).
 */
import { execSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { allocateParticipantId, withParticipantTransaction } from "@/lib/id-generator";

let client: PrismaClient;
let dir: string | null = null;

beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), "athlete-id-test-"));
  // connection_limit=1: Prisma's recommended single-writer mode for SQLite.
  const url = `file:${path.join(dir, "test.db").replace(/\\/g, "/")}?connection_limit=1`;
  execSync("npx prisma db push --skip-generate --force-reset", {
    env: { ...process.env, DATABASE_URL: url },
    stdio: "pipe",
    timeout: 60_000,
  });
  client = new PrismaClient({ datasourceUrl: url });
}, 90_000);

afterAll(async () => {
  if (client) await client.$disconnect();
  if (dir) rmSync(dir, { recursive: true, force: true });
});

describe("allocateParticipantId — concurrency", () => {
  it("never issues duplicates and keeps sequences dense under parallel transactions", async () => {
    const N = 25;
    const results = await Promise.allSettled(
      Array.from({ length: N }, () =>
        withParticipantTransaction((tx) => allocateParticipantId(tx, "CHN"), {
          client,
          attempts: 12,
        })
      )
    );

    const ids = results
      .filter((r): r is PromiseFulfilledResult<string> => r.status === "fulfilled")
      .map((r) => r.value);

    // Every allocation must eventually succeed (retries absorb write conflicts).
    expect(ids).toHaveLength(N);
    expect(new Set(ids).size).toBe(N); // no duplicates
    for (const id of ids) expect(id).toMatch(/^ATH-CHN-\d{5}$/);

    const seqs = ids
      .map((id) => Number(id.split("-")[2]))
      .sort((a, b) => a - b);
    expect(seqs).toEqual(Array.from({ length: N }, (_, i) => i + 1));
  }, 60_000);

  it("allocates independent sequences per district", async () => {
    const [a, b] = await Promise.all([
      withParticipantTransaction((tx) => allocateParticipantId(tx, "CBE"), {
        client,
        attempts: 12,
      }),
      withParticipantTransaction((tx) => allocateParticipantId(tx, "MDU"), {
        client,
        attempts: 12,
      }),
    ]);
    expect(a).toMatch(/^ATH-CBE-/);
    expect(b).toMatch(/^ATH-MDU-/);
  }, 30_000);
});
