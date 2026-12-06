import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Building2, MapPin, Users } from "lucide-react";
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
import { getDistrictsWithCounts } from "@/lib/data";

export const metadata: Metadata = { title: "Districts" };
export const dynamic = "force-dynamic";

export default async function DistrictsPage() {
  const districts = await getDistrictsWithCounts();

  return (
    <div className="space-y-6">
      <Breadcrumbs items={[{ label: "Home", href: "/districts" }, { label: "Districts" }]} />

      <div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Districts</h1>
        <p className="mt-1 text-sm text-muted-foreground sm:text-base">
          Choose a district to browse its assessment centers and athletes.
        </p>
      </div>

      {districts.length === 0 ? (
        <EmptyState
          title="No districts yet"
          description="Seed the database with sample districts to get started (npm run db:seed)."
        />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {districts.map((d) => (
            <li key={d.id}>
              <Link href={`/districts/${d.id}`} className="block h-full group">
                <Card className="h-full transition group-hover:-translate-y-0.5 group-hover:border-primary/50 group-hover:shadow-md">
                  <CardHeader className="pb-3">
                    <div className="flex items-start justify-between gap-2">
                      <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <MapPin className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <Badge variant="outline" className="font-mono">
                        {d.code}
                      </Badge>
                    </div>
                    <CardTitle as="h2" className="text-lg leading-snug">{d.name}</CardTitle>
                    <CardDescription>Tamil Nadu · District</CardDescription>
                  </CardHeader>
                  <CardContent className="flex items-center justify-between pt-0">
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
                      <span className="inline-flex items-center gap-1.5">
                        <Building2 className="h-4 w-4" aria-hidden="true" />
                        <strong className="font-semibold text-foreground">
                          {d._count.centers}
                        </strong>{" "}
                        {d._count.centers === 1 ? "center" : "centers"}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Users className="h-4 w-4" aria-hidden="true" />
                        <strong className="font-semibold text-foreground">
                          {d._count.participants}
                        </strong>{" "}
                        athletes
                      </span>
                    </div>
                    <ArrowRight
                      className="h-4 w-4 text-muted-foreground transition group-hover:translate-x-0.5 group-hover:text-primary"
                      aria-hidden="true"
                    />
                  </CardContent>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
