import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  Building2,
  CheckCircle2,
  MapPin,
  Phone,
  User,
  Video,
} from "lucide-react";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Leaderboard } from "@/components/leaderboard";
import { OverallRankBadge, RankStat, ordinal } from "@/components/rank-stat";
import { ScorePanel, type ChartDatum } from "@/components/score-panel";
import { VideoCard } from "@/components/video-card";
import { getSession } from "@/lib/auth";
import { getAllParticipantsForRanking, getFullParticipant } from "@/lib/data";
import { VIDEO_META, VIDEO_TYPES, type VideoType } from "@/lib/constants";
import { buildRankings, leaderboard, scoreParticipant, subsetRankings } from "@/lib/ranking";
import { formatDateTime, formatMobile, maskMobile } from "@/lib/utils";

export const metadata: Metadata = { title: "Athlete results & ranking" };
export const dynamic = "force-dynamic";

const CHART_COLORS: Record<VideoType, string> = {
  SPRINT: "#f97316",
  JUMP: "#2563eb",
  PLANK: "#16a34a",
  AGILITY: "#7c3aed",
};

const UNRANKED_REASON: Record<string, string> = {
  under_review:
    "One or more videos are still under review. The athlete is ranked once all four are approved.",
  pending: "Some videos are pending assessment. Complete all 4 videos to enter the rankings.",
  incomplete: "All four videos need a recorded metric before this athlete can be ranked.",
};

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
}

export default async function ParticipantPage({ params }: { params: { id: string } }) {
  const participant = await getFullParticipant(params.id);
  if (!participant) notFound();

  const session = await getSession();
  const isAdmin = session?.role === "ADMIN";
  const isSelf = session?.sub === participant.id;
  const canSeeFull = isAdmin || isSelf;

  const [all] = await Promise.all([getAllParticipantsForRanking()]);
  // One full ranking; center/district scopes are derived from it (no re-score,
  // no re-sort of the whole table — BUG-012).
  const overall = buildRankings(all);
  const centerScoped = subsetRankings(overall, { centerId: participant.centerId });
  const districtScoped = subsetRankings(overall, { districtId: participant.districtId });

  const overallMine = overall.byId.get(participant.id);
  const overallUnranked = overall.unrankedById.get(participant.id);
  const centerMine = centerScoped.byId.get(participant.id);
  const districtMine = districtScoped.byId.get(participant.id);

  const own = scoreParticipant({
    id: participant.id,
    participantId: participant.participantId,
    name: participant.name,
    centerId: participant.centerId,
    districtId: participant.districtId,
    videos: participant.videos,
  });

  const videosByType = new Map(participant.videos.map((v) => [v.type, v]));
  const completedCount = participant.videos.filter(
    (v) => v.status === "Completed" && v.metricValue !== null
  ).length;

  const chartData: ChartDatum[] = VIDEO_TYPES.map((t) => ({
    name: VIDEO_META[t].shortLabel,
    score: own.scores[t],
    color: CHART_COLORS[t],
  }));

  const lbRows = leaderboard(centerScoped, {}, participant.id, 10);
  const isRanked = overallMine !== undefined;
  const unrankedReason = overallUnranked
    ? UNRANKED_REASON[overallUnranked.reason] ?? UNRANKED_REASON.incomplete
    : null;

  const mobileDisplay = canSeeFull ? formatMobile(participant.mobile) : maskMobile(participant.mobile);

  return (
    <div className="space-y-6">
      <Breadcrumbs
        items={[
          { label: "Home", href: "/districts" },
          { label: "Districts", href: "/districts" },
          { label: participant.district.name, href: `/districts/${participant.districtId}` },
          { label: participant.center.name, href: `/centers/${participant.centerId}` },
          { label: participant.name },
        ]}
      />

      {/* Header */}
      <section aria-labelledby="athlete-heading" className="rounded-xl border bg-card p-4 shadow-sm sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 items-start gap-4">
            <span
              aria-hidden="true"
              className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-primary/10 text-lg font-bold text-primary"
            >
              {initials(participant.name)}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1
                  id="athlete-heading"
                  className="text-xl font-bold tracking-tight sm:text-2xl"
                  data-testid="participant-name"
                >
                  {participant.name}
                </h1>
                <Badge variant="outline" className="font-mono" data-testid="participant-id">
                  {participant.participantId}
                </Badge>
                {participant.verified ? (
                  <Badge variant="success" className="gap-1">
                    <CheckCircle2 className="h-3 w-3" aria-hidden="true" /> Verified
                  </Badge>
                ) : (
                  <Badge variant="secondary">Pending verification</Badge>
                )}
              </div>
              <dl className="mt-3 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
                <div className="flex items-center gap-2">
                  <Phone className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <dt className="sr-only">Registered mobile</dt>
                  <dd className="font-mono" data-testid="participant-mobile">
                    {mobileDisplay}
                  </dd>
                  {!canSeeFull ? (
                    <span className="text-xs text-muted-foreground">(full number hidden)</span>
                  ) : null}
                </div>
                <div className="flex items-center gap-2">
                  <User className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <dt className="sr-only">Role</dt>
                  <dd className="text-muted-foreground">
                    {isAdmin && isSelf ? "Admin · Athlete" : "Athlete"}
                  </dd>
                </div>
                <div className="flex items-center gap-2">
                  <MapPin className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <dt className="sr-only">District</dt>
                  <dd>
                    <Link
                      href={`/districts/${participant.districtId}`}
                      className="text-primary underline-offset-4 hover:underline"
                    >
                      {participant.district.name}
                    </Link>{" "}
                    <span className="font-mono text-xs text-muted-foreground">
                      ({participant.district.code})
                    </span>
                  </dd>
                </div>
                <div className="flex items-center gap-2">
                  <Building2 className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <dt className="sr-only">Assessment center</dt>
                  <dd>
                    <Link
                      href={`/centers/${participant.centerId}`}
                      className="text-primary underline-offset-4 hover:underline"
                    >
                      {participant.center.name}
                    </Link>
                  </dd>
                </div>
              </dl>
              <p className="mt-2 text-xs text-muted-foreground">
                Registered {formatDateTime(participant.createdAt)}
              </p>
            </div>
          </div>
          <div className="shrink-0 self-start sm:self-auto">
            <OverallRankBadge rank={overallMine?.rank ?? null} total={overall.counts.total} />
          </div>
        </div>
      </section>

      {!isRanked && unrankedReason ? (
        <Alert variant="warning" data-testid="unranked-banner">
          <Video className="h-4 w-4" aria-hidden="true" />
          <AlertTitle>Not ranked yet</AlertTitle>
          <AlertDescription>{unrankedReason}</AlertDescription>
        </Alert>
      ) : null}

      {/* Rank stats */}
      <section aria-label="Rankings" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <RankStat
          label="Rank in center"
          rank={centerMine?.rank ?? null}
          total={centerScoped.counts.total}
        />
        <RankStat
          label="Rank in district"
          rank={districtMine?.rank ?? null}
          total={districtScoped.counts.total}
        />
        <RankStat
          label="Overall rank"
          rank={overallMine?.rank ?? null}
          total={overall.counts.total}
          percentile={overallMine?.percentile ?? null}
        />
        <Card>
          <CardContent className="flex h-full flex-col justify-between gap-1 p-4">
            <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Assessments completed
            </span>
            <span className="text-2xl font-bold tabular-nums" data-testid="completed-count">
              {completedCount}
              <span className="text-base font-normal text-muted-foreground"> / 4</span>
            </span>
            <span className="text-xs text-muted-foreground">
              {isRanked && overallMine
                ? `Percentile ${ordinal(overallMine.percentile)}`
                : "Complete all 4 to rank"}
            </span>
          </CardContent>
        </Card>
      </section>

      {/* Four videos */}
      <section aria-labelledby="videos-heading" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 id="videos-heading" className="text-lg font-semibold">
            Assessment videos
          </h2>
          <span className="text-xs text-muted-foreground">
            Sprint · Jump · Plank · Agility
          </span>
        </div>
        <ul className="grid gap-4 sm:grid-cols-2">
          {VIDEO_TYPES.map((type) => {
            const v = videosByType.get(type);
            return (
              <li key={type}>
                <VideoCard
                  type={type}
                  status={v?.status ?? "Pending"}
                  metricValue={v?.metricValue ?? null}
                  unit={v?.unit ?? VIDEO_META[type].unit}
                  url={v?.url ?? "/videos/sample.mp4"}
                  poster={v?.poster ?? `/videos/poster-${type.toLowerCase()}.png`}
                  score={own.scores[type]}
                />
              </li>
            );
          })}
        </ul>
      </section>

      {/* Chart + leaderboard */}
      <div className="grid gap-6 lg:grid-cols-5">
        <section aria-labelledby="chart-heading" className="lg:col-span-2">
          <Card className="h-full">
            <CardHeader className="pb-2">
              <CardTitle id="chart-heading" className="text-base">
                Score profile
              </CardTitle>
            </CardHeader>
            <CardContent>
              {chartData.some((d) => d.score !== null) ? (
                <ScorePanel data={chartData} />
              ) : (
                <p className="py-10 text-center text-sm text-muted-foreground">
                  No scores yet — videos must be completed first.
                </p>
              )}
              <p className="mt-2 text-center text-xs text-muted-foreground">
                Normalized 0–100 (documented benchmarks in{" "}
                <code className="rounded bg-muted px-1">lib/scoring.ts</code>)
              </p>
            </CardContent>
          </Card>
        </section>

        <section aria-labelledby="leaderboard-heading" className="lg:col-span-3">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="leaderboard-heading" className="text-lg font-semibold">
              Center leaderboard — top 10
            </h2>
            <span className="text-xs text-muted-foreground">
              {centerScoped.counts.total} athletes · dense ranking (ties share a rank)
            </span>
          </div>
          <Leaderboard
            rows={lbRows}
            currentId={participant.id}
            currentName={participant.name}
            emptyHint={`No ranked athletes in ${participant.center.name} yet.`}
          />
        </section>
      </div>

      {/* Back navigation */}
      <nav aria-label="Back" className="flex flex-wrap gap-3 pt-2">
        <Link
          href={`/centers/${participant.centerId}`}
          className="inline-flex items-center gap-1.5 rounded-md border bg-card px-3 py-2 text-sm font-medium transition hover:border-primary/50 hover:text-primary"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to {participant.center.name}
        </Link>
        <Link
          href={`/districts/${participant.districtId}`}
          className="inline-flex items-center gap-1.5 rounded-md border bg-card px-3 py-2 text-sm font-medium transition hover:border-primary/50 hover:text-primary"
        >
          <MapPin className="h-4 w-4" aria-hidden="true" />
          {participant.district.name} district
        </Link>
      </nav>
    </div>
  );
}
