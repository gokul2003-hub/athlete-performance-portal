/**
 * Deterministic sample data for the Athlete Performance Portal.
 *
 *   npx tsx prisma/seed.ts     (or: npm run db:seed)
 *
 * Idempotent: wipes videos → otp codes → participants → centers → districts →
 * id sequences, then recreates everything with a seeded PRNG (mulberry32), so
 * names, numbers and rankings are identical on every run.
 */
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { allocateParticipantId } from "../lib/id-generator";
import { VIDEO_META, VIDEO_TYPES, type VideoType } from "../lib/constants";

/* ------------------------------- env loader ------------------------------ */

function loadEnv(): void {
  const envPath = path.resolve(__dirname, "..", ".env");
  if (!existsSync(envPath)) return;
  for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
}

loadEnv();

/* --------------------------------- prng ---------------------------------- */

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* -------------------------------- seed data ------------------------------ */

const DISTRICTS: Array<{ code: string; name: string; centers: Array<{ name: string; address: string }> }> = [
  {
    code: "CHN",
    name: "Chennai",
    centers: [
      { name: "Anna Nagar Assessment Center", address: "2nd Avenue, Anna Nagar, Chennai – 600040" },
      { name: "T. Nagar Assessment Center", address: "Usman Road, T. Nagar, Chennai – 600017" },
      { name: "Velachery Assessment Center", address: "100 Feet Road, Velachery, Chennai – 600042" },
    ],
  },
  {
    code: "CGP",
    name: "Chengalpattu",
    centers: [
      { name: "Tambaram Sports Complex", address: "GST Road, Tambaram, Chengalpattu – 600045" },
      { name: "Chengalpattu District Stadium", address: "Gandhi Road, Chengalpattu – 603001" },
    ],
  },
  {
    code: "CBE",
    name: "Coimbatore",
    centers: [
      { name: "Race Course Athletics Hub", address: "Race Course Road, Coimbatore – 641018" },
      { name: "Peelamedu Sports School", address: "Avanashi Road, Peelamedu, Coimbatore – 641014" },
      { name: "Singanallur Stadium", address: "Singanallur, Ondipudur, Coimbatore – 641021" },
    ],
  },
  {
    code: "MDU",
    name: "Madurai",
    centers: [
      { name: "Thirumalai Nayakkar Stadium", address: "Nethaji Road, Madurai – 625001" },
      { name: "KK Nagar Sports Center", address: "KK Nagar, Madurai – 625020" },
    ],
  },
];

const FIRST_NAMES = [
  "Aarav", "Meenakshi", "Arjun", "Kavya", "Surya", "Divya", "Karthik", "Ananya",
  "Vikram", "Priya", "Hariharan", "Nithya", "Rahul", "Sneha", "Vijay", "Deepa",
  "Ajith", "Ramya", "Senthil", "Lakshmi", "Prakash", "Kavitha", "Gokul", "Swetha",
  "Manoj", "Yazhini", "Bharath", "Nandhini", "Selvam", "Janani", "Ashwin", "Poornima",
  "Karan", "Thamarai", "Rakesh", "Malathi", "Sundar", "Oviya", "Jegan", "Fathima",
  "Vignesh", "Aishwarya", "Naveen", "Shalini", "Praveen", "Deepika", "Kiran", "Subha",
  "Rajesh", "Amudha",
];

const LAST_NAMES = [
  "Krishnan", "Sundaram", "Vasudevan", "Ramesh", "Prakash", "Balaji", "Murugan",
  "Srinivasan", "Chandran", "Lakshmanan", "Subramanian", "Pandian", "Rajan", "Iyer",
  "Nair", "Menon", "Kumar", "Reddy", "Shankar", "Devi", "Ganesan", "Palani", "Muthu",
  "Sekar", "Kumarasamy", "Chidambaram", "Rajendran", "Balasubramanian", "Natarajan",
  "Sundararajan",
];

type VideoPlan = { type: VideoType; status: string; metricValue: number | null; unit: string };

function metricFor(type: VideoType, prng: () => number): number {
  const r = prng();
  switch (type) {
    case "SPRINT":
      return Math.round((10.8 + r * 6.7) * 10) / 10; // 10.8 – 17.5 s
    case "JUMP":
      return Math.round(105 + r * 130); // 105 – 235 cm
    case "PLANK":
      return Math.round(35 + r * 260); // 35 – 295 s
    case "AGILITY":
      return Math.round((12.2 + r * 7.3) * 10) / 10; // 12.2 – 19.5 s
  }
}

function completedVideos(prng: () => number, fixed?: Record<VideoType, number>): VideoPlan[] {
  return VIDEO_TYPES.map((type) => ({
    type,
    status: "Completed",
    metricValue: fixed ? fixed[type] : metricFor(type, prng),
    unit: VIDEO_META[type].unit,
  }));
}

function mixedVideos(prng: () => number, mode: "pending1" | "review1" | "both"): VideoPlan[] {
  const videos = completedVideos(prng);
  const pick = () => Math.floor(prng() * VIDEO_TYPES.length) % VIDEO_TYPES.length;
  const setPending = (idx: number) => {
    const v = videos[idx];
    if (v) {
      v.status = "Pending";
      v.metricValue = null;
    }
  };
  const setReview = (idx: number) => {
    const v = videos[idx];
    if (v) v.status = "Under Review"; // keeps its metric → still unranked
  };
  if (mode === "pending1") setPending(pick());
  else if (mode === "review1") setReview(pick());
  else {
    const a = pick();
    setPending(a);
    const b = (a + 1 + Math.floor(prng() * 3)) % VIDEO_TYPES.length;
    setReview(b);
  }
  return videos;
}

/* --------------------------------- main ---------------------------------- */

async function main(): Promise<void> {
  const prisma = new PrismaClient();
  const adminMobile = process.env.ADMIN_MOBILE ?? "+919876543210";
  const prng = mulberry32(0x41_54_48_4c); // "ATHL" — fixed seed → reproducible

  console.log("Resetting existing data…");
  await prisma.$transaction([
    prisma.video.deleteMany(),
    prisma.participant.deleteMany(),
    prisma.center.deleteMany(),
    prisma.district.deleteMany(),
    prisma.idSequence.deleteMany(),
  ]);

  const usedNames = new Set<string>();
  const usedMobiles = new Set<string>([adminMobile]);
  const nextMobile = (): string => {
    for (let attempt = 0; attempt < 10_000; attempt++) {
      const first = [6, 7, 8, 9][Math.floor(prng() * 4)] ?? 9;
      let digits = String(first);
      for (let i = 0; i < 9; i++) digits += Math.floor(prng() * 10);
      const mobile = `+91${digits}`;
      if (!usedMobiles.has(mobile)) {
        usedMobiles.add(mobile);
        return mobile;
      }
    }
    throw new Error("Could not allocate a unique mobile number");
  };
  const nextName = (): string => {
    for (let attempt = 0; attempt < 10_000; attempt++) {
      const first = FIRST_NAMES[Math.floor(prng() * FIRST_NAMES.length)];
      const last = LAST_NAMES[Math.floor(prng() * LAST_NAMES.length)];
      if (!first || !last) continue;
      const name = `${first} ${last}`;
      if (!usedNames.has(name)) {
        usedNames.add(name);
        return name;
      }
    }
    throw new Error("Could not allocate a unique name");
  };

  let totalParticipants = 0;
  let verifiedCount = 0;
  const videoCounts: Record<string, number> = { Completed: 0, Pending: 0, "Under Review": 0 };

  console.log("Creating districts, centers, athletes and videos…");

  const summary = await prisma.$transaction(
    async (tx) => {
      for (const districtData of DISTRICTS) {
        const district = await tx.district.create({
          data: { code: districtData.code, name: districtData.name },
        });

        for (const centerData of districtData.centers) {
          const center = await tx.center.create({
            data: {
              name: centerData.name,
              address: centerData.address,
              districtId: district.id,
            },
          });

          const isAnnaNagar = centerData.name === "Anna Nagar Assessment Center";
          const count = isAnnaNagar ? 7 : 5 + Math.floor(prng() * 6); // 5–10

          for (let i = 0; i < count; i++) {
            const isAdmin = isAnnaNagar && i === 0;
            const name = isAdmin ? "Portal Admin" : nextName();
            const mobile = isAdmin ? adminMobile : nextMobile();
            if (!isAdmin) usedNames.add(name);

            // ~85% verified; Anna Nagar (incl. admin) fully verified.
            const verified = isAdmin || isAnnaNagar || prng() >= 0.15;

            const participantId = await allocateParticipantId(tx, district.code);
            const participant = await tx.participant.create({
              data: {
                participantId,
                name,
                mobile,
                role: isAdmin ? "ADMIN" : "PARTICIPANT",
                verified,
                districtId: district.id,
                centerId: center.id,
              },
            });
            totalParticipants += 1;
            if (verified) verifiedCount += 1;

            // ---- video plan -------------------------------------------------
            let plans: VideoPlan[];
            if (isAdmin) {
              plans = completedVideos(prng, {
                SPRINT: 11.8,
                JUMP: 215,
                PLANK: 250,
                AGILITY: 13.2,
              });
            } else if (isAnnaNagar) {
              // Fixed athletes so this center demonstrates distinct medals AND
              // an exact score tie:
              //   rows 1–3: strong → gold/silver/bronze (distinct totals)
              //   rows 4–5: identical metrics → same dense rank (tie)
              const FIXED: Array<Record<VideoType, number> | null> = [
                { SPRINT: 11.5, JUMP: 220, PLANK: 260, AGILITY: 13.0 }, // ~87.8
                { SPRINT: 12.0, JUMP: 205, PLANK: 240, AGILITY: 13.6 }, // ~79.6
                { SPRINT: 12.4, JUMP: 195, PLANK: 220, AGILITY: 14.0 }, // ~73.3
                { SPRINT: 14.0, JUMP: 160, PLANK: 120, AGILITY: 17.0 }, // ~42.7 (tie)
                { SPRINT: 14.0, JUMP: 160, PLANK: 120, AGILITY: 17.0 }, // ~42.7 (tie)
                null, // remaining two: random but all-completed
                null,
              ];
              const fixed = FIXED[i] ?? undefined;
              plans = fixed ? completedVideos(prng, fixed) : completedVideos(prng);
            } else {
              const roll = prng();
              if (roll < 0.65) plans = completedVideos(prng);
              else if (roll < 0.8) plans = mixedVideos(prng, "pending1");
              else if (roll < 0.9) plans = mixedVideos(prng, "review1");
              else plans = mixedVideos(prng, "both");
            }

            for (const plan of plans) {
              await tx.video.create({
                data: {
                  participantId: participant.id,
                  type: plan.type,
                  url: "/videos/sample.mp4",
                  poster: `/videos/poster-${plan.type.toLowerCase()}.png`,
                  metricValue: plan.metricValue,
                  unit: plan.unit,
                  status: plan.status,
                  recordedAt: new Date(2026, 10, 1 + (totalParticipants % 20)),
                },
              });
              videoCounts[plan.status] = (videoCounts[plan.status] ?? 0) + 1;
            }
          }
        }
      }
      return { totalParticipants, verifiedCount };
    },
    { timeout: 120_000, maxWait: 15_000 }
  );

  await prisma.$disconnect();

  console.log("\n✅ Seed complete");
  console.log(`   Districts   : ${DISTRICTS.length}`);
  console.log(`   Centers     : ${DISTRICTS.reduce((n, d) => n + d.centers.length, 0)}`);
  console.log(`   Participants: ${summary.totalParticipants} (${summary.verifiedCount} verified)`);
  console.log(`   Videos      : ${VIDEO_TYPES.length} per athlete — ${JSON.stringify(videoCounts)}`);
  console.log(`   Admin       : ${adminMobile} (ADMIN, Anna Nagar Assessment Center)\n`);
  process.exit(0);
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
