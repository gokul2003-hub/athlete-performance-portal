"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";

export type ChartDatum = {
  name: string;
  score: number | null;
  color: string;
};

const ScoreChart = dynamic(() => import("./score-chart"), {
  ssr: false,
  loading: () => <Skeleton className="h-[300px] w-full" aria-label="Loading chart" />,
});

/** Client wrapper so recharts never renders on the server (no hydration mismatch). */
export function ScorePanel({ data }: { data: ChartDatum[] }) {
  return (
    <div role="img" aria-label="Chart of the four assessment scores" className="w-full">
      <ScoreChart data={data} />
    </div>
  );
}
