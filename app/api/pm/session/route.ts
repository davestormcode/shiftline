import { NextResponse } from "next/server";
import {
  hasPmSession,
  isPmAccessConfigured,
  pmSessionCookie,
  verifyPmAccessCode,
} from "../../../../lib/pm-auth";
import {
  clearLoginFailures,
  loginIdentifier,
  pmLoginWindowMinutes,
  readLoginLimit,
  recordLoginFailure,
} from "../../../../lib/pm-rate-limit";

export const runtime = "nodejs";

const noStoreHeaders = { "Cache-Control": "private, no-store, max-age=0" };

export async function GET() {
  return NextResponse.json(
    {
      authenticated: await hasPmSession(),
      configured: isPmAccessConfigured(),
    },
    { headers: noStoreHeaders }
  );
}

export async function POST(request: Request) {
  if (!isPmAccessConfigured()) {
    return NextResponse.json(
      { error: "PM access has not been configured yet." },
      { status: 503, headers: noStoreHeaders }
    );
  }

  if (await hasPmSession()) {
    return NextResponse.json({ authenticated: true }, { headers: noStoreHeaders });
  }

  const identifierHash = loginIdentifier(request);
  const limit = await readLoginLimit(identifierHash);
  if (limit.locked) {
    const minutes = Math.max(1, Math.ceil(limit.retryAfterSeconds / 60));
    return NextResponse.json(
      { error: `Too many failed attempts. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`, retryAfterSeconds: limit.retryAfterSeconds },
      { status: 429, headers: { ...noStoreHeaders, "Retry-After": String(limit.retryAfterSeconds) } }
    );
  }

  const payload = (await request.json().catch(() => null)) as { accessCode?: unknown } | null;
  const candidate = typeof payload?.accessCode === "string" ? payload.accessCode : "";

  if (!verifyPmAccessCode(candidate)) {
    const failure = await recordLoginFailure(identifierHash);
    const message = failure.locked
      ? `Too many failed attempts. Try again in ${pmLoginWindowMinutes} minutes.`
      : `That PM access code is not recognised. ${failure.attemptsRemaining} attempt${failure.attemptsRemaining === 1 ? "" : "s"} remaining.`;
    return NextResponse.json(
      { error: message, retryAfterSeconds: failure.retryAfterSeconds },
      { status: failure.locked ? 429 : 401, headers: failure.locked ? { ...noStoreHeaders, "Retry-After": String(failure.retryAfterSeconds) } : noStoreHeaders }
    );
  }

  await clearLoginFailures(identifierHash);

  const response = NextResponse.json({ authenticated: true }, { headers: noStoreHeaders });
  response.cookies.set(
    pmSessionCookie.name,
    pmSessionCookie.value(),
    pmSessionCookie.options
  );
  return response;
}

export async function DELETE() {
  const response = NextResponse.json({ authenticated: false }, { headers: noStoreHeaders });
  response.cookies.set(pmSessionCookie.name, "", {
    ...pmSessionCookie.options,
    maxAge: 0,
  });
  return response;
}
