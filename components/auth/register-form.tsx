"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Loader2, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { apiPost, type SendOtpData } from "@/lib/api-client";
import { fieldErrors } from "@/lib/form";
import { isSafeNextPath } from "@/lib/utils";
import { OtpStep } from "./otp-step";

type District = { id: string; name: string; code: string };
type Center = { id: string; name: string; districtId: string };

type Props = { districts: District[]; centers: Center[] };

export function RegisterForm({ districts, centers }: Props) {
  const router = useRouter();
  const [step, setStep] = useState<"details" | "otp">("details");
  const [name, setName] = useState("");
  const [mobile, setMobile] = useState("");
  const [districtId, setDistrictId] = useState("");
  const [centerId, setCenterId] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sendData, setSendData] = useState<SendOtpData | null>(null);

  const visibleCenters = useMemo(
    () => centers.filter((c) => c.districtId === districtId),
    [centers, districtId]
  );

  const sendOtp = async (): Promise<{ ok: true; data: SendOtpData } | { ok: false; message: string }> => {
    const res = await apiPost<SendOtpData>("/api/auth/register", {
      name,
      mobile,
      districtId,
      centerId,
    });
    if (!res.ok) {
      setErrors(fieldErrors(res.details));
      return { ok: false, message: res.message };
    }
    setErrors({});
    setSendData(res.data);
    return res;
  };

  const submitDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setFormError(null);
    setErrors({});

    // Light client-side feedback; the server schema is authoritative.
    const local: Record<string, string> = {};
    if (name.trim().length < 2) local.name = "Please enter your full name.";
    const digits = mobile.replace(/\D/g, "");
    if (!(digits.length === 10 || (mobile.startsWith("+") && digits.length >= 10))) {
      local.mobile = "Enter a valid 10-digit mobile number.";
    }
    if (!districtId) local.districtId = "Select your district.";
    if (!centerId) local.centerId = "Select your assessment center.";
    if (Object.keys(local).length > 0) {
      setErrors(local);
      setBusy(false);
      return;
    }

    const res = await sendOtp();
    setBusy(false);
    if (res.ok) setStep("otp");
    else setFormError(res.message);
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
          setStep("details");
          setSendData(null);
        }}
        onVerified={(redirect) => {
          // Parsed, not pattern-matched: `/\evil.com` is an open redirect in
          // browsers even though it "starts with /" (BUG-005).
          router.push(isSafeNextPath(redirect) ? redirect : "/districts");
          router.refresh();
        }}
      />
    );
  }

  return (
    <form onSubmit={submitDetails} className="space-y-4" noValidate>
      <div className="space-y-2">
        <Label htmlFor="name">Participant name</Label>
        <Input
          id="name"
          data-testid="register-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Aarav Krishnan"
          autoComplete="name"
          aria-invalid={Boolean(errors.name)}
          aria-describedby={errors.name ? "name-error" : undefined}
        />
        {errors.name ? (
          <p id="name-error" role="alert" className="text-xs text-destructive">
            {errors.name}
          </p>
        ) : null}
      </div>

      <div className="space-y-2">
        <Label htmlFor="reg-mobile">Mobile number (WhatsApp)</Label>
        <div className="flex">
          <span
            aria-hidden="true"
            className="inline-flex h-10 items-center rounded-l-md border border-r-0 border-input bg-muted px-3 text-sm text-muted-foreground"
          >
            +91
          </span>
          <Input
            id="reg-mobile"
            data-testid="register-mobile"
            value={mobile}
            onChange={(e) => setMobile(e.target.value.replace(/[^\d+]/g, ""))}
            placeholder="98765 43210"
            inputMode="tel"
            autoComplete="tel-national"
            aria-invalid={Boolean(errors.mobile)}
            aria-describedby={errors.mobile ? "reg-mobile-error" : undefined}
            className="h-10 rounded-l-none"
            maxLength={14}
          />
        </div>
        {errors.mobile ? (
          <p id="reg-mobile-error" role="alert" className="text-xs text-destructive">
            {errors.mobile}
          </p>
        ) : null}
      </div>

      <div className="space-y-2">
        <Label htmlFor="district">District</Label>
        <Select
          id="district"
          data-testid="register-district"
          value={districtId}
          onChange={(e) => {
            setDistrictId(e.target.value);
            setCenterId("");
          }}
          aria-invalid={Boolean(errors.districtId)}
          aria-describedby={errors.districtId ? "district-error" : undefined}
        >
          <option value="">Select district…</option>
          {districts.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name} ({d.code})
            </option>
          ))}
        </Select>
        {errors.districtId ? (
          <p id="district-error" role="alert" className="text-xs text-destructive">
            {errors.districtId}
          </p>
        ) : null}
      </div>

      <div className="space-y-2">
        <Label htmlFor="center">Assessment center / venue</Label>
        <Select
          id="center"
          data-testid="register-center"
          value={centerId}
          onChange={(e) => setCenterId(e.target.value)}
          disabled={!districtId}
          aria-invalid={Boolean(errors.centerId)}
          aria-describedby={errors.centerId ? "center-error" : undefined}
        >
          <option value="">
            {districtId ? "Select center…" : "Choose a district first"}
          </option>
          {visibleCenters.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
        {errors.centerId ? (
          <p id="center-error" role="alert" className="text-xs text-destructive">
            {errors.centerId}
          </p>
        ) : null}
      </div>

      {formError ? (
        <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {formError}
        </p>
      ) : null}

      <Button type="submit" className="w-full" disabled={busy} data-testid="register-submit">
        {busy ? (
          <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
        ) : (
          <UserPlus className="mr-2 h-4 w-4" aria-hidden="true" />
        )}
        {busy ? "Sending code…" : "Register & send WhatsApp code"}
      </Button>

      <p className="text-center text-sm text-muted-foreground">
        Already registered?{" "}
        <Link href="/login" className="font-medium text-primary underline-offset-4 hover:underline">
          Sign in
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

