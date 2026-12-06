import { Medal, Trophy, Percent } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";

export function ordinal(n: number): string {
  const rem100 = n % 100;
  if (rem100 >= 11 && rem100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

const MEDAL_STYLES: Record<number, { className: string; label: string }> = {
  1: { className: "text-amber-500", label: "Gold" },
  2: { className: "text-slate-400", label: "Silver" },
  3: { className: "text-amber-700", label: "Bronze" },
};

/** Rank / percentile statistic card used on the participant page. */
export function RankStat({
  label,
  rank,
  total,
  percentile,
}: {
  label: string;
  rank?: number | null;
  total?: number;
  percentile?: number | null;
}) {
  const ranked = rank !== null && rank !== undefined;
  const medal = ranked && rank <= 3 ? MEDAL_STYLES[rank] : undefined;

  return (
    <Card>
      <CardContent className="flex h-full flex-col justify-between gap-1 p-4">
        <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {label}
        </span>
        {ranked ? (
          <span className="flex items-baseline gap-1.5">
            <span className="text-2xl font-bold tabular-nums">#{rank}</span>
            {medal ? (
              <Medal
                className={`h-5 w-5 ${medal.className}`}
                aria-label={`${medal.label} medal`}
              />
            ) : null}
            {total !== undefined ? (
              <span className="text-xs text-muted-foreground">of {total}</span>
            ) : null}
          </span>
        ) : percentile !== null && percentile !== undefined ? (
          <span className="flex items-baseline gap-1.5">
            <Percent className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            <span className="text-2xl font-bold tabular-nums">{ordinal(percentile)}</span>
          </span>
        ) : (
          <span className="text-lg font-semibold text-muted-foreground">Not ranked yet</span>
        )}
        {ranked && percentile !== null && percentile !== undefined ? (
          <span className="text-xs text-muted-foreground">
            {ordinal(percentile)} percentile overall
          </span>
        ) : null}
      </CardContent>
    </Card>
  );
}

/** Big overall rank badge for the participant header. */
export function OverallRankBadge({
  rank,
  total,
}: {
  rank: number | null;
  total: number;
}) {
  if (rank === null) {
    return (
      <div
        data-testid="overall-rank-badge"
        className="flex min-w-[7rem] flex-col items-center justify-center rounded-xl border border-dashed bg-muted/50 px-4 py-3 text-center"
      >
        <span className="text-xs uppercase tracking-wide text-muted-foreground">Overall</span>
        <span className="text-sm font-semibold text-muted-foreground">Not ranked yet</span>
      </div>
    );
  }
  const medal = rank <= 3 ? MEDAL_STYLES[rank] : undefined;
  const Icon = rank === 1 ? Trophy : Medal;
  return (
    <div
      data-testid="overall-rank-badge"
      className="flex min-w-[7rem] flex-col items-center justify-center rounded-xl border bg-primary/5 px-4 py-3 text-center"
    >
      <span className="text-xs uppercase tracking-wide text-muted-foreground">Overall rank</span>
      <span className="flex items-center gap-1.5">
        <Icon
          className={`h-5 w-5 ${medal ? medal.className : "text-primary"}`}
          aria-hidden="true"
        />
        <span className="text-2xl font-bold tabular-nums">#{rank}</span>
      </span>
      <span className="text-xs text-muted-foreground">of {total}</span>
    </div>
  );
}
