import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { SiteHeader } from "@/components/site-header";

export default async function PortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSession();

  // middleware.ts already bounces anonymous visitors; reaching here with no
  // session means the cookie exists but was revoked (sessionVersion bumped)
  // or is otherwise invalid → send them to the sign-in page with a notice.
  if (!session) redirect("/login?expired=1");

  return (
    <>
      <SiteHeader session={session} />
      <main id="main-content" className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
        {children}
      </main>
      <footer className="border-t py-6">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-4 text-xs text-muted-foreground sm:flex-row sm:px-6">
          <span>Athlete Performance Portal — standardized 4-video assessments.</span>
          <span>Sprint · Jump · Plank · Agility</span>
        </div>
      </footer>
    </>
  );
}
