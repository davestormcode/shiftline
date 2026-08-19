import Image from "next/image";

export default function SiteSplash() {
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
