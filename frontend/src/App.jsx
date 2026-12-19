import { useEffect, useState } from "react";
import {
  ArrowRight,
  Ban,
  BookOpen,
  Brain,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Database,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

async function apiFetch(path, options = {}) {
  const res = await fetch(path, {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || `Request failed (${res.status})`);
  }
  return data;
}

function cleanPlainText(text) {
  if (!text) return "";
  return text
    .replace(/#{1,6}\s*/g, "")
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .trim();
}

const STARTER_REFERENCES = [
  {
    service: "checkout-api",
    date: "Dec 5 · SEV-1",
    rule: "Always run SHOW POOLS in PgBouncer before touching Redis. Flushing Redis wasted 35 minutes.",
    owner: "Priya Nair",
    presetId: "checkout-pool",
  },
  {
    service: "payments-gateway",
    date: "Dec 8 · SEV-1",
    rule: "Never autoscale above 6 replicas during Stripe 429s. Pause reconciliation-cron and cap WORKER_CONCURRENCY=6.",
    owner: "Rohan Kulkarni",
    presetId: "payments-lag",
  },
  {
    service: "auth-worker",
    date: "Dec 9 · SEV-1",
    rule: "Check vault-agent sidecar exit codes (OOM 137) before restarting auth pods on 401 spikes.",
    owner: "Ananya Verma",
    presetId: "auth-jwks",
  },
  {
    service: "notifications-worker",
    date: "New Service",
    rule: "No past incidents stored yet. Run comparison once, then use Teach New Solution to test live learning.",
    owner: "Live Demo",
    presetId: "notifications-cold",
  },
];

function ResultCard({ title, subtitle, badge, solidBadge, data, featured }) {
  if (!data) return null;
  return (
    <div className={`result-card ${featured ? "featured" : ""}`}>
      <div className="result-head">
        <div>
          <div className="result-title">{title}</div>
          <div className="result-sub">{subtitle}</div>
        </div>
        <span className={`tag ${solidBadge ? "solid" : ""}`}>{badge}</span>
      </div>

      <div className="result-body">
        <div>
          <div className="block-label">Likely Cause</div>
          <div className="summary-box">{data.likely_root_cause}</div>
        </div>

        <div>
          <div className="block-label">Recommended Steps</div>
          <ol className="step-list">
            {(data.immediate_actions || []).map((step, i) => (
              <li key={i} className="step-item">
                <span className="step-num">{i + 1}</span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
        </div>

        {data.avoid_actions?.length > 0 ? (
          <div>
            <div className="block-label">What to Avoid</div>
            <ul className="callout-list">
              {data.avoid_actions.map((item, i) => (
                <li key={i} className="callout-item">
                  <Ban size={14} className="callout-icon" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {data.team_preferences?.length > 0 ? (
          <div>
            <div className="block-label">Team Rules</div>
            <ul className="callout-list">
              {data.team_preferences.map((item, i) => (
                <li key={i} className="callout-item">
                  <ShieldCheck size={14} className="callout-icon" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export default function App() {
  const [tab, setTab] = useState("assistant");
  const [health, setHealth] = useState({ status: "checking", bank_id: "" });
  const [presets, setPresets] = useState([]);
  const [selectedPreset, setSelectedPreset] = useState("");

  const [service, setService] = useState("checkout-api");
  const [severity, setSeverity] = useState("SEV-1");
  const [alertText, setAlertText] = useState("");
  const [presetHint, setPresetHint] = useState("");

  const [loading, setLoading] = useState(false);
  const [analysis, setAnalysis] = useState(null);
  const [error, setError] = useState("");
  const [showDetails, setShowDetails] = useState(false);

  const [showTeach, setShowTeach] = useState(false);
  const [rootCause, setRootCause] = useState("");
  const [failedAttempts, setFailedAttempts] = useState("");
  const [resolution, setResolution] = useState("");
  const [engineer, setEngineer] = useState("Akshay Kumar");
  const [teamRule, setTeamRule] = useState("");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");

  const [memories, setMemories] = useState([]);
  const [loadingMemories, setLoadingMemories] = useState(false);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");

  useEffect(() => {
    apiFetch("/api/health")
      .then((d) => setHealth(d))
      .catch(() => setHealth({ status: "error", bank_id: "offline" }));

    apiFetch("/api/presets")
      .then((d) => {
        const list = d.presets || [];
        setPresets(list);
        if (list.length > 0) applyPreset(list[0]);
      })
      .catch(() => {});
  }, []);

  function applyPreset(p) {
    setSelectedPreset(p.id);
    setService(p.service);
    setSeverity(p.severity);
    setAlertText(p.alert_text);
    setPresetHint(p.hint || "");
    setNotice("");
    if (p.id === "notifications-cold") {
      setRootCause(
        "Marketing batch worker opened 120 parallel SMTP connections, hitting the 25-connection limit."
      );
      setFailedAttempts("Restarting pods re-queued the same burst immediately.");
      setResolution("Set SMTP_MAX_CONCURRENT=15 and enable rate limiting in workers/mailer.py.");
      setTeamRule("Always keep SMTP_MAX_CONCURRENT=15 when marketing batch jobs run.");
    } else {
      setRootCause("");
      setFailedAttempts("");
      setResolution("");
      setTeamRule("");
    }
  }

  async function handleAnalyze(e) {
    if (e) e.preventDefault();
    setError("");
    setNotice("");
    setLoading(true);
    setShowDetails(false);
    try {
      const data = await apiFetch("/api/analyze", {
        method: "POST",
        body: JSON.stringify({
          service,
          severity,
          alert_text: alertText,
          include_baseline: true,
        }),
      });
      setAnalysis(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleTeach(e) {
    e.preventDefault();
    setError("");
    setSaving(true);
    try {
      const res = await apiFetch("/api/resolve", {
        method: "POST",
        body: JSON.stringify({
          service,
          severity,
          summary: alertText,
          root_cause: rootCause,
          failed_attempts: failedAttempts,
          resolution,
          engineer,
          preferences_or_rule: teamRule,
        }),
      });
      setNotice(`Saved lesson (${res.document_id}) to Hindsight memory.`);
      setShowTeach(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function loadMemories() {
    setLoadingMemories(true);
    setError("");
    try {
      const data = await apiFetch("/api/memories?limit=50");
      setMemories(data.items || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingMemories(false);
    }
  }

  useEffect(() => {
    if (tab === "memory") loadMemories();
  }, [tab]);

  const filteredMemories = memories.filter((m) => {
    if (typeFilter !== "all" && (m.type || "").toLowerCase() !== typeFilter) {
      return false;
    }
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      (m.text || "").toLowerCase().includes(q) ||
      (m.tags || []).join(" ").toLowerCase().includes(q)
    );
  });

  return (
    <div className="shell">
      <header className="header">
        <div className="brand">
          <div className="brand-logo">
            <Brain size={20} />
          </div>
          <div>
            <h1 className="brand-title">IncidentOps</h1>
            <div className="brand-sub">AI assistant that learns from every solved issue</div>
          </div>
        </div>

        <div className="header-right">
          <div className="status-pill">
            <span className={`dot ${health.status === "ok" ? "" : "offline"}`} />
            <span>{health.status === "ok" ? `Memory Ready · ${health.bank_id}` : "Offline"}</span>
          </div>

          <nav className="nav-tabs">
            <button
              className={`nav-btn ${tab === "assistant" ? "active" : ""}`}
              onClick={() => setTab("assistant")}
            >
              <Sparkles size={14} /> Assistant
            </button>
            <button
              className={`nav-btn ${tab === "memory" ? "active" : ""}`}
              onClick={() => setTab("memory")}
            >
              <Database size={14} /> Saved Memory
            </button>
          </nav>
        </div>
      </header>

      {error ? (
        <div className="notice">
          <span className="notice-left">{error}</span>
        </div>
      ) : null}

      {notice ? (
        <div className="notice">
          <span className="notice-left">
            <CheckCircle2 size={17} />
            {notice}
          </span>
          <button className="btn-primary" onClick={() => handleAnalyze()}>
            <RefreshCw size={14} /> Test Again Now
          </button>
        </div>
      ) : null}

      {tab === "assistant" ? (
        <>
          <section className="card">
            <div className="card-head-row">
              <div>
                <h2 className="section-title">Describe an Issue or Try a Sample</h2>
                <p className="section-sub">
                  Compare how a standard AI guesses versus IncidentOps with Hindsight memory.
                </p>
              </div>
            </div>

            <div className="sample-list">
              {presets.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`sample-btn ${selectedPreset === p.id ? "active" : ""}`}
                  onClick={() => applyPreset(p)}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <form onSubmit={handleAnalyze}>
              <div className="input-row">
                <label className="field">
                  System / Service Name
                  <input
                    value={service}
                    onChange={(e) => {
                      setService(e.target.value);
                      setSelectedPreset("");
                    }}
                    placeholder="e.g. checkout-api"
                    required
                  />
                </label>

                <label className="field">
                  What happened?
                  <textarea
                    value={alertText}
                    onChange={(e) => setAlertText(e.target.value)}
                    placeholder="Describe the error or paste the log message..."
                    required
                  />
                </label>
              </div>

              <div className="btn-row">
                <span style={{ fontSize: 12.5, color: "var(--muted)" }}>{presetHint}</span>
                <div className="btn-group">
                  <button
                    type="button"
                    className="btn-outline"
                    onClick={() => setShowTeach((v) => !v)}
                  >
                    <BookOpen size={14} />
                    {showTeach ? "Close Teach Form" : "Teach New Solution"}
                  </button>
                  <button type="submit" className="btn-primary" disabled={loading}>
                    {loading ? (
                      <>
                        <Loader2 size={15} className="spin" /> Analyzing...
                      </>
                    ) : (
                      <>
                        Compare: No Memory vs. Hindsight <ArrowRight size={15} />
                      </>
                    )}
                  </button>
                </div>
              </div>
            </form>
          </section>

          {showTeach ? (
            <section className="card">
              <div className="card-head-row">
                <div>
                  <h2 className="section-title">Teach IncidentOps a New Solution</h2>
                  <p className="section-sub">
                    Save what worked and what failed for <strong>{service}</strong> so the assistant remembers next time.
                  </p>
                </div>
              </div>

              <form onSubmit={handleTeach}>
                <div className="teach-grid">
                  <label className="field">
                    What caused the issue? *
                    <input
                      value={rootCause}
                      onChange={(e) => setRootCause(e.target.value)}
                      placeholder="Root cause in simple words"
                      required
                    />
                  </label>

                  <label className="field">
                    What fixed it? *
                    <input
                      value={resolution}
                      onChange={(e) => setResolution(e.target.value)}
                      placeholder="Exact fix that worked"
                      required
                    />
                  </label>

                  <label className="field">
                    What did NOT work?
                    <input
                      value={failedAttempts}
                      onChange={(e) => setFailedAttempts(e.target.value)}
                      placeholder="Steps to avoid next time"
                    />
                  </label>

                  <label className="field">
                    Team rule to remember
                    <input
                      value={teamRule}
                      onChange={(e) => setTeamRule(e.target.value)}
                      placeholder="e.g. Always check X before Y"
                    />
                  </label>
                </div>

                <div className="btn-row">
                  <label className="field" style={{ width: 220 }}>
                    Your Name
                    <input value={engineer} onChange={(e) => setEngineer(e.target.value)} required />
                  </label>
                  <button type="submit" className="btn-primary" disabled={saving}>
                    {saving ? (
                      <>
                        <Loader2 size={15} className="spin" /> Saving...
                      </>
                    ) : (
                      <>
                        <Check size={15} /> Save to Memory
                      </>
                    )}
                  </button>
                </div>
              </form>
            </section>
          ) : null}

          {loading ? (
            <div className="loading-box">
              <Loader2 size={24} className="spin" style={{ marginBottom: 10 }} />
              <div style={{ fontWeight: 600, fontSize: 14 }}>
                Comparing stateless AI against Hindsight memory...
              </div>
              <div style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 4 }}>
                Recalling past incidents and synthesizing team rules for {service}
              </div>
            </div>
          ) : null}

          {!loading && !analysis ? (
            <div className="starter-section">
              <div className="how-grid">
                <div className="how-card">
                  <span className="how-num">01 · RETAIN</span>
                  <div className="how-title">Remembers Every Fix</div>
                  <div className="how-desc">
                    Stores root causes, failed attempts, and verified commands after each resolved issue.
                  </div>
                </div>
                <div className="how-card">
                  <span className="how-num">02 · RECALL</span>
                  <div className="how-title">Finds Matching History</div>
                  <div className="how-desc">
                    Pulls past incidents and engineer rules scoped directly to the failing system.
                  </div>
                </div>
                <div className="how-card">
                  <span className="how-num">03 · REFLECT</span>
                  <div className="how-title">Prevents Repeat Mistakes</div>
                  <div className="how-desc">
                    Warns your team away from fixes that failed before and applies proven playbooks.
                  </div>
                </div>
              </div>

              <section className="card" style={{ marginBottom: 0 }}>
                <div className="card-head-row" style={{ marginBottom: 14 }}>
                  <div>
                    <h2 className="section-title">Reference Playbooks Currently in Hindsight Memory</h2>
                    <p className="section-sub">
                      Select any scenario below to load it above and compare Stateless AI vs. Hindsight.
                    </p>
                  </div>
                </div>

                <div className="ref-grid">
                  {STARTER_REFERENCES.map((ref) => (
                    <div key={ref.service} className="ref-card">
                      <div>
                        <div className="ref-top" style={{ marginBottom: 8 }}>
                          <span className="ref-service">{ref.service}</span>
                          <span className="ref-date">{ref.date}</span>
                        </div>
                        <div className="ref-rule">{ref.rule}</div>
                      </div>
                      <div className="ref-foot">
                        <span>Rule by {ref.owner}</span>
                        <button
                          type="button"
                          className="ref-link"
                          onClick={() => {
                            const match = presets.find((p) => p.id === ref.presetId);
                            if (match) applyPreset(match);
                            window.scrollTo({ top: 0, behavior: "smooth" });
                          }}
                        >
                          Load example <ArrowRight size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          ) : null}

          {!loading && analysis ? (
            <>
              <div className="compare-grid">
                <ResultCard
                  title="Without Memory"
                  subtitle="Standard AI · Guesses from general knowledge"
                  badge={`Confidence: ${analysis.baseline?.confidence || "medium"}`}
                  data={analysis.baseline}
                />

                <ResultCard
                  title="With Hindsight Memory"
                  subtitle="Learns from past team incidents & rules"
                  badge={`${analysis.recalled_memories?.length || 0} past memories used`}
                  solidBadge
                  data={analysis.hindsight}
                  featured
                />
              </div>

              <div className="drawer-card">
                <button
                  type="button"
                  className="drawer-toggle"
                  onClick={() => setShowDetails((v) => !v)}
                >
                  <span className="drawer-left">
                    <Database size={15} />
                    What Hindsight Recalled ({analysis.recalled_memories?.length || 0} memories)
                  </span>
                  {showDetails ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                </button>

                {showDetails ? (
                  <div style={{ marginTop: 14, paddingTop: 12, borderTop: "1px solid var(--border)" }}>
                    {analysis.reflection?.text ? (
                      <div className="summary-box" style={{ marginBottom: 12 }}>
                        <div className="block-label">Memory Summary</div>
                        <div>{cleanPlainText(analysis.reflection.text)}</div>
                      </div>
                    ) : null}

                    {analysis.recalled_memories?.length ? (
                      <div className="memory-list">
                        {analysis.recalled_memories.map((m, i) => (
                          <div key={m.id || i} className="memory-card">
                            <div className="memory-meta">
                              <span>{m.type}</span>
                              <span>{(m.occurred_start || m.mentioned_at || "").slice(0, 10)}</span>
                            </div>
                            <div>{m.text}</div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="section-sub" style={{ marginTop: 6, marginBottom: 4 }}>
                        No past records found for {analysis.service} yet. Click{" "}
                        <strong>Teach New Solution</strong> above to save one.
                      </p>
                    )}
                  </div>
                ) : null}
              </div>
            </>
          ) : null}
        </>
      ) : (
        <section className="card">
          <div className="card-head-row">
            <div>
              <h2 className="section-title">Saved Memory ({filteredMemories.length})</h2>
              <p className="section-sub">
                Persistent facts and lessons stored in Hindsight across past incidents.
              </p>
            </div>

            <div className="filter-bar">
              <div className="search-wrap">
                <Search size={14} className="search-icon" />
                <input
                  className="search-input"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search memory..."
                />
              </div>

              <div className="sample-list" style={{ marginBottom: 0 }}>
                {["all", "observation", "world"].map((t) => (
                  <button
                    key={t}
                    type="button"
                    className={`sample-btn ${typeFilter === t ? "active" : ""}`}
                    onClick={() => setTypeFilter(t)}
                  >
                    {t === "all" ? "All" : t}
                  </button>
                ))}
              </div>

              <button className="btn-outline" onClick={loadMemories} disabled={loadingMemories}>
                <RefreshCw size={14} className={loadingMemories ? "spin" : ""} />
                {loadingMemories ? "Refreshing..." : "Refresh"}
              </button>
            </div>
          </div>

          <div className="memory-list">
            {filteredMemories.map((m, i) => (
              <div key={m.id || i} className="memory-card">
                <div className="memory-meta">
                  <span>{m.type}</span>
                  <span>{(m.date || "").slice(0, 10)}</span>
                </div>
                <div>{m.text}</div>
                {m.tags?.length ? (
                  <div className="chip-row">
                    {m.tags.map((tag) => (
                      <span key={tag} className="mini-chip">
                        {tag}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
