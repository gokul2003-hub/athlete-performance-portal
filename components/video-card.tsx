import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { VIDEO_META, type VideoStatus, type VideoType } from "@/lib/constants";
import { VideoPlayerDialog } from "./video-player-dialog";

const STATUS_STYLE: Record<VideoStatus, { variant: "success" | "warning" | "secondary"; label: string }> = {
  Completed: { variant: "success", label: "Completed" },
  "Under Review": { variant: "warning", label: "Under Review" },
  Pending: { variant: "secondary", label: "Pending" },
};

const ACCENT: Record<VideoType, string> = {
  SPRINT: "text-orange-600",
  JUMP: "text-blue-600",
  PLANK: "text-green-600",
  AGILITY: "text-violet-600",
};

function StatusPill({ status }: { status: string }) {
  const key = (status in STATUS_STYLE ? status : "Pending") as VideoStatus;
  const s = STATUS_STYLE[key];
  return (
    <Badge variant={s.variant} data-testid={`status-${key.replace(/\s+/g, "-").toLowerCase()}`}>
      {s.label}
    </Badge>
  );
}

export function VideoCard({
  type,
  status,
  metricValue,
  unit,
  url,
  poster,
  score,
}: {
  type: VideoType;
  status: string;
  metricValue: number | null;
  unit: string;
  url: string;
  poster: string;
  score: number | null;
}) {
  const meta = VIDEO_META[type];
  const completed = status === "Completed" && metricValue !== null;

  return (
    <Card className="overflow-hidden" data-testid={`video-card-${type.toLowerCase()}`}>
      <div className="relative">
        <VideoPlayerDialog src={url} poster={poster} title={meta.label} testId={`play-${type.toLowerCase()}`} />
      </div>
      <CardHeader className="pb-2">
        <div className="flex items-start justify-between gap-2">
          <CardTitle className={`text-base ${ACCENT[type]}`}>{meta.label}</CardTitle>
          <StatusPill status={status} />
        </div>
        <CardDescription>{meta.description}</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Raw metric</p>
            <p className="text-lg font-semibold tabular-nums" data-testid={`metric-${type.toLowerCase()}`}>
              {completed && metricValue !== null ? (
                <>
                  {metricValue} <span className="text-sm font-normal text-muted-foreground">{unit}</span>
                </>
              ) : (
                <span className="text-muted-foreground">—</span>
              )}
            </p>
          </div>
          <div className="text-right">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Score</p>
            <p className="text-lg font-semibold tabular-nums" data-testid={`score-${type.toLowerCase()}`}>
              {score !== null ? (
                <>
                  {score.toFixed(1)}
                  <span className="text-sm font-normal text-muted-foreground"> / 100</span>
                </>
              ) : (
                <span className="text-muted-foreground">—</span>
              )}
            </p>
          </div>
        </div>
        <div
          className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-valuenow={score ?? 0}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`${meta.label} score`}
        >
          <div
            className="h-full rounded-full bg-primary transition-all"
            style={{ width: `${Math.max(0, Math.min(100, score ?? 0))}%` }}
          />
        </div>
      </CardContent>
    </Card>
  );
}
