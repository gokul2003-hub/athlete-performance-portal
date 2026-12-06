import Link from "next/link";
import { FolderOpen } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { FolderButton } from "./folder-button";
import { EmptyState } from "./empty-state";

export type ParticipantVM = {
  id: string;
  participantId: string;
  name: string;
  displayMobile: string;
  districtName: string;
  total: number | null;
  verified: boolean;
  createdAt: Date;
};

function ScoreCell({ total }: { total: number | null }) {
  if (total === null) {
    return (
      <span className="text-xs text-muted-foreground" title="Not all 4 videos are completed">
        Not ranked yet
      </span>
    );
  }
  return (
    <span className="font-medium tabular-nums">
      {total.toFixed(1)}
      <span className="text-xs text-muted-foreground"> / 100</span>
    </span>
  );
}

/**
 * Participant rows as a table on md+ screens and as cards on mobile.
 */
export function ParticipantsList({
  rows,
  hasQuery,
}: {
  rows: ParticipantVM[];
  hasQuery: boolean;
}) {
  if (rows.length === 0) {
    return (
      <EmptyState
        title={hasQuery ? "No athletes match your search" : "No athletes registered yet"}
        description={
          hasQuery
            ? "Try a different name or participant ID (e.g. ATH-CHN-)."
            : "Athletes appear here once they complete registration for this center."
        }
        icon={<FolderOpen className="h-6 w-6" aria-hidden="true" />}
      />
    );
  }

  return (
    <>
      {/* Desktop: table */}
      <div className="hidden overflow-hidden rounded-xl border bg-card md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">Participant ID</TableHead>
              <TableHead scope="col">Name</TableHead>
              <TableHead scope="col">Registered mobile</TableHead>
              <TableHead scope="col">District</TableHead>
              <TableHead scope="col" className="text-right">
                Total score
              </TableHead>
              <TableHead scope="col" className="text-right">
                <span className="sr-only">Videos</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((p) => (
              <TableRow key={p.id} data-testid="participant-row">
                <TableCell>
                  <Link
                    href={`/participants/${p.id}`}
                    className="font-mono text-sm font-medium text-primary underline-offset-4 hover:underline"
                  >
                    {p.participantId}
                  </Link>
                </TableCell>
                <TableCell>
                  <Link
                    href={`/participants/${p.id}`}
                    className="font-medium underline-offset-4 hover:underline"
                  >
                    {p.name}
                  </Link>
                  {!p.verified ? (
                    <Badge variant="outline" className="ml-2 align-middle text-[10px]">
                      Pending
                    </Badge>
                  ) : null}
                </TableCell>
                <TableCell className="font-mono text-sm text-muted-foreground">
                  {p.displayMobile}
                </TableCell>
                <TableCell className="text-sm text-muted-foreground">{p.districtName}</TableCell>
                <TableCell className="text-right">
                  <ScoreCell total={p.total} />
                </TableCell>
                <TableCell className="text-right">
                  <FolderButton
                    href={`/participants/${p.id}`}
                    name={p.name}
                    testId={`folder-${p.participantId}`}
                  />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {/* Mobile: cards */}
      <ul className="space-y-3 md:hidden">
        {rows.map((p) => (
          <li
            key={p.id}
            data-testid="participant-card"
            className="rounded-xl border bg-card p-4 shadow-sm"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <Link
                  href={`/participants/${p.id}`}
                  className="block truncate font-semibold underline-offset-4 hover:underline"
                >
                  {p.name}
                </Link>
                <p className="font-mono text-xs text-muted-foreground">{p.participantId}</p>
              </div>
              <ScoreCell total={p.total} />
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
              <div>
                <dt className="text-xs text-muted-foreground">Mobile</dt>
                <dd className="font-mono text-sm">{p.displayMobile}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">District</dt>
                <dd className="text-sm">{p.districtName}</dd>
              </div>
            </dl>
            <div className="mt-3">
              <FolderButton
                href={`/participants/${p.id}`}
                name={p.name}
                testId={`folder-${p.participantId}`}
              />
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
