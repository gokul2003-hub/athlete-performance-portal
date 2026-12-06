"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";

export type SortKey = "name-asc" | "name-desc" | "id" | "score" | "recent";

const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: "name-asc", label: "Name (A → Z)" },
  { value: "name-desc", label: "Name (Z → A)" },
  { value: "id", label: "Participant ID" },
  { value: "score", label: "Total score" },
  { value: "recent", label: "Recently registered" },
];

/** Search + sort controls; server reads q & sort from the query string. */
export function CenterToolbar({
  centerId,
  q,
  sort,
  resultCount,
  totalCount,
}: {
  centerId: string;
  q: string;
  sort: SortKey;
  resultCount: number;
  totalCount: number;
}) {
  const router = useRouter();
  // Controlled so the box always matches the applied query — an uncontrolled
  // defaultValue kept the old text after "Clear search" (BUG-008).
  const [query, setQuery] = useState(q);
  useEffect(() => {
    setQuery(q);
  }, [q]);

  const apply = (nextQ: string, nextSort: SortKey) => {
    const params = new URLSearchParams();
    if (nextQ.trim()) params.set("q", nextQ.trim());
    if (nextSort !== "name-asc") params.set("sort", nextSort);
    const qs = params.toString();
    router.replace(`/centers/${centerId}${qs ? `?${qs}` : ""}`, { scroll: false });
  };

  return (
    <form
      role="search"
      aria-label="Search and sort athletes"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        apply(query, String(fd.get("sort") ?? "name-asc") as SortKey);
      }}
      className="flex flex-col gap-3 rounded-xl border bg-card p-3 sm:flex-row sm:items-center"
    >
      <div className="relative flex-1">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          type="search"
          name="q"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by name or participant ID…"
          aria-label="Search athletes"
          data-testid="center-search"
          className="pl-9 pr-9"
        />
        {query ? (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => {
              setQuery("");
              apply("", sort);
            }}
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      <div className="flex items-center gap-2">
        <label htmlFor="sort" className="sr-only">
          Sort athletes
        </label>
        <Select
          id="sort"
          name="sort"
          defaultValue={sort}
          data-testid="center-sort"
          onChange={(e) => {
            const form = e.currentTarget.form;
            if (form) form.requestSubmit();
          }}
          className="w-full sm:w-48"
        >
          {SORT_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
        <Button type="submit" size="sm" variant="secondary" className="shrink-0">
          Apply
        </Button>
      </div>

      <p className="text-xs text-muted-foreground sm:ml-auto sm:self-center" aria-live="polite">
        {resultCount === totalCount
          ? `${totalCount} athletes`
          : `${resultCount} of ${totalCount} athletes`}
      </p>
    </form>
  );
}
