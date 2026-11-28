type ParentMessage = { type: "storm-pm:can-leave"; requestId: string } | { type: "storm-pm:session"; requestId: string; token?: string };

export function readParentMessage(event: Pick<MessageEvent, "origin" | "source" | "data">, parent: Window, pmOrigin: string, jobKey: string): ParentMessage | null {
  const value = event.data;
  if (event.origin !== pmOrigin || event.source !== parent || !value || typeof value !== "object" || value.jobKey !== jobKey) return null;
  if (typeof value.requestId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(value.requestId)) return null;
  if (value.type === "storm-pm:can-leave") return { type: value.type, requestId: value.requestId };
  if (value.type === "storm-pm:session" && (value.token === undefined || typeof value.token === "string" && value.token.length <= 16384)) {
    return { type: value.type, requestId: value.requestId, token: value.token };
  }
  return null;
}
