/**
 * Consistent API result envelope.
 * Success: { ok: true, data }
 * Failure: { ok: false, error: { code, message, details? } }
 */
import { NextResponse } from "next/server";

export type ApiErrorBody = {
  ok: false;
  error: { code: string; message: string; details?: unknown };
};

export type ApiSuccess<T> = { ok: true; data: T };

export const ERROR_CODES = {
  VALIDATION_ERROR: "VALIDATION_ERROR",
  UNAUTHORIZED: "UNAUTHORIZED",
  FORBIDDEN: "FORBIDDEN",
  NOT_FOUND: "NOT_FOUND",
  CONFLICT: "CONFLICT",
  RATE_LIMITED: "RATE_LIMITED",
  INVALID_OTP: "INVALID_OTP",
  PROVIDER_ERROR: "PROVIDER_ERROR",
  INTERNAL: "INTERNAL",
  BAD_REQUEST: "BAD_REQUEST",
} as const;

export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];

export function ok<T>(data: T, status = 200): NextResponse<ApiSuccess<T>> {
  return NextResponse.json({ ok: true, data }, { status });
}

export function fail(
  status: number,
  code: ErrorCode | string,
  message: string,
  details?: unknown
): NextResponse<ApiErrorBody> {
  return NextResponse.json(
    { ok: false, error: { code, message, ...(details === undefined ? {} : { details }) } },
    { status }
  );
}

/** Thrown inside handlers; caught by `handleApi` wrapper. */
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: ErrorCode | string,
    message: string,
    public details?: unknown
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/**
 * Wrap a route-handler so every error leaves in the same envelope.
 * Never leaks internal messages in production for 5xx errors.
 */
export function handleApi<T>(fn: () => Promise<T>): Promise<NextResponse> {
  return (async () => {
    try {
      const data = await fn();
      return ok(data);
    } catch (err) {
      if (err instanceof ApiError) {
        return fail(err.status, err.code, err.message, err.details);
      }
      // eslint-disable-next-line no-console
      console.error("[api] unhandled error:", err);
      const isProd = process.env.NODE_ENV === "production";
      return fail(
        500,
        ERROR_CODES.INTERNAL,
        isProd ? "Something went wrong. Please try again." : String((err as Error)?.message ?? err)
      );
    }
  })();
}

/** Zod error -> validation failure envelope. */
export function zodDetails(error: { issues: unknown }): unknown {
  return error.issues;
}
