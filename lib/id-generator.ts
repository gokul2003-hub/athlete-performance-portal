/**
 * Participant ID generation: ATH-<DISTRICTCODE>-<5 digit sequence>, e.g. ATH-CHN-00012.
 *
 * Concurrency: the sequence row (IdSequence, PK = district code) is incremented
 * with a Prisma `update { seq: { increment: 1 } }` INSIDE the same transaction
 * that creates the Participant. On SQLite the whole DB write is serialized; on
 * Postgres UPDATE takes a row lock, so two concurrent registrations can never
 * receive the same sequence. The unique constraint on Participant.participantId
 * is the final backstop (creation is retried on collision).
 */
import type { Prisma, PrismaClient } from "@prisma/client";

export const ID_SEQUENCE_START = 1;
export const SEQUENCE_DIGITS = 5;

type Db = PrismaClient | Prisma.TransactionClient;

/** Pure formatter — unit tested. */
export function buildParticipantId(districtCode: string, seq: number): string {
  const code = districtCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!code) throw new Error("District code must not be empty");
  if (!Number.isInteger(seq) || seq < 1) throw new Error("Sequence must be a positive integer");
  return `ATH-${code}-${String(seq).padStart(SEQUENCE_DIGITS, "0")}`;
}

/**
 * Allocate the next participant ID for a district.
 * MUST be called inside the transaction that creates the participant.
 *
 * Implementation note: the counter is mutated with a single atomic
 * `UPDATE … SET seq = seq + 1` (row lock via the unique PK) instead of
 * read-then-write, which deadlocks on SQLite under burst concurrency.
 * Only the very first allocation for a district takes the create path.
 */
export async function allocateParticipantId(
  db: Db,
  districtCode: string
): Promise<string> {
  const increment = async (): Promise<number> => {
    const updated = await db.idSequence.update({
      where: { districtCode },
      data: { seq: { increment: 1 } },
    });
    return updated.seq;
  };

  let seq: number;
  try {
    seq = await increment();
  } catch (err) {
    // P2025 = record not found (first allocation for this district).
    if ((err as { code?: string })?.code !== "P2025") throw err;
    try {
      const created = await db.idSequence.create({
        data: { districtCode, seq: ID_SEQUENCE_START },
      });
      seq = created.seq;
    } catch (createErr) {
      if ((createErr as { code?: string })?.code !== "P2002") throw createErr;
      // Lost the create race — the row exists now; increment it.
      seq = await increment();
    }
  }
  return buildParticipantId(districtCode, seq);
}

/** Run `fn` inside a Prisma transaction with retries (SQLite busy / unique races). */
export async function withParticipantTransaction<T>(
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
  opts: { client?: PrismaClient; attempts?: number } = {}
): Promise<T> {
  const attempts = opts.attempts ?? 3;
  const client = opts.client ?? (await import("./prisma")).prisma;
  let lastError: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await client.$transaction(fn, { timeout: 15_000, maxWait: 5_000 });
    } catch (err) {
      lastError = err;
      await new Promise((r) => setTimeout(r, 50 * (i + 1)));
    }
  }
  throw lastError;
}
