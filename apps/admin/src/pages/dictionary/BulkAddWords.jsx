import React, { Component } from "react";
import { connect } from "react-redux";
import axios from "axios";
import { Link } from "react-router-dom";
import PageTemplate from "../../components/PageTemplate";
import { apiParser } from "../../utils/httpUtils";
import { getAllWords } from "../../actions/HTTP-requests/getActions";
import { announce } from "../../utils/announcer";

const RULE_ENGINE_URL = process.env.REACT_APP_RULE_ENGINE_URL || "http://localhost:8000";

const SPACY_TO_POS = {
  "Noun": "Noun",
  "Proper Noun": "Noun",
  "Verb": "Verb",
  "Auxiliary Verb": "Verb",
  "Adjective": "Modifier",
  "Adverb": "Modifier",
  "Preposition": "Modifier",
};

const IMPORTABLE = ["Noun", "Verb", "Modifier"];
const POS_OPTIONS = ["Noun", "Verb", "Modifier", "Skip"];

// announce() clears the region and sets the text on the next frame, so announcements made in one
// tick lose all but the last. One row result is announced every ANNOUNCE_GAP_MS instead.
const ANNOUNCE_GAP_MS = 150;
const IMPORT_DELAY_MS = 300;

function statusLabel(status, errorMsg) {
  switch (status) {
    case "analyzing":    return "Analyzing…";
    case "ready":        return "Ready";
    case "analyze-error": return "Analysis failed";
    case "importing":    return "Importing…";
    case "done":         return "✓ Added";
    case "failed":       return errorMsg ? `✗ ${errorMsg}` : "✗ Failed";
    case "skipped":      return "—";
    default:             return status;
  }
}

function statusClass(status) {
  switch (status) {
    case "done":          return "bulk-import__status--done";
    case "failed":        return "bulk-import__status--failed";
    case "analyze-error": return "bulk-import__status--failed";
    case "ready":         return "bulk-import__status--ready";
    default:              return "";
  }
}

class BulkAddWords extends Component {
  state = {
    rawInput: "",
    rows: [],
    analyzing: false,
    importing: false,
  };

  // Two timer lists: the lookup's queued "Ready" lines (cancelled by a new Analyze or an Import,
  // which supersede them) and the import's per-row lines (cancelled only on unmount, so a new
  // Analyze right after "Import complete." doesn't drop them).
  lookupTimers = [];
  importTimers = [];
  // When the last import row's announcement is due (ms since epoch).
  lastImportAt = 0;
  // Counts lookups; a lookup whose number is no longer current (or whose page is gone) is dropped.
  lookupSeq = 0;
  unmounted = false;

  componentWillUnmount() {
    this.unmounted = true;
    this.lookupSeq += 1;
    this.clearLookupQueue();
    this.importTimers.forEach(clearTimeout);
    this.importTimers = [];
  }

  clearLookupQueue = () => {
    this.lookupTimers.forEach(clearTimeout);
    this.lookupTimers = [];
  };

  // R21: the lookup's lines, spaced out. `items` are { text, assertive }.
  queueAnnouncements = items => {
    items.forEach((item, i) => {
      this.lookupTimers.push(
        setTimeout(
          () => announce(item.text, { assertive: !!item.assertive }),
          i * ANNOUNCE_GAP_MS
        )
      );
    });
  };

  // Each row's lookup result ("<word>: Ready") reaches the screen-reader region once. A failed
  // lookup is an error: it goes to the alert region (R21).
  announceRows = rows =>
    this.queueAnnouncements(
      rows.map(row => ({
        text: `${row.spelling}: ${statusLabel(row.status, row.errorMsg)}`,
        assertive: row.status === "analyze-error"
      }))
    );

  // One import row's result, queued when that row finishes: "<word>: Added" or the error message.
  // Failures are assertive. It lands at least IMPORT_DELAY_MS from now (after the axios
  // interceptor's banner for a failed write) and ANNOUNCE_GAP_MS after the previous row's line.
  announceImportRow = ({ row, status, errorMsg }) => {
    const label =
      status === "done" ? "Added" : errorMsg || (status === "failed" ? "Failed" : "Skipped");
    const at = Math.max(Date.now() + IMPORT_DELAY_MS, this.lastImportAt + ANNOUNCE_GAP_MS);
    this.lastImportAt = at;
    this.importTimers.push(
      setTimeout(
        () => announce(`${row.spelling}: ${label}`, { assertive: status === "failed" }),
        at - Date.now()
      )
    );
  };

  analyzeWord = async (spelling) => {
    try {
      const [infoResult, paradigmResult] = await Promise.allSettled([
        axios.get(`${RULE_ENGINE_URL}/word-info?spelling=${encodeURIComponent(spelling)}`),
        axios.get(`${RULE_ENGINE_URL}/paradigm?spelling=${encodeURIComponent(spelling)}`),
      ]);

      if (infoResult.status === "rejected") {
        return { spelling, posDetected: null, gender: null, modifierType: "Manner", status: "analyze-error" };
      }

      const tokens = infoResult.value.data.tokens || [];
      // Prepositional phrases (in der Bibliothek, zu Hause, etc.) should be
      // treated as modifiers — the head noun would otherwise win the selection.
      const firstToken = tokens[0];
      const mainToken = (firstToken && firstToken.pos === "Preposition")
        ? firstToken
        : (tokens.find(t => t.pos === "Noun" || t.pos === "Proper Noun") ||
           tokens.find(t => t.pos === "Verb" || t.pos === "Auxiliary Verb") ||
           firstToken);

      const spacyPOS = mainToken ? mainToken.pos : null;
      const posDetected = spacyPOS ? (SPACY_TO_POS[spacyPOS] || null) : null;

      let gender = null;
      if (paradigmResult.status === "fulfilled") {
        const p = paradigmResult.value.data;
        if (p.type === "noun" && p.gender) gender = p.gender;
      }
      if (!gender && mainToken && mainToken.features && mainToken.features.Gender) {
        gender = mainToken.features.Gender;
      }

      return { spelling, posDetected, gender, status: "ready" };
    } catch (e) {
      return { spelling, posDetected: null, gender: null, status: "analyze-error" };
    }
  };

  handleAnalyze = async () => {
    const words = this.state.rawInput
      .split("\n")
      .map(w => w.trim())
      .filter(w => w.length > 0);

    if (!words.length) return;

    const seq = ++this.lookupSeq;
    this.clearLookupQueue();

    this.setState({
      analyzing: true,
      rows: words.map(spelling => ({
        spelling,
        posDetected: null,
        posOverride: null,
        gender: null,
        status: "analyzing",
        errorMsg: null,
      })),
    });

    const results = await Promise.all(words.map(this.analyzeWord));
    if (this.unmounted || seq !== this.lookupSeq) return;

    this.setState({
      analyzing: false,
      rows: results.map(r => ({ ...r, posOverride: null, errorMsg: null })),
    });
    this.announceRows(results);
  };

  handlePOSOverride = (index, value) => {
    this.setState(prev => {
      const rows = [...prev.rows];
      rows[index] = { ...rows[index], posOverride: value };
      return { rows };
    });
  };

  effectivePOS = (row) => row.posOverride !== null ? row.posOverride : row.posDetected;

  importableEntries = () =>
    this.state.rows.reduce((acc, row, index) => {
      const pos = this.effectivePOS(row);
      if (pos && IMPORTABLE.includes(pos) && row.status === "ready") {
        acc.push({ row, index });
      }
      return acc;
    }, []);

  submitOne = async (row, index) => {
    this.setState(prev => {
      const rows = [...prev.rows];
      rows[index] = { ...rows[index], status: "importing" };
      return { rows };
    });

    const pos = this.effectivePOS(row);

    try {
      const checkUrl = apiParser("word", {
        param2: `spelling?spelling=${encodeURIComponent(row.spelling)}`,
        devParam: "&",
      });
      const { data: existing } = await axios.get(checkUrl);
      const bucket = existing[pos.toLowerCase()];
      if (bucket && bucket.length > 0) {
        this.setState(prev => {
          const rows = [...prev.rows];
          rows[index] = { ...rows[index], status: "skipped", errorMsg: "Already in dictionary" };
          return { rows };
        });
        return { row, status: "skipped", errorMsg: "Already in dictionary" };
      }
    } catch (_) {}

    const base = {
      spelling: row.spelling,
      definition: "",
      link: [{ text: "", url: "" }],
    };

    let payload;
    switch (pos) {
      case "Noun":
        payload = { ...base, weak: 0, gender: row.gender || "Neuter", form: [] };
        break;
      case "Verb":
        payload = { ...base, auxiliary: 0, form: [] };
        break;
      case "Modifier":
        payload = { ...base, tmp: "Manner" };
        break;
      default:
        this.setState(prev => {
          const rows = [...prev.rows];
          rows[index] = { ...rows[index], status: "skipped" };
          return { rows };
        });
        return { row, status: "skipped", errorMsg: null };
    }

    try {
      const url = apiParser("word", { param2: pos.toLowerCase() });
      await axios.post(url, payload);
      this.setState(prev => {
        const rows = [...prev.rows];
        rows[index] = { ...rows[index], status: "done" };
        return { rows };
      });
      return { row, status: "done", errorMsg: null };
    } catch (e) {
      const errorMsg = e.response && e.response.data && e.response.data.MSG
        ? e.response.data.MSG
        : "Server error";
      this.setState(prev => {
        const rows = [...prev.rows];
        rows[index] = { ...rows[index], status: "failed", errorMsg };
        return { rows };
      });
      return { row, status: "failed", errorMsg };
    }
  };

  handleImport = async () => {
    const entries = this.importableEntries();
    if (!entries.length) return;

    // The lookup's remaining "Ready" lines are superseded by the import results.
    this.clearLookupQueue();
    this.setState({ importing: true });

    for (const { row, index } of entries) {
      const result = await this.submitOne(row, index);
      if (this.unmounted) return;
      this.announceImportRow(result);
    }

    if (this.unmounted) return;
    this.setState({ importing: false });
    this.props.getAllWords();
  };

  render() {
    const { rawInput, rows, analyzing, importing } = this.state;
    const importable = this.importableEntries();

    return (
      <PageTemplate
        title="Bulk Import Words"
        pageDesc="Paste German words or phrases (one per line). The rule engine will detect each entry's part of speech and gender automatically. Prepositional phrases (in der Bibliothek, zu Hause) are detected as Modifier. Determiner + noun phrases used as adverbials (jeden Tag, diesen Morgen) will be misdetected as Noun — use the Override column to correct them before importing."
      >
        <Link to="/admin/dictionary" className="secondary-btn bold--md mb-25" style={{ display: "inline-block" }}>
          ← Back to Dictionary
        </Link>

        <div className="inset mb-50 mt-25">
          <label className="bold--md mb-15" htmlFor="bulk-input" id="bulk-input-label">
            Words (one per line):
          </label>
          <textarea
            aria-labelledby="bulk-input-label"
            id="bulk-input"
            className="bulk-import__textarea"
            rows={8}
            value={rawInput}
            onChange={e => this.setState({ rawInput: e.target.value })}
            placeholder={"Professorin\nerklären\nheute\nStudent"}
            lang="de"
            disabled={analyzing || importing}
          />
          <button
            className="primary-btn bold--md mt-25"
            onClick={this.handleAnalyze}
            disabled={!rawInput.trim() || analyzing || importing}
          >
            {analyzing ? "Analyzing…" : "Analyze"}
          </button>
        </div>

        {rows.length > 0 && (
          <div>
            <table className="bulk-import__table">
              <thead>
                <tr>
                  <th>Word</th>
                  <th>Detected POS</th>
                  <th>Gender</th>
                  <th id="bulk-override-head">Override POS</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, i) => {
                  const isNoun = this.effectivePOS(row) === "Noun";
                  return (
                    <tr key={i}>
                      <td lang="de" id={`bulk-word-${i}`} className="bold--sm">{row.spelling}</td>
                      <td>{row.posDetected || (row.status === "analyzing" ? "…" : "Unknown")}</td>
                      <td>{isNoun ? (row.gender || "—") : "—"}</td>
                      <td>
                        {row.status === "ready" ? (
                          <select
                            aria-labelledby={`bulk-override-head bulk-word-${i}`}
                            className="bulk-import__select"
                            value={row.posOverride !== null ? row.posOverride : (row.posDetected || "Skip")}
                            onChange={e => this.handlePOSOverride(i, e.target.value)}
                            disabled={importing}
                          >
                            {POS_OPTIONS.map(opt => (
                              <option key={opt} value={opt}>{opt}</option>
                            ))}
                          </select>
                        ) : "—"}
                      </td>
                      <td className={`bulk-import__status ${statusClass(row.status)}`}>
                        {statusLabel(row.status, row.errorMsg)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {importable.length > 0 && (
              <button
                className="primary-btn bold--md mt-25"
                onClick={this.handleImport}
                disabled={importing}
              >
                {importing
                  ? "Importing…"
                  : `Import ${importable.length} Word${importable.length !== 1 ? "s" : ""}`}
              </button>
            )}

            {!importing && rows.length > 0 && !rows.some(r => r.status === "ready") && rows.some(r => r.status === "done") && (
              <p className="bold--sm mt-25" style={{ color: "#186850" }}>
                Import complete.{" "}
                <Link to="/admin/dictionary">View dictionary →</Link>
              </p>
            )}
          </div>
        )}
      </PageTemplate>
    );
  }
}

const mapDispatchToProps = dispatch => ({
  getAllWords: () => dispatch(getAllWords()),
});

export default connect(null, mapDispatchToProps)(BulkAddWords);
