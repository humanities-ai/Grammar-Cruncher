// 2.0 rebuild — replaces the 1.0 sentence building screen.
// Layout: Word Info panel (left) | center column | Sentence Log (right)
// Center column order (PM sketch): Translation, editable Sentence field,
// Positions, Baskets. Example Sentences live in the right rail under the log.
import React, { Component } from "react";
import { connect } from "react-redux";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import PageTemplate from "../../components/PageTemplate";
import { updateSentence } from "../../actions/pages/assignmentActions";
import { getWordInfo, getParadigm, getTranslation, getExamples } from "../../actions/HTTP-requests/getActions";
import axios from "axios";

const RULE_ENGINE_URL = process.env.REACT_APP_RULE_ENGINE_URL || "http://localhost:8000";

class ConstructSentence extends Component {
  constructor(props) {
    super(props);
    this.state = {
      selectedWord: null,
      wordInfoLoading: false,
      wordTranslation: null,
      dragOverPosition: null,
      sentenceLog: [],
      copyBTNClicked: false,
      editingChip: null, // { posIdx, wordIdx, value }
    };
    this.draggedWord = null;
  }

  componentDidUpdate(prevProps) {
    if (prevProps.sentence !== this.props.sentence) {
      const text = this.buildSentenceText();
      this.props.getTranslation(text);
      this.props.getExamples(text);
    }
  }

  // ── Helpers ────────────────────────────────────────────────────────────────

  getPositionList() {
    const { assignment } = this.props;
    return (assignment && assignment.position) || [];
  }

  posHasWords(idx) {
    const { sentence } = this.props;
    const d = sentence[idx];
    return d && d.text && d.text.length > 0 && d.text[0] !== "";
  }

  buildSentenceText() {
    const { sentence } = this.props;
    return this.getPositionList()
      .map((pos, idx) => {
        if (!this.posHasWords(idx)) return "";
        const words = sentence[idx].text.join(" ");
        const punc = pos.punctuation === "period" ? "." : pos.punctuation === "comma" ? "," : "";
        return words + punc;
      })
      .filter(Boolean)
      .join(" ");
  }

  // Split vocab words into the three 5W1H baskets.
  // Falls back to a flat word list for passage/free-form assignments.
  buildBaskets() {
    const { assignment } = this.props;
    const vocab = assignment && assignment.vocab;

    if (vocab) {
      return {
        wer: (vocab.nounlist || []).map(w => ({ ...w, category: "noun" })),
        was: (vocab.verblist || []).map(w => ({ ...w, category: "verb" })),
        grabBag: (vocab.modifierlist || []).map(w => ({ ...w, category: "modifier" })),
        isVocab: true,
      };
    }

    // Passage / free form: unique tokens from the passage string
    const seen = new Set();
    const grabBag = ((assignment && assignment.passage) || "")
      .split(/\s+/)
      .filter(w => w && !w.startsWith("{") && w !== "." && w !== ",")
      .filter(w => {
        if (seen.has(w)) return false;
        seen.add(w);
        return true;
      })
      .map((w, i) => ({ id: `pw-${i}`, spelling: w, category: "passage" }));

    return { wer: [], was: [], grabBag, isVocab: false };
  }

  // ── Handlers ───────────────────────────────────────────────────────────────

  selectWord = (word) => {
    this.setState({ selectedWord: word, wordInfoLoading: true, wordTranslation: null });
    this.props.getWordInfo(word.spelling).then(() =>
      this.setState({ wordInfoLoading: false })
    );
    this.props.getParadigm(word.spelling);
    axios
      .get(`${RULE_ENGINE_URL}/translate?text=${encodeURIComponent(word.spelling)}`)
      .then(({ data }) => {
        if (data.translation) this.setState({ wordTranslation: data.translation });
      })
      .catch(() => {});
  };

  handleDragStart = (word, e) => {
    this.draggedWord = word;
    e.dataTransfer.effectAllowed = "copy";
    this.selectWord(word);
  };

  handleDragOver = (idx, e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    if (this.state.dragOverPosition !== idx) {
      this.setState({ dragOverPosition: idx });
    }
  };

  handleDragLeave = () => {
    this.setState({ dragOverPosition: null });
  };

  handleDrop = (idx, e) => {
    e.preventDefault();
    this.setState({ dragOverPosition: null });
    if (!this.draggedWord) return;
    const { updateSentence, sentence } = this.props;
    const existing = sentence[idx];
    const newText = this.posHasWords(idx)
      ? [...existing.text, this.draggedWord.spelling]
      : [this.draggedWord.spelling];
    updateSentence(idx, newText, idx);
    this.draggedWord = null;
  };

  handleClearPosition = (idx, e) => {
    e.stopPropagation();
    this.props.updateSentence(idx, [""], idx);
  };

  handleClearAll = () => {
    this.getPositionList().forEach((_, idx) =>
      this.props.updateSentence(idx, [""], idx)
    );
    this.props.getExamples("");
    this.props.getTranslation("");
    this.setState({ selectedWord: null, wordTranslation: null });
  };

  handleExport = () => {
    const { assignment, sentence } = this.props;
    const positionList = this.getPositionList();

    const faces = { WHO: [], WHAT: [], WHERE: [], WHEN: [], HOW: [], WHY: [] };
    positionList.forEach((pos, idx) => {
      if (this.posHasWords(idx) && pos.mapping && Object.prototype.hasOwnProperty.call(faces, pos.mapping)) {
        faces[pos.mapping].push(sentence[idx].text.join(" "));
      }
    });

    const entry = {};
    Object.entries(faces).forEach(([face, parts]) => {
      entry[face] = parts.join(" ");
    });

    const payload = {
      source: "grammar_cruncher",
      assignment_id: assignment.id,
      assignment_name: assignment.name,
      position_schema: positionList.map(p => ({ description: p.description, mapping: p.mapping || null })),
      entry,
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `gc-export-${assignment.id}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  handleCopy = () => {
    const text = this.buildSentenceText();
    if (!text.trim()) return;

    if (navigator.clipboard) {
      navigator.clipboard.writeText(text);
    } else {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }

    this.setState(
      prev => ({
        copyBTNClicked: true,
        sentenceLog: [
          { text, time: new Date().toLocaleTimeString() },
          ...prev.sentenceLog,
        ],
      }),
      () => setTimeout(() => this.setState({ copyBTNClicked: false }), 700)
    );
  };

  // ── Chip handlers ──────────────────────────────────────────────────────────

  handleChipClick = (posIdx, wordIdx) => {
    const word = this.props.sentence[posIdx].text[wordIdx];
    this.setState({ editingChip: { posIdx, wordIdx, value: word } });
  };

  handleChipChange = (value) => {
    this.setState(prev => ({ editingChip: { ...prev.editingChip, value } }));
  };

  handleChipCommit = () => {
    const { editingChip } = this.state;
    if (!editingChip) return;
    const { posIdx, wordIdx, value } = editingChip;
    const currentText = this.props.sentence[posIdx].text;
    const trimmed = value.trim();
    const newText = trimmed
      ? currentText.map((w, i) => i === wordIdx ? trimmed : w)
      : currentText.filter((_, i) => i !== wordIdx);
    this.props.updateSentence(posIdx, newText.length ? newText : [""], posIdx);
    this.setState({ editingChip: null });
  };

  handleChipCancel = () => {
    this.setState({ editingChip: null });
  };

  handleRemoveChip = (posIdx, wordIdx, e) => {
    e.stopPropagation();
    const currentText = this.props.sentence[posIdx].text;
    const newText = currentText.filter((_, i) => i !== wordIdx);
    this.props.updateSentence(posIdx, newText.length ? newText : [""], posIdx);
  };

  renderChips(posIdx) {
    const { sentence } = this.props;
    const { editingChip } = this.state;
    const words = sentence[posIdx] ? sentence[posIdx].text : [];

    return words.map((word, wIdx) => {
      const isEditing = editingChip && editingChip.posIdx === posIdx && editingChip.wordIdx === wIdx;
      if (isEditing) {
        return (
          <input
            key={wIdx}
            className="cs__chip-input"
            value={editingChip.value}
            autoFocus
            onChange={e => this.handleChipChange(e.target.value)}
            onBlur={this.handleChipCommit}
            onKeyDown={e => {
              if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); this.handleChipCommit(); }
              if (e.key === "Escape") this.handleChipCancel();
            }}
          />
        );
      }
      return (
        <span key={wIdx} className="cs__chip">
          <span
            className="cs__chip-text"
            onClick={e => { e.stopPropagation(); this.handleChipClick(posIdx, wIdx); }}
            title="Click to edit"
          >
            {word}
          </span>
          <button
            className="cs__chip-remove"
            onClick={e => this.handleRemoveChip(posIdx, wIdx, e)}
            aria-label={`Remove ${word}`}
          >
            <FontAwesomeIcon icon="times" />
          </button>
        </span>
      );
    });
  }

  // ── Render helpers ─────────────────────────────────────────────────────────

  renderWordBtn(word) {
    const { selectedWord } = this.state;
    const isSelected = selectedWord && selectedWord.id === word.id;
    return (
      <button
        key={word.id}
        className={`draggable-btn bold--sm cs__word-btn${isSelected ? " cs__word-btn--selected" : ""}`}
        draggable
        onDragStart={(e) => this.handleDragStart(word, e)}
        onClick={() => this.selectWord(word)}
      >
        {word.spelling}
      </button>
    );
  }

  // ── Render ─────────────────────────────────────────────────────────────────

  render() {
    const { assignment, sentence, wordInfo, paradigm, translation, sentenceExamples } = this.props;
    const { selectedWord, wordInfoLoading, wordTranslation, dragOverPosition, sentenceLog, copyBTNClicked } = this.state;

    const isLoading = !assignment || Array.isArray(assignment);
    if (isLoading) {
      return (
        <PageTemplate title="Language Set">
          <div className="loader" />
        </PageTemplate>
      );
    }

    const baskets = this.buildBaskets();
    const positionList = this.getPositionList();
    const sentenceText = this.buildSentenceText();
    const { isVocab } = baskets;

    return (
      <PageTemplate title="Language Set">
        {/* ── Action bar ──────────────────────────────────────────────── */}
        <div className="cs__action-bar">
          <button
            className="disabled-btn bold--sm"
            disabled
            title="ECS Switch — coming in Phase 2.1"
          >
            <FontAwesomeIcon icon="cog" className="mr-10" />
            ECS Switch
          </button>
          <div className="cs__action-right">
            <button
              className="filter-btn--applied-clear-all bold--sm"
              onClick={this.handleClearAll}
            >
              <FontAwesomeIcon icon="times-circle" className="mr-10" />
              Clear All
            </button>
            {assignment.grade === "assessment" ? (
              <button
                className="secondary-btn bold--sm"
                onClick={this.handleExport}
                disabled={!sentenceText.trim()}
                title="Export your work"
              >
                <FontAwesomeIcon icon="file-export" className="mr-10" />
                Export
              </button>
            ) : (
              <button
                className="cs__copy-btn"
                onClick={this.handleExport}
                disabled={!sentenceText.trim()}
                title="Export as ECS entry JSON"
              >
                <FontAwesomeIcon icon="file-export" />
              </button>
            )}
            <button
              className={`cs__copy-btn${copyBTNClicked ? " cs__copy-btn--active" : ""}`}
              onClick={this.handleCopy}
              title="Copy sentence to clipboard"
            >
              <FontAwesomeIcon icon={copyBTNClicked ? "check" : "clipboard"} />
            </button>
          </div>
        </div>

        {/* ── Three-column layout ──────────────────────────────────────── */}
        <div className="cs__layout">
          {/* Left: Word Info Panel */}
          <aside className="cs__panel">
            <h3 className="cs__panel-title">Word Info</h3>
            {!selectedWord && (
              <p className="cs__info-empty">
                Click or drag any word to view its grammatical forms.
              </p>
            )}
            {selectedWord && wordInfoLoading && (
              <React.Fragment>
                <p className="cs__info-word bold--lg">{selectedWord.spelling}</p>
                <p className="cs__info-loading">Loading…</p>
              </React.Fragment>
            )}
            {selectedWord && !wordInfoLoading && wordInfo && !wordInfo.error && (
              <React.Fragment>
                {wordInfo.tokens.map((tok, i) => (
                  <div key={i} className="cs__info-token">
                    <p className="cs__info-word bold--lg">{tok.text}</p>
                    {wordTranslation && i === 0 && (
                      <p className="cs__info-translation">{wordTranslation}</p>
                    )}
                    <p className="cs__info-type bold--sm">{tok.pos}</p>
                    {tok.lemma && tok.lemma !== tok.text && (
                      <div className="cs__info-feature">
                        <span className="cs__info-feature-key">Lemma</span>
                        <span className="cs__info-feature-val">{tok.lemma}</span>
                      </div>
                    )}
                    {Object.entries(tok.features)
                      .filter(([key]) => key !== "VerbForm")
                      .map(([key, val]) => (
                        <div key={key} className="cs__info-feature">
                          <span className="cs__info-feature-key">{key}</span>
                          <span className="cs__info-feature-val">{val}</span>
                        </div>
                      ))}
                  </div>
                ))}
                {paradigm && paradigm.type === "verb" && !paradigm.error && (
                  <div className="cs__paradigm">
                    <p className="cs__paradigm-title bold--sm">Conjugation — {paradigm.lemma}</p>
                    <table className="cs__paradigm-table">
                      <thead>
                        <tr>
                          <th></th>
                          <th>Present</th>
                          <th>Simple Past</th>
                        </tr>
                      </thead>
                      <tbody>
                        {["ich","du","er/sie/es","wir","ihr","sie/Sie"].map(pronoun => (
                          <tr key={pronoun}>
                            <td className="cs__paradigm-label">{pronoun}</td>
                            <td>{paradigm.present && paradigm.present[pronoun]}</td>
                            <td>{paradigm.simple_past && paradigm.simple_past[pronoun]}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {paradigm.hilfsverb && paradigm.partizip_ii && (
                      <div className="cs__paradigm-perfekt">
                        <span className="cs__paradigm-label">Perfekt</span>
                        <span>{paradigm.hilfsverb === "haben" ? "hat" : "ist"} {paradigm.partizip_ii}</span>
                      </div>
                    )}
                  </div>
                )}
                {paradigm && paradigm.type === "noun" && !paradigm.error && (
                  <div className="cs__paradigm">
                    <p className="cs__paradigm-title bold--sm">Declension — {paradigm.lemma}</p>
                    <table className="cs__paradigm-table">
                      <thead>
                        <tr>
                          <th></th>
                          <th>Singular</th>
                          <th>Plural</th>
                        </tr>
                      </thead>
                      <tbody>
                        {["Nominative","Accusative","Dative","Genitive"].map(c => (
                          <tr key={c}>
                            <td className="cs__paradigm-label">{c}</td>
                            <td>{paradigm.singular && paradigm.singular[c]}</td>
                            <td>{paradigm.plural && paradigm.plural[c]}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {!paradigm && (
                  <p className="cs__info-loading">Loading table…</p>
                )}
              </React.Fragment>
            )}
            {selectedWord && !wordInfoLoading && wordInfo && wordInfo.error && (
              <React.Fragment>
                <p className="cs__info-word bold--lg">{selectedWord.spelling}</p>
                <p className="cs__info-stub">
                  Word info unavailable — make sure the Rule Engine is running.
                </p>
              </React.Fragment>
            )}
          </aside>

          {/* Center: Translation -> Examples -> Sentence field -> Positions -> Baskets */}
          <main className="cs__center">
            {/* Translation */}
            <section className="cs__strip cs__translation">
              <p className="cs__strip-title bold--sm">Translation</p>
              <p className="cs__translation-value">
                {translation && translation.translation
                  ? translation.translation
                  : translation && translation.error === "no_key"
                  ? "Add a DeepL API key to enable translation."
                  : sentenceText.trim()
                  ? "Translating…"
                  : "Build a sentence below to see its translation."}
              </p>
            </section>

            {/* Editable sentence field — scaffold; free typing and clause
                insertion are not wired up yet. */}
            <section className="cs__strip cs__sentence-field">
              <div className="cs__strip-head">
                <p className="cs__strip-title bold--sm">Sentence</p>
                <div className="cs__clause-btns">
                  <button
                    className="disabled-btn bold--sm cs__clause-btn"
                    disabled
                    title="Add a coordinated clause — not implemented yet"
                  >
                    <FontAwesomeIcon icon="plus" className="mr-10" />
                    Coordinated clause
                  </button>
                  <button
                    className="disabled-btn bold--sm cs__clause-btn"
                    disabled
                    title="Add a subordinated clause — not implemented yet"
                  >
                    <FontAwesomeIcon icon="plus" className="mr-10" />
                    Subordinated clause
                  </button>
                </div>
              </div>
              <textarea
                className="cs__sentence-input"
                value={sentenceText}
                readOnly
                rows="2"
                aria-label="Sentence"
                placeholder="Your sentence appears here as you fill the positions below."
              />
              <p className="cs__strip-empty">
                Mirrors the positions below. Free typing and clause insertion arrive with the
                full build-out.
              </p>
            </section>

            {/* Positions */}
            <section className="cs__builder">
              <p className="cs__builder-hint">
                Drag a word from a basket below into a position.
              </p>
              <div className="cs__positions">
                {positionList.map((pos, idx) => {
                  const filled = this.posHasWords(idx);
                  const isDragOver = dragOverPosition === idx;
                  return (
                    <div key={idx} className="cs__position">
                      <div
                        className={`cs__position-slot${isDragOver ? " cs__position-slot--dragover" : ""}${filled ? " cs__position-slot--filled" : ""}`}
                        onDragOver={(e) => this.handleDragOver(idx, e)}
                        onDragLeave={this.handleDragLeave}
                        onDrop={(e) => this.handleDrop(idx, e)}
                        aria-label={`Position ${idx + 1}: ${pos.description}${filled ? ", " + sentence[idx].text.join(" ") : ", empty"}`}
                      >
                        {pos.mapping && (
                          <span className="cs__position-mapping">{pos.mapping}</span>
                        )}
                        <span className="cs__position-desc">{pos.description}</span>
                        <div className="cs__position-words">
                          {filled ? (
                            this.renderChips(idx)
                          ) : (
                            <span className="cs__position-placeholder">&mdash;</span>
                          )}
                        </div>
                        {filled && (
                          <button
                            className="cs__position-clear"
                            onClick={e => this.handleClearPosition(idx, e)}
                            aria-label={`Clear position ${idx + 1}`}
                            title="Clear"
                          >
                            <FontAwesomeIcon icon="times" />
                          </button>
                        )}
                      </div>
                      <span className="cs__position-num">Position {idx + 1}</span>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Word baskets */}
            <div className={`cs__baskets${isVocab ? "" : " cs__baskets--single"}`}>
              {isVocab && (
                <React.Fragment>
                  <div className="cs__basket">
                    <h4 className="cs__basket-title">
                      Wer?{" "}
                      <span className="cs__basket-subtitle">(Actors)</span>
                    </h4>
                    <div className="cs__basket-words">
                      {baskets.wer.length === 0 && (
                        <span className="cs__basket-empty">&mdash;</span>
                      )}
                      {baskets.wer.map(word => this.renderWordBtn(word))}
                    </div>
                  </div>

                  <div className="cs__basket">
                    <h4 className="cs__basket-title">
                      Was?{" "}
                      <span className="cs__basket-subtitle">(Actions)</span>
                    </h4>
                    <div className="cs__basket-words">
                      {baskets.was.length === 0 && (
                        <span className="cs__basket-empty">&mdash;</span>
                      )}
                      {baskets.was.map(word => this.renderWordBtn(word))}
                    </div>
                  </div>
                </React.Fragment>
              )}

              <div className={`cs__basket${isVocab ? " cs__basket--wide" : " cs__basket--full"}`}>
                <h4 className="cs__basket-title">
                  {isVocab ? "Modifiers" : "Words"}
                </h4>
                <div className="cs__basket-words">
                  {baskets.grabBag.length === 0 && (
                    <span className="cs__basket-empty">&mdash;</span>
                  )}
                  {baskets.grabBag.map(word => this.renderWordBtn(word))}
                </div>
              </div>
            </div>
          </main>

          {/* Right: Sentence Log */}
          <aside className="cs__panel">
            <h3 className="cs__panel-title">Sentence Log</h3>
            <div className="cs__log-current">
              <p className="bold--sm cs__log-label">Current:</p>
              <p className="cs__log-sentence">{sentenceText || "—"}</p>
            </div>
            <div className="cs__log-history">
              <p className="bold--sm cs__log-label">Copied:</p>
              {sentenceLog.length === 0 ? (
                <p className="cs__log-empty">No sentences copied yet.</p>
              ) : (
                sentenceLog.map((entry, i) => (
                  <div key={i} className="cs__log-entry">
                    <span className="cs__log-time">{entry.time}</span>
                    <p className="cs__log-sentence">{entry.text}</p>
                  </div>
                ))
              )}
            </div>

            {/* Example sentences — moved out of the centre column to give the
                builder more height. */}
            <div className="cs__examples">
              <h3 className="cs__panel-title cs__examples-title">
                Example Sentences
                {sentenceExamples &&
                  sentenceExamples.query &&
                  sentenceExamples.query !== sentenceText && (
                    <span className="cs__examples-query">
                      {" "}
                      &mdash; for "{sentenceExamples.query}"
                    </span>
                  )}
              </h3>
              {sentenceExamples && sentenceExamples.examples && sentenceExamples.examples.length > 0 ? (
                sentenceExamples.examples.map((ex, i) => (
                  <div key={i} className="cs__example">
                    <p className="cs__example-de">{ex.de}</p>
                    {ex.en && <p className="cs__example-en">{ex.en}</p>}
                  </div>
                ))
              ) : (
                <p className="cs__log-empty">
                  {sentenceText.trim()
                    ? "Looking for examples…"
                    : "Examples appear once you start filling positions."}
                </p>
              )}
            </div>
          </aside>
        </div>

      </PageTemplate>
    );
  }
}

const mapStateToProps = (state) => ({
  assignment: state.get.assignment,
  sentence: state.assignment.sentence,
  wordInfo: state.get.wordInfo,
  paradigm: state.get.paradigm,
  translation: state.get.translation,
  sentenceExamples: state.get.sentenceExamples,
});

const mapDispatchToProps = (dispatch) => ({
  updateSentence: (position, arr, id) => dispatch(updateSentence(position, arr, id)),
  getWordInfo: (spelling) => dispatch(getWordInfo(spelling)),
  getParadigm: (spelling) => dispatch(getParadigm(spelling)),
  getTranslation: (text) => dispatch(getTranslation(text)),
  getExamples: (text) => dispatch(getExamples(text)),
});

export default connect(mapStateToProps, mapDispatchToProps)(ConstructSentence);
