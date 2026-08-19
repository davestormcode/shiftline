import Link from "next/link";
import StormBrand from "./storm-brand";
import SiteSplash from "./site-splash";
import ThemeToggle from "./theme-toggle";

export default function LandingPage() {
  return (
    <main className="landing-shell">
      <SiteSplash />
      <a className="skip-link" href="#landing-main">Skip to content</a>

      <section className="landing-hero" id="landing-main" tabIndex={-1}>
        <div className="landing-wordmark" aria-hidden="true">GIFF</div>

        <header className="landing-header">
          <Link className="brand landing-brand" href="/" aria-label="STORM GIFF home">
            <StormBrand />
          </Link>
          <div className="landing-header-status" aria-label="System status">
            <span className="landing-status-dot" aria-hidden="true" />
            Site operations live
          </div>
          <div className="landing-header-actions">
            <ThemeToggle />
            <Link className="landing-sign-in" href="/pm">PM sign in</Link>
          </div>
        </header>

        <div className="landing-hero-grid landing-hero-grid-simple">
          <div className="landing-copy">
            <p className="landing-kicker"><span>STORM</span> site task control</p>
            <h1>
              STORM<br />
              <em>GIFF</em>
            </h1>
            <p className="landing-intro">
              Site tasks. Clear owners. Nothing forgotten. One live running order that keeps every crew member moving.
            </p>
            <div className="landing-cta-row">
              <Link className="landing-primary" href="/pm">
                Open PM control room <span aria-hidden="true">→</span>
              </Link>
              <a className="landing-secondary" href="#how-it-works">See how it works</a>
            </div>
          </div>

        </div>

        <div className="landing-hero-foot">
          <span>Built for the final mile on site</span>
          <span aria-hidden="true">Scroll to see the system ↓</span>
        </div>
      </section>

      <section className="landing-how" id="how-it-works" aria-labelledby="landing-how-title">
        <div className="landing-how-heading">
          <p className="landing-kicker"><span>01—03</span> The GIFF method</p>
          <h2 id="landing-how-title">One shared view.<br />Zero loose ends.</h2>
        </div>
        <ol className="landing-step-list">
          <li>
            <span>01</span>
            <div><strong>Set the running order</strong><p>Put the important work first and add exactly what the crew needs to know.</p></div>
          </li>
          <li>
            <span>02</span>
            <div><strong>Name the owner</strong><p>Every task has a clear person or team responsible for getting it over the line.</p></div>
          </li>
          <li>
            <span>03</span>
            <div><strong>Watch it turn green</strong><p>The board updates live as the crew signs off tasks and the GIFF reaches 100%.</p></div>
          </li>
        </ol>
      </section>

      <footer className="landing-footer">
        <StormBrand className="footer-storm-brand" />
        <p>Site tasks. Clear owners. Nothing forgotten.</p>
        <Link href="/pm">Enter PM control <span aria-hidden="true">→</span></Link>
      </footer>
    </main>
  );
}
