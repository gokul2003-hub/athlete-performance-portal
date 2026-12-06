/**
 * Server-side data access for pages. Single query per list — no N+1.
 */
import { prisma } from "./prisma";
import type { RankableParticipant } from "./ranking";

export type ParticipantRow = {
  id: string;
  participantId: string;
  name: string;
  mobile: string;
  verified: boolean;
  districtId: string;
  centerId: string;
  createdAt: Date;
};

export type VideoRow = {
  type: string;
  status: string;
  metricValue: number | null;
  unit: string;
  url: string;
  poster: string;
};

export async function getDistrictsWithCounts() {
  return prisma.district.findMany({
    orderBy: { name: "asc" },
    include: {
      _count: { select: { centers: true, participants: true } },
    },
  });
}

export async function getDistrict(id: string) {
  return prisma.district.findUnique({
    where: { id },
    include: {
      centers: {
        orderBy: { name: "asc" },
        include: { _count: { select: { participants: true } } },
      },
      _count: { select: { participants: true } },
    },
  });
}

export async function getCenter(id: string) {
  return prisma.center.findUnique({
    where: { id },
    include: { district: true },
  });
}

export async function getDistrictOptions() {
  return prisma.district.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, code: true } });
}

export async function getCenterOptions(districtId: string) {
  return prisma.center.findMany({
    where: { districtId },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });
}

export async function getAllCenters() {
  return prisma.center.findMany({
    orderBy: [{ name: "asc" }],
    select: { id: true, name: true, districtId: true },
  });
}

/** Participants of a center, with the minimal video data needed for scoring. */
export async function getCenterParticipants(centerId: string): Promise<ParticipantRow[]> {
  return prisma.participant.findMany({
    where: { centerId },
    orderBy: [{ name: "asc" }],
    select: {
      id: true,
      participantId: true,
      name: true,
      mobile: true,
      verified: true,
      districtId: true,
      centerId: true,
      createdAt: true,
    },
  });
}

export async function getVideosForParticipants(
  participantIds: string[]
): Promise<Map<string, VideoRow[]>> {
  if (participantIds.length === 0) return new Map();
  const videos = await prisma.video.findMany({
    where: { participantId: { in: participantIds } },
    select: {
      participantId: true,
      type: true,
      status: true,
      metricValue: true,
      unit: true,
      url: true,
      poster: true,
    },
  });
  const map = new Map<string, VideoRow[]>();
  for (const v of videos) {
    const list = map.get(v.participantId) ?? [];
    const { participantId: _pid, ...row } = v;
    list.push(row);
    map.set(v.participantId, list);
  }
  return map;
}

export type FullParticipant = {
  id: string;
  participantId: string;
  name: string;
  mobile: string;
  role: string;
  verified: boolean;
  districtId: string;
  centerId: string;
  createdAt: Date;
  district: { id: string; name: string; code: string };
  center: { id: string; name: string; address: string };
  videos: VideoRow[];
};

export async function getFullParticipant(id: string): Promise<FullParticipant | null> {
  const p = await prisma.participant.findFirst({
    where: { OR: [{ id }, { participantId: id }] },
    include: {
      district: { select: { id: true, name: true, code: true } },
      center: { select: { id: true, name: true, address: true } },
      videos: {
        orderBy: { type: "asc" },
        select: {
          type: true,
          status: true,
          metricValue: true,
          unit: true,
          url: true,
          poster: true,
        },
      },
    },
  });
  return p;
}

/**
 * All participants + videos for ranking (dense ranks need the full set).
 * One query for participants, one for videos — never per-participant.
 */
export async function getAllParticipantsForRanking(): Promise<
  (RankableParticipant & { mobile: string; verified: boolean })[]
> {
  const [participants, videos] = await Promise.all([
    prisma.participant.findMany({
      select: {
        id: true,
        participantId: true,
        name: true,
        mobile: true,
        verified: true,
        centerId: true,
        districtId: true,
      },
      orderBy: { participantId: "asc" },
    }),
    prisma.video.findMany({
      select: { participantId: true, type: true, status: true, metricValue: true },
    }),
  ]);

  const byParticipant = new Map<string, { type: string; status: string; metricValue: number | null }[]>();
  for (const v of videos) {
    const list = byParticipant.get(v.participantId) ?? [];
    list.push({ type: v.type, status: v.status, metricValue: v.metricValue });
    byParticipant.set(v.participantId, list);
  }

  return participants.map((p) => ({
    id: p.id,
    participantId: p.participantId,
    name: p.name,
    mobile: p.mobile,
    verified: p.verified,
    centerId: p.centerId,
    districtId: p.districtId,
    videos: byParticipant.get(p.id) ?? [],
  }));
}
