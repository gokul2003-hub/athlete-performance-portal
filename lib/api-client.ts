/** Client-side API helper — always parses the { ok, data | error } envelope. */

export type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; message: string; code?: string; details?: unknown };

export type SendOtpData = {
  sent: true;
  message: string;
  devOtp?: string;
  expiresInSeconds: number;
  provider: string;
};

export type VerifyData = {
  redirect: string;
  participant: { id: string; participantId: string; name: string; role: string };
};

export async function apiPost<T>(path: string, body: unknown): Promise<ApiResult<T>> {
  try {
    const res = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      credentials: "same-origin",
    });
    let json: unknown = null;
    try {
      json = await res.json();
    } catch {
      json = null;
    }
    const envelope = json as
      | { ok: true; data: T }
      | { ok: false; error?: { code?: string; message?: string; details?: unknown } }
      | null;
    if (envelope && envelope.ok === true) {
      return { ok: true, data: envelope.data };
    }
    const message =
      envelope && envelope.ok === false && envelope.error?.message
        ? envelope.error.message
        : "Something went wrong. Please try again.";
    return {
      ok: false,
      message,
      code: envelope && envelope.ok === false ? envelope.error?.code : undefined,
      details: envelope && envelope.ok === false ? envelope.error?.details : undefined,
    };
  } catch {
    return { ok: false, message: "Network error. Please check your connection and try again." };
  }
}
