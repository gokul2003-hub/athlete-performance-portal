import { z } from "zod";
import { ApiError } from "./errors";
import { isSafeNextPath } from "./utils";

/** E.164 mobile: bare 10-digit Indian number (gets +91) or full +<cc><number>. */
export const e164Mobile = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s()-]/g, ""))
  .superRefine((v, ctx) => {
    const indian = /^\d{10}$/.test(v);
    const e164 = /^\+[1-9]\d{9,14}$/.test(v);
    if (!indian && !e164) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Enter a valid mobile number (10 digits or +91XXXXXXXXXX)",
      });
      return;
    }
  })
  .transform((v) => (/^\d{10}$/.test(v) ? `+91${v}` : v));

const cuidLike = z.string().trim().min(1).max(64);

export const registerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters")
    .max(80, "Name must be at most 80 characters")
    // Unicode letters (Tamil, diacritics, …) + combining marks; digits/symbols
    // still rejected — a Tamil Nadu portal must accept actual local names.
    .regex(
      /^\p{L}[\p{L}\p{M}\s.'-]*$/u,
      "Name may only contain letters (any language), spaces, dots, hyphens and apostrophes"
    ),
  mobile: e164Mobile,
  districtId: cuidLike,
  centerId: cuidLike,
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  mobile: e164Mobile,
});
export type LoginInput = z.infer<typeof loginSchema>;

export const verifySchema = z.object({
  mobile: e164Mobile,
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Enter the 6-digit code"),
  next: z
    .string()
    .trim()
    .max(200)
    // Parses the value instead of pattern-matching: rejects `//host`,
    // `/\evil.com`, control characters and off-origin targets (BUG-005).
    .refine(isSafeNextPath, "Invalid redirect target")
    .optional()
    .or(z.literal("")),
});
export type VerifyInput = z.infer<typeof verifySchema>;

/** Parse JSON body with a zod schema; throws ApiError(400). */
export async function parseBody<T>(
  request: Request,
  schema: z.ZodType<T>
): Promise<T> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    throw new ApiError(400, "VALIDATION_ERROR", "Request body must be valid JSON");
  }
  const result = schema.safeParse(raw);
  if (!result.success) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      "Please check the highlighted fields",
      result.error.issues
    );
  }
  return result.data;
}
