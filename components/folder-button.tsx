import Link from "next/link";
import { FolderOpen } from "lucide-react";
import { Badge } from "@/components/ui/badge";

/** The "4 Videos Folder" affordance present on every participant row/card. */
export function FolderButton({
  href,
  name,
  testId,
}: {
  href: string;
  name: string;
  testId?: string;
}) {
  return (
    <Link
      href={href}
      data-testid={testId ?? "folder-button"}
      aria-label={`Open 4 videos folder for ${name}`}
      className="inline-flex items-center gap-2 rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-sm font-medium text-primary transition hover:bg-primary/15 focus-visible:ring-2 focus-visible:ring-ring"
    >
      <FolderOpen className="h-4 w-4" aria-hidden="true" />
      <span className="hidden sm:inline">Videos</span>
      <Badge className="ml-0.5 bg-primary text-primary-foreground sm:ml-1">4 videos</Badge>
    </Link>
  );
}
