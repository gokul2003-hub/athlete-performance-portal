"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Loader2, LogIn } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiPost, type SendOtpData } from "@/lib/api-client";
import { fieldErrors } from "@/lib/form";
import { isSafeNextPath } from "@/lib/utils";
import { OtpStep } from "./otp-step";

type Step = "mobile" | "otp";

export function LoginForm({ nextPath }: { nextPath?: string }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>("mobile");
  const [mobile, setMobile] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [sendData, setSendData] = useState<SendOtpData | null>(null);

  const sendOtp = async (): Promise<{ ok: true; data: SendOtpData } | { ok: false; message: string }> => {
    const res = await apiPost<SendOtpData>("/api/auth/login", { mobile });
    if (!res.ok) {
      // Surface zod field issues (e.g. invalid mobile) on the field itself —
      // the banner alone pointed at nothing highlighted (BUG-014).
      setErrors(fieldErrors(res.details));
      return { ok: false, message: res.message };
    }
    setErrors({});
    setSendData(res.data);
    return res;
  };

  const submitMobile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    setErrors({});
    const res = await sendOtp();
    setBusy(false);
    if (res.ok) {
      setStep("otp");
      return;
    }
    setError(res.message);
  };

  if (step === "otp" && sendData) {
    return (
      <OtpStep
        mobile={formatForDisplay(mobile)}
        message={sendData.message}
        devOtp={sendData.devOtp}
        provider={sendData.provider}
        onResend={sendOtp}
        onBack={() => {
          setStep("mobile");
          setSendData(null);
        }}
        onVerified={(redirect) => {
          // Same parser as the server schema — rejects `//host`, `/\evil.com`,
          // control characters and off-origin targets (BUG-005).
          const target = isSafeNextPath(nextPath) ? nextPath : redirect;
          router.push(target);
          router.refresh();
        }}
      />
    );
  }

  return (
    <form onSubmit={submitMobile} className="space-y-4" noValidate>
      <div className="space-y-2">
        <Label htmlFor="mobile">Mobile number</Label>
        <div className="flex">
          <span
            aria-hidden="true"
            className="inline-flex h-10 items-center rounded-l-md border border-r-0 border-input bg-muted px-3 text-sm text-muted-foreground"
          >
            +91
          </span>
          <Input
            id="mobile"
            data-testid="login-mobile"
            value={mobile}
            onChange={(e) => setMobile(e.target.value.replace(/[^\d+]/g, ""))}
            placeholder="98765 43210"
            inputMode="tel"
            autoComplete="tel-national"
            aria-invalid={Boolean(errors.mobile)}
            aria-describedby={errors.mobile ? "mobile-error" : undefined}
            className="h-10 rounded-l-none"
            maxLength={14}
          />
        </div>
        {errors.mobile ? (
          <p id="mobile-error" role="alert" className="text-xs text-destructive">
            {errors.mobile}
          </p>
        ) : null}
      </div>

      {error ? (
        <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <Button type="submit" className="w-full" disabled={busy} data-testid="send-otp-button">
        {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : <LogIn className="mr-2 h-4 w-4" aria-hidden="true" />}
        {busy ? "Sending code…" : "Send WhatsApp code"}
      </Button>

      <p className="text-center text-sm text-muted-foreground">
        New athlete?{" "}
        <Link href="/register" className="font-medium text-primary underline-offset-4 hover:underline">
          Register here
        </Link>
      </p>
    </form>
  );
}

function formatForDisplay(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 10) return `+91 ${digits}`;
  if (raw.startsWith("+")) return raw;
  return `+91 ${digits}`;
}

