"use client";

import Image from "next/image";
import { useEffect, useState } from "react";

const splashSessionKey = "storm-giff-splash-seen:v1";

export default function SiteSplash() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const alreadySeen = window.sessionStorage.getItem(splashSessionKey) === "true";
    if (reducedMotion || alreadySeen) return;

    window.sessionStorage.setItem(splashSessionKey, "true");
    const showTimer = window.setTimeout(() => setVisible(true), 0);
    const timer = window.setTimeout(() => setVisible(false), 1_850);
    return () => {
      window.clearTimeout(showTimer);
      window.clearTimeout(timer);
    };
  }, []);

  if (!visible) return null;

  return (
    <div className="giff-site-splash" data-testid="site-splash" aria-hidden="true">
      <div className="giff-site-splash-grid" />
      <div className="giff-site-splash-glow" />
      <div className="giff-site-splash-centre">
        <div className="giff-site-splash-logo-frame">
          <span className="giff-site-splash-scan" />
          <Image
            className="giff-site-splash-logo"
            src="/storm-logo.svg"
            alt=""
            width={544}
            height={127}
            priority
          />
        </div>
        <div className="giff-site-splash-product"><i /> GIFF</div>
        <div className="giff-site-splash-rule"><span /></div>
        <p>Site task control</p>
      </div>
      <span className="giff-site-splash-corner giff-site-splash-corner-left" />
      <span className="giff-site-splash-corner giff-site-splash-corner-right" />
    </div>
  );
}
