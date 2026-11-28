"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { readParentMessage } from "@/lib/storm-pm-message";

type SessionState = "connected" | "renewing" | "unavailable";
type Options = { eventId: string; jobKey: string; pmOrigin: string; expiresAt: number; canLeave: () => boolean };

export function usePmBridge({ eventId, jobKey, pmOrigin, expiresAt, canLeave }: Options) {
  const [session, setSession] = useState<SessionState>("connected");
  const renewRef = useRef<(manual: boolean) => void>(() => {});
  const renew = useCallback((manual = false) => renewRef.current(manual), []);
  useEffect(() => {
    const parent = window.parent;
    let pending: string | null = null;
    let redeeming = false;
    let failed = false;
    let announcesReady = false;
    let timeout: number;
    let scheduled: number;
    let attempt: AbortController | null = null;
    const post = (message: object) => { if (parent !== window) parent.postMessage({ ...message, jobKey }, pmOrigin); };
    const ready = () => {
      if (!announcesReady) post({ type: "storm-giff:ready", available: true });
      announcesReady = true;
    };
    function finish(success: boolean, expiry?: number) {
      window.clearTimeout(timeout);
      attempt?.abort();
      attempt = null;
      pending = null;
      redeeming = false;
      failed = !success;
      setSession(success ? "connected" : "unavailable");
      if (success && expiry !== undefined) {
        schedule(expiry);
        ready();
      } else if (!announcesReady) {
        post({ type: "storm-giff:ready", available: false, error: "GIFF could not reconnect. Reopen the job in STORM PM." });
      }
    }
    function request(manual: boolean) {
      if (pending || (failed && !manual)) return;
      window.clearTimeout(scheduled);
      pending = crypto.randomUUID();
      setSession("renewing");
      timeout = window.setTimeout(() => finish(false), 20000);
      post({ type: "storm-giff:renew", requestId: pending });
    }
    function schedule(expiry: number) {
      const remaining = Math.max(0, expiry * 1000 - Date.now());
      // At the absolute session deadline, wait for expiry rather than repeatedly
      // asking for extensions that could only return the same deadline.
      const advance = remaining > 125000 ? 120000 : 0;
      scheduled = window.setTimeout(() => request(false), remaining - advance);
    }
    async function receive(event: MessageEvent) {
      if (parent === window) return;
      const data = readParentMessage(event, parent, pmOrigin, jobKey);
      if (!data) return;
      if (data.type === "storm-pm:can-leave") {
        post({ type: "storm-giff:can-leave", requestId: data.requestId, allowed: canLeave() });
        return;
      }
      if (data.requestId !== pending || redeeming) return;
      if (!data.token) { finish(false); return; }
      redeeming = true;
      attempt = new AbortController();
      try {
        const response = await fetch("/integrations/storm-pm/renew", {
          method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ token: data.token, eventId }), cache: "no-store", signal: attempt.signal,
        });
        const receipt = await response.json();
        if (pending !== data.requestId) return;
        if (!response.ok || !Number.isSafeInteger(receipt.expiresAt) || receipt.expiresAt * 1000 <= Date.now()) {
          finish(false);
        } else {
          finish(true, receipt.expiresAt);
        }
      } catch { if (pending === data.requestId) finish(false); }
    }
    function beforeUnload(event: BeforeUnloadEvent) {
      if (!canLeave()) { event.preventDefault(); event.returnValue = ""; }
    }
    renewRef.current = request;
    window.addEventListener("message", receive);
    window.addEventListener("beforeunload", beforeUnload);
    if (expiresAt * 1000 > Date.now()) ready();
    schedule(expiresAt);
    return () => {
      renewRef.current = () => {};
      pending = null;
      attempt?.abort();
      window.clearTimeout(timeout);
      window.clearTimeout(scheduled);
      window.removeEventListener("message", receive);
      window.removeEventListener("beforeunload", beforeUnload);
    };
  }, [eventId, jobKey, pmOrigin, expiresAt, canLeave]);
  return { session, renew };
}
