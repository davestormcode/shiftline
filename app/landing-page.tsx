import Link from "next/link";
import StormBrand from "./storm-brand";
import ThemeToggle from "./theme-toggle";

const previewTasks = [
  { number: "01", priority: "High priority", title: "Clear the loading bay", owner: "RY", state: "done" },
  { number: "02", priority: "High priority", title: "Final lighting focus", owner: "LS", state: "live" },
  { number: "03", priority: "Standard", title: "Dress client registration", owner: "AM", state: "queued" },
] as const;

export default function LandingPage() {
  return (
    <main className="landing-shell">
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

        <div className="landing-hero-grid">
          <div className="landing-copy">
            <p className="landing-kicker"><span>STORM</span> site task control</p>
            <h1>
              Get the site<br />
              <em>finished.</em>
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

          <div className="landing-board-wrap" aria-label="Example live GIFF task board">
            <div className="landing-board-glow" aria-hidden="true" />
            <section className="landing-board">
              <header className="landing-board-header">
                <div>
                  <p>Live STORM GIFF</p>
                  <h2>Show open</h2>
                </div>
                <div className="landing-board-pm">
                  <span>PM</span>
                  <strong>DA</strong>
                </div>
              </header>

              <div className="landing-progress-copy">
                <span>Team progress</span>
                <strong>68%</strong>
              </div>
              <div className="landing-progress-track" aria-hidden="true">
                <span />
              </div>

              <ol className="landing-task-list">
                {previewTasks.map((task) => (
                  <li className={`landing-task landing-task-${task.state}`} key={task.number}>
                    <span className="landing-task-number" aria-hidden="true">
                      {task.state === "done" ? "✓" : task.number}
                    </span>
                    <div>
                      <p>{task.priority}</p>
                      <h3>{task.title}</h3>
                    </div>
                    <span className="landing-task-owner" aria-label={`Assigned to ${task.owner}`}>{task.owner}</span>
                  </li>
                ))}
              </ol>

              <footer className="landing-board-footer">
                <span><i aria-hidden="true" /> Live crew updates</span>
                <strong>03 remaining</strong>
              </footer>
            </section>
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
