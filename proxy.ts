import { NextResponse, type NextRequest } from "next/server";
import { getStormPmConfig, stormPmHeaders } from "./lib/storm-pm-contract";

// This preview ships only the trial surfaces, including when opened via a display QR.
export function proxy(request: NextRequest) {
  const trialOnly = process.env.VERCEL_ENV === "preview" && (process.env.GIFF_TRIAL_ONLY === "1" || process.env.VERCEL_GIT_COMMIT_REF === "codex/giff-shift-trial");
  const path = request.nextUrl.pathname;
  if (!trialOnly) {
    const response = NextResponse.next();
    if (/^\/integrations\/storm-pm(?:\/|$)/.test(path)) {
      for (const [name, value] of Object.entries(stormPmHeaders(getStormPmConfig()))) response.headers.set(name, value);
    }
    return response;
  }
  if (path === "/") return NextResponse.redirect(new URL("/trial", request.url));
  if (/^\/(trial|api\/trial|_next\/static)(\/|$)/.test(path) || ["/storm-logo.svg", "/icon.svg"].includes(path)) return NextResponse.next();
  if (path === "/_next/image" && request.nextUrl.searchParams.get("url") === "/storm-logo.svg") return NextResponse.next();
  return new NextResponse("Page unavailable in this trial.", { status: 404 });
}
