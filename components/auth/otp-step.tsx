"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, ShieldCheck, ArrowLeft, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { apiPost, type SendOtpData, type VerifyData } from "@/lib/api-client";

type Props = {
  mobile: string;
  message: string;
  /** Active provider name; DEV MODE banner shows ONLY when "dev". */
  provider?: string;
  devOtp?: string;
  onResend: () => Promise<{ ok: true; data: SendOtpData } | { ok: false; message: string }>;
  onVerified: (redirect: string) => void;
  onBack: () => void;
};

const RESEND_COOLDOWN = 30;

/** Step 2 of both flows: enter the 6-digit WhatsApp OTP. */
export function OtpStep({ mobile, message, provider, devOtp: initialDevOtp, onResend, onVerified, onBack }: Props) {
  const isDev = provider === "dev";
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(message);
  const [devOtp, setDevOtp] = useState<string | undefined>(initialDevOtp);
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(RESEND_COOLDOWN);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setInterval(() => setCooldown((c) => (c > 0 ? c - 1 : 0)), 1000);
    return () => clearInterval(t);
  }, [cooldown]);

  const submit = useCallback(async () => {
    if (busy) return;
    if (!/^\d{6}$/.test(code)) {
      setError("Enter the 6-digit code sent to your WhatsApp.");
      return;
    }
    setBusy(true);
    setError(null);
    const res = await apiPost<VerifyData>("/api/auth/verify", { mobile, code });
    if (res.ok) {
      onVerified(res.data.redirect);
      return;
    }
    setBusy(false);
    setError(res.message);
    setCode("");
    inputRef.current?.focus();
  }, [busy, code, mobile, onVerified]);

  const resend = useCallback(async () => {
    if (resending || cooldown > 0) return;
    setResending(true);
    setError(null);
    const res = await onResend();
    setResending(false);
    if (res.ok) {
      setInfo(res.data.message);
      setDevOtp(res.data.devOtp);
      setCooldown(RESEND_COOLDOWN);
      setCode("");
      inputRef.current?.focus();
    } else {
      setError(res.message);
    }
  }, [cooldown, onResend, resending]);

  return (
    <div className="space-y-4">
      <Alert variant="default" className="border-primary/30 bg-primary/5">
        <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
        <AlertTitle>{isDev ? "Check your WhatsApp" : "OTP sent to your WhatsApp"}</AlertTitle>
        <AlertDescription>{info}</AlertDescription>
      </Alert>

      {/* DEV MODE banner is shown ONLY when the provider is `dev`. */}
      {isDev && devOtp ? (
        <Alert
          variant="warning"
          role="status"
          data-testid="dev-mode-banner"
          className="border-warning bg-warning/10"
        >
          <span
            aria-hidden="true"
            className="flex h-4 w-4 items-center justify-center rounded-full bg-warning text-[10px] font-black text-warning-foreground"
          >
            !
          </span>
          <AlertTitle>DEV MODE — WhatsApp is not actually sent</AlertTitle>
          <AlertDescription>
            Your verification code is{" "}
            <strong className="font-mono text-base tracking-widest" data-testid="dev-otp">
              {devOtp}
            </strong>{" "}
            (valid 5 minutes).
          </AlertDescription>
        </Alert>
      ) : null}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
        className="space-y-4"
      >
        <div className="space-y-2">
          <Label htmlFor="otp-code">6-digit code</Label>
          <Input
            id="otp-code"
            ref={inputRef}
            data-testid="otp-input"
            value={code}
            onChange={(e) => {
              const v = e.target.value.replace(/\D/g, "").slice(0, 6);
              setCode(v);
              if (error) setError(null);
            }}
            inputMode="numeric"
            autoComplete="one-time-code"
            aria-describedby="otp-help"
            placeholder="••••••"
            className="h-12 text-center font-mono text-xl tracking-[0.5em]"
            maxLength={6}
          />
          <p id="otp-help" className="text-xs text-muted-foreground">
            Sent to {mobile}. The code expires in 5 minutes.
          </p>
        </div>

        {error ? (
          <p
            role="alert"
            data-testid="otp-error"
            className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            {error}
          </p>
        ) : null}

        <Button type="submit" className="w-full" disabled={busy} data-testid="verify-button">
          {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : null}
          {busy ? "Verifying…" : "Verify & continue"}
        </Button>
      </form>

      <div className="flex items-center justify-between gap-2 text-sm">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-11 items-center gap-1 rounded-md px-2 py-2.5 text-muted-foreground hover:text-foreground underline-offset-4 hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Change number
        </button>
        <button
          type="button"
          onClick={() => void resend()}
          disabled={cooldown > 0 || resending}
          data-testid="resend-button"
          className="inline-flex min-h-11 items-center gap-1 rounded-md px-2 py-2.5 text-primary underline-offset-4 hover:underline disabled:text-muted-foreground disabled:no-underline"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${resending ? "animate-spin" : ""}`} aria-hidden="true" />
          {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend code"}
        </button>
      </div>
    </div>
  );
}
