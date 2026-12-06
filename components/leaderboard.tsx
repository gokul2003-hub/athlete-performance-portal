import Link from "next/link";
import { Medal, Trophy } from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { LeaderboardRow } from "@/lib/ranking";

const MEDALS = [
  { icon: Trophy, className: "text-amber-500" },
  { icon: Medal, className: "text-slate-400" },
  { icon: Medal, className: "text-amber-700" },
];

function RankCell({ rank }: { rank: number }) {
  const medal = rank <= 3 ? MEDALS[rank - 1] : null;
  if (!medal) {
    return <span className="font-medium tabular-nums">#{rank}</span>;
  }
  const Icon = medal.icon;
  return (
    <span className="inline-flex items-center gap-1.5 font-medium tabular-nums">
      <Icon className={`h-4 w-4 ${medal.className}`} aria-hidden="true" />
      #{rank}
    </span>
  );
}

/** Top-N leaderboard for a scope; the current athlete is always highlighted. */
export function Leaderboard({
  rows,
  currentId,
  currentName,
  emptyHint,
}: {
  rows: LeaderboardRow[];
  currentId: string;
  currentName: string;
  emptyHint?: string;
}) {
  if (rows.length === 0) {
    return (
      <p className="rounded-lg border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
        {emptyHint ?? "No ranked athletes in this center yet."}
      </p>
    );
  }

  const highlighted = rows.find((r) => r.isHighlighted);

  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead scope="col" className="w-24">
              Rank
            </TableHead>
            <TableHead scope="col">Athlete</TableHead>
            <TableHead scope="col" className="text-right">
              Total
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow
              key={r.id}
              data-testid={r.isHighlighted ? "leaderboard-current" : "leaderboard-row"}
              className={r.isHighlighted ? "bg-primary/5 hover:bg-primary/10" : undefined}
            >
              <TableCell>
                <RankCell rank={r.rank} />
              </TableCell>
              <TableCell>
                <Link
                  href={`/participants/${r.id}`}
                  className="font-medium underline-offset-4 hover:underline"
                >
                  {r.name}
                </Link>
                {r.isHighlighted ? (
                  <span className="ml-2 rounded-full bg-primary px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary-foreground">
                    {r.id === currentId ? "You" : currentName}
                  </span>
                ) : null}
                <span className="ml-2 hidden font-mono text-xs text-muted-foreground sm:inline">
                  {r.participantId}
                </span>
              </TableCell>
              <TableCell className="text-right font-medium tabular-nums">
                {r.total.toFixed(1)}
                <span className="text-xs font-normal text-muted-foreground"> / 100</span>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {highlighted && highlighted.rank > 10 ? (
        <p className="border-t px-4 py-2 text-xs text-muted-foreground">
          Showing the top 10 plus {currentName} (#{highlighted.rank}).
        </p>
      ) : null}
    </div>
  );
}
