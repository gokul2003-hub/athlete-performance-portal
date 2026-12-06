import type { Metadata } from "next";
import { Trophy, UserPlus } from "lucide-react";
import { RegisterForm } from "@/components/auth/register-form";
import { getAllCenters, getDistrictOptions } from "@/lib/data";

export const metadata: Metadata = { title: "Register" };

export const dynamic = "force-dynamic";

export default async function RegisterPage() {
  const [districts, centers] = await Promise.all([getDistrictOptions(), getAllCenters()]);

  return (
    <main id="main-content" className="flex min-h-screen flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-lg">
            <Trophy className="h-7 w-7" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-balance">
            Register as an athlete
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            One account for your district, center, videos and rankings.
          </p>
        </div>

        <div className="rounded-xl border bg-card p-6 shadow-sm">
          <div className="mb-4 flex items-start gap-2">
            <UserPlus className="mt-0.5 h-4 w-4 text-primary" aria-hidden="true" />
            <div>
              <h2 className="text-lg font-semibold">Create your account</h2>
              <p className="text-sm text-muted-foreground">
                A verification code will be sent to your WhatsApp.
              </p>
            </div>
          </div>
          <RegisterForm districts={districts} centers={centers} />
        </div>
      </div>
    </main>
  );
}
