// The fragment preserves a deployment share link across Vercel's cookie redirect.
// The PM credential only appears on the PM view and is sent as a bearer token.
export type TrialView = "pm" | "crew" | "landscape" | "portrait";
export function trialLink(origin: string, id: string, view: TrialView, access: string, key = "") {
  const url = new URL(`/trial/${id}/${view}`, origin);
  const fragment = new URLSearchParams();
  if (access) {
    url.searchParams.set("_vercel_share", access);
    if (view !== "crew") fragment.set("access", access);
  }
  if (view === "pm" && key) fragment.set("key", key);
  url.hash = fragment.toString();
  return url.href;
}
export function accessDetails() {
  const url = new URL(window.location.href);
  const fragment = new URLSearchParams(url.hash.slice(1));
  return { access: fragment.get("access") || url.searchParams.get("_vercel_share") || "", key: fragment.get("key") || "" };
}
