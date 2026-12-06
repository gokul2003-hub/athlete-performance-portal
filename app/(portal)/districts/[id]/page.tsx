import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Building2, MapPin, Users } from "lucide-react";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { EmptyState } from "@/components/empty-state";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { getDistrict } from "@/lib/data";

export const metadata: Metadata = { title: "District" };
export const dynamic = "force-dynamic";

export default async function DistrictPage({ params }: { params: { id: string } }) {
  const district = await getDistrict(params.id);
  if (!district) notFound();

  return (
    <div className="space-y-6">
      <Breadcrumbs
        items={[
          { label: "Home", href: "/districts" },
          { label: "Districts", href: "/districts" },
          { label: district.name },
        ]}
      />

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{district.name}</h1>
            <Badge variant="outline" className="font-mono">
              {district.code}
            </Badge>
          </div>
          <p className="mt-1 text-sm text-muted-foreground sm:text-base">
            <MapPin className="mr-1 inline h-4 w-4" aria-hidden="true" />
            {district._count.participants} athletes across {district.centers.length} assessment{" "}
            {district.centers.length === 1 ? "center" : "centers"}
          </p>
        </div>
      </div>

      <section aria-labelledby="centers-heading">
        <h2 id="centers-heading" className="mb-3 text-lg font-semibold">
          Assessment centers
        </h2>
        {district.centers.length === 0 ? (
          <EmptyState
            title="No centers in this district"
            description="This district has no assessment centers yet."
          />
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2">
            {district.centers.map((c) => (
              <li key={c.id}>
                <Link href={`/centers/${c.id}`} className="block h-full group">
                  <Card className="h-full transition group-hover:-translate-y-0.5 group-hover:border-primary/50 group-hover:shadow-md">
                    <CardHeader className="pb-2">
                      <div className="flex items-start gap-3">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-secondary text-secondary-foreground">
                          <Building2 className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <CardTitle className="text-base leading-snug">{c.name}</CardTitle>
                          <CardDescription className="line-clamp-2">
                            {c.address || `${district.name} District`}
                          </CardDescription>
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent className="pt-2">
                      <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
                        <Users className="h-4 w-4" aria-hidden="true" />
                        <strong className="font-semibold text-foreground">
                          {c._count.participants}
                        </strong>{" "}
                        registered athletes
                      </span>
                    </CardContent>
                  </Card>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
