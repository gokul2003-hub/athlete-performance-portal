import type { ApiResult } from "./api-client";

export { apiPost, type ApiResult, type SendOtpData, type VerifyData } from "./api-client";

/** Map zod issue array (from the API `details`) to { field: message }. */
export function fieldErrors(details: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!Array.isArray(details)) return out;
  for (const raw of details) {
    const issue = raw as { path?: unknown; message?: unknown };
    if (Array.isArray(issue.path) && issue.path.length > 0 && typeof issue.message === "string") {
      out[String(issue.path[0])] = issue.message;
    }
  }
  return out;
}

export function isOk<T>(r: ApiResult<T>): r is Extract<ApiResult<T>, { ok: true }> {
  return r.ok;
}
