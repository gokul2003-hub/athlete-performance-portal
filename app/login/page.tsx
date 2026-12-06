import type { Metadata } from "next";
import { Trophy, ShieldCheck } from "lucide-react";
import { LoginForm } from "@/components/auth/login-form";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage({
  searchParams,
}: {
  searchParams: { next?: string; expired?: string };
}) {
  const next = typeof searchParams.next === "string" ? searchParams.next : undefined;
  const expired = typeof searchParams.expired === "string" && searchParams.expired === "1";

  return (
    <main id="main-content" className="flex min-h-screen flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-lg">
            <Trophy className="h-7 w-7" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-balance">
            Athlete Performance Portal
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Districts · Assessment centers · 4-video assessments & rankings
          </p>
        </div>

        <div className="rounded-xl border bg-card p-6 shadow-sm">
          {expired ? (
            <div
              role="status"
              className="mb-4 rounded-md border border-warning/60 bg-warning/10 px-3 py-2 text-sm text-warning-foreground"
            >
              Your session has expired or was signed out elsewhere. Please sign
              in again.
            </div>
          ) : null}
          <div className="mb-4">
            <h2 className="text-lg font-semibold">Sign in</h2>
            <p className="text-sm text-muted-foreground">
              We&apos;ll send a 6-digit code to your WhatsApp.
            </p>
          </div>
          <LoginForm nextPath={next} />
        </div>

        <p className="mt-4 flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          Sessions expire after 7 days. OTP codes expire after 5 minutes.
        </p>
      </div>
    </main>
  );
}
