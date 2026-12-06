/* eslint-disable no-console */
/** `npm run test:whatsapp -- +91XXXXXXXXXX` — opt-in live test; no OTP/secrets printed. Real send. */
import { randomInt } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

function loadDotEnv(): void {
  const envPath = path.resolve(process.cwd(), ".env");
  if (!existsSync(envPath)) return;
  for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    if (!(key in process.env)) process.env[key] = value;
  }
}

async function main(): Promise<void> {
  loadDotEnv();
  const to = process.argv[2]?.trim();
  if (!to) { console.error("Usage: npm run test:whatsapp -- +91XXXXXXXXXX"); process.exit(2); }
  const { getWhatsAppProvider } = await import("../lib/whatsapp/index");
  const otp = String(randomInt(100000, 1000000)); // never printed/stored
  const res = await getWhatsAppProvider().sendOtp({ to, code: otp, ttlSeconds: 300 });
  void res;
  console.log("Test OTP submitted to provider; OTP not printed.");
}

main().catch((err) => { console.error(err instanceof Error ? `${err.name}: ${err.message}` : String(err)); process.exit(1); });
