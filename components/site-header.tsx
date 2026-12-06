import Link from "next/link";
import { Trophy, MapPin, BadgeCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { LogoutButton } from "./logout-button";
import type { SessionPayload } from "@/lib/session-token";

export function SiteHeader({ session }: { session: SessionPayload | null }) {
  return (
    <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur supports-[backdrop-filter]:bg-background/75">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <Link href="/districts" className="flex items-center gap-2.5 min-w-0">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <Trophy className="h-5 w-5" aria-hidden="true" />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-bold leading-tight sm:text-base">
              Athlete Performance Portal
            </span>
            <span className="hidden text-xs text-muted-foreground sm:block">
              Districts · Centers · Assessments
            </span>
          </span>
        </Link>

        <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
          <Link
            href="/districts"
            className="rounded-md px-3 py-2 text-sm font-medium text-muted-foreground transition hover:bg-accent hover:text-foreground"
          >
            <MapPin className="mr-1.5 inline h-4 w-4" aria-hidden="true" />
            Districts
          </Link>
        </nav>

        <div className="flex items-center gap-2 sm:gap-3">
          {session ? (
            <div className="flex items-center gap-2 min-w-0">
              <div className="flex min-w-0 flex-col text-right leading-tight">
                <span className="block max-w-[7rem] truncate text-xs font-medium sm:max-w-none sm:text-sm">
                  {session.name}
                </span>
                <span className="hidden font-mono text-xs text-muted-foreground sm:block">
                  {session.pid}
                </span>
              </div>
              <Badge variant={session.role === "ADMIN" ? "default" : "secondary"} className="gap-1">
                {session.role === "ADMIN" ? (
                  <BadgeCheck className="h-3 w-3" aria-hidden="true" />
                ) : null}
                {session.role === "ADMIN" ? "Admin" : "Athlete"}
              </Badge>
              <LogoutButton />
            </div>
          ) : (
            <Link
              href="/login"
              className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm transition hover:bg-primary/90"
            >
              Sign in
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
