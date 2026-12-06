import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Building2, MapPin, Users } from "lucide-react";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { Badge } from "@/components/ui/badge";
import { CenterToolbar, type SortKey } from "@/components/center-toolbar";
import {
  ParticipantsList,
  type ParticipantVM,
} from "@/components/participants-list";
import { getSession } from "@/lib/auth";
import { getCenter, getCenterParticipants, getVideosForParticipants } from "@/lib/data";
import { scoreParticipant } from "@/lib/ranking";
import { formatMobile, maskMobile } from "@/lib/utils";

export const metadata: Metadata = { title: "Assessment Center" };
export const dynamic = "force-dynamic";

const SORTS: SortKey[] = ["name-asc", "name-desc", "id", "score", "recent"];

export default async function CenterPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { q?: string; sort?: string };
}) {
  const center = await getCenter(params.id);
  if (!center) notFound();

  const session = await getSession();
  const isAdmin = session?.role === "ADMIN";

  const participants = await getCenterParticipants(center.id);
  const videosMap = await getVideosForParticipants(participants.map((p) => p.id));

  const rows: ParticipantVM[] = participants.map((p) => {
    const videos = videosMap.get(p.id) ?? [];
    const { total } = scoreParticipant({
      id: p.id,
      participantId: p.participantId,
      name: p.name,
      centerId: p.centerId,
      districtId: p.districtId,
      videos,
    });
    const canSeeFull = isAdmin || session?.sub === p.id;
    return {
      id: p.id,
      participantId: p.participantId,
      name: p.name,
      displayMobile: canSeeFull ? formatMobile(p.mobile) : maskMobile(p.mobile),
      districtName: center.district.name,
      total,
      verified: p.verified,
      createdAt: p.createdAt,
    };
  });

  const q = typeof searchParams.q === "string" ? searchParams.q.trim() : "";
  const sort: SortKey = SORTS.includes(searchParams.sort as SortKey)
    ? (searchParams.sort as SortKey)
    : "name-asc";

  let filtered = rows;
  if (q) {
    const needle = q.toLowerCase();
    filtered = rows.filter(
      (r) =>
        r.name.toLowerCase().includes(needle) ||
        r.participantId.toLowerCase().includes(needle)
    );
  }

  const sorted = [...filtered].sort((a, b) => {
    switch (sort) {
      case "name-desc":
        return b.name.localeCompare(a.name);
      case "id":
        return a.participantId.localeCompare(b.participantId);
      case "score": {
        if (a.total === null && b.total === null) return a.name.localeCompare(b.name);
        if (a.total === null) return 1;
        if (b.total === null) return -1;
        return b.total - a.total;
      }
      case "recent":
        return b.createdAt.getTime() - a.createdAt.getTime();
      case "name-asc":
      default:
        return a.name.localeCompare(b.name);
    }
  });

  return (
    <div className="space-y-6">
      <Breadcrumbs
        items={[
          { label: "Home", href: "/districts" },
          { label: "Districts", href: "/districts" },
          { label: center.district.name, href: `/districts/${center.districtId}` },
          { label: center.name },
        ]}
      />

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{center.name}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <Building2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              {center.address || "Assessment venue"}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
              <Link
                href={`/districts/${center.districtId}`}
                className="text-primary underline-offset-4 hover:underline"
              >
                {center.district.name}
              </Link>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Users className="h-4 w-4 shrink-0" aria-hidden="true" />
              <strong className="font-semibold text-foreground">{rows.length}</strong> athletes
            </span>
          </div>
        </div>
        <Badge variant="secondary" className="font-mono">
          {center.district.code}
        </Badge>
      </div>

      <div className="space-y-4">
        <CenterToolbar
          centerId={center.id}
          q={q}
          sort={sort}
          resultCount={sorted.length}
          totalCount={rows.length}
        />
        <ParticipantsList rows={sorted} hasQuery={q.length > 0} />
      </div>
    </div>
  );
}
