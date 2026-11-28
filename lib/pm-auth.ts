import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

const sessionCookieName = "shiftline_pm_session";
const sessionMessage = "shiftline-pm-session-v1";

function accessCode() {
  return process.env.PM_ACCESS_CODE?.trim() ?? "";
}

function digest(value: string) {
  return createHmac("sha256", accessCode()).update(value).digest();
}

export function isPmAccessConfigured() {
  return accessCode().length >= 5;
}

export function verifyPmAccessCode(candidate: string) {
  if (!isPmAccessConfigured()) return false;
  return timingSafeEqual(digest(candidate.trim()), digest(accessCode()));
}

function expectedSessionToken() {
  return digest(sessionMessage).toString("base64url");
}

export async function hasPmSession() {
  if (!isPmAccessConfigured()) return false;
  const cookieStore = await cookies();
  const received = cookieStore.get(sessionCookieName)?.value ?? "";
  const expected = expectedSessionToken();
  if (received.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(received), Buffer.from(expected));
}

export const pmSessionCookie = {
  name: sessionCookieName,
  value: expectedSessionToken,
  options: {
    httpOnly: true,
    sameSite: "strict" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 12,
  },
};
