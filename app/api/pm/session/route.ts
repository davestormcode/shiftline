import { NextResponse } from "next/server";
import {
  hasPmSession,
  isPmAccessConfigured,
  pmSessionCookie,
  verifyPmAccessCode,
} from "../../../../lib/pm-auth";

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

  const payload = (await request.json().catch(() => null)) as { accessCode?: unknown } | null;
  const candidate = typeof payload?.accessCode === "string" ? payload.accessCode : "";

  if (!verifyPmAccessCode(candidate)) {
    return NextResponse.json(
      { error: "That PM access code is not recognised." },
      { status: 401, headers: noStoreHeaders }
    );
  }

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
