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
import { buildExportPayload } from "../../utils/exportUtils";
import { announce } from "../../utils/announcer";
import { readRecycle, basketOrder, basketView, nextPage } from "../../utils/recycleUtils";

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

      // A clause is composed in the staging row first, locked, then dragged into
      // the sentence. Only the staged one is ever editable, so its draft text and
      // caret live on it rather than in maps keyed by id.
      staged: null,         // { id, tokens, draft, caret, locked, editing }
      clauses: [],          // placed, always locked: [{ id, after, tokens }]
      clauseDropAnchor: null,
      slotOver: null,       // token index under a word drag, in the staged clause
      draggingClause: false,  // widens the sentence insertion points
      draggingWord: false,    // widens the staged clause's slots
      editTargetOver: false,  // a locked clause is hovering the Edit Clause button
      // Keyboard alternative to dragging a clause: { id, placed } while a locked
      // clause is waiting for a "Place clause here". Never changes sentence or
      // clauses itself, and at most one of this and selectedWord is set.
      movingClause: null,

      // Recycle Vocab: the page each basket shows. Keyed by assignment, and read
      // as all zeros when the id isn't the current one, so a new assignment
      // starts on page 0 without a setState during render.
      recyclePage: { assignmentId: null, wer: 0, was: 0, grabBag: 0 },
    };
    this.draggedWord = null;
    this.dragKind = null;      // "word" | "place-clause" | "move-clause"
    this.movingClauseId = null;
    this.chipInputRef = React.createRef();
    this.seq = 0;
    // R12: where focus goes once the update an operation started has rendered.
    // An instance field, never state, so it can't reach componentDidUpdate's inputs.
    this.focusQueue = null;
    // Recycle Vocab: each basket's order, { assignmentId, wer, was, grabBag }.
    // An instance field, not state, so componentDidUpdate never sees it, and
    // built once per assignment so a shuffle is never redrawn by a re-render.
    this.recycleOrders = null;
  }

  // Drafts are held apart from `clauses` on purpose: the derived translation
  // and examples refresh whenever `clauses` changes, and there is no debounce
  // anywhere on that path, so keystrokes must not land in it.
  componentDidUpdate(prevProps, prevState) {
    if (
      prevProps.sentence !== this.props.sentence ||
      prevState.clauses !== this.state.clauses
    ) {
      const text = this.buildSentenceText();
      this.props.getTranslation(text);
      this.props.getExamples(text);
    }

    // Results announced to screen readers when they arrive (R21, R23). Reads props
    // only; never calls the Rule Engine or sets state.
    const { translation, sentenceExamples } = this.props;
    if (prevProps.translation !== translation && translation) {
      if (translation.translation) {
        announce(`Translation: ${translation.translation}`);
      } else if (translation.error && translation.error !== "no_key") {
        announce("Translation unavailable", { assertive: true });
      }
    }
    // Only examples for the sentence as it is now (R22): an answer for a sentence since
    // cleared or changed is stale, and the panel does not claim it either.
    if (
      prevProps.sentenceExamples !== sentenceExamples &&
      sentenceExamples &&
      sentenceExamples.query === this.buildSentenceText()
    ) {
      const list = sentenceExamples.examples;
      if (list && list.length > 0) {
        announce(`${list.length} example sentences ready`);
      } else if (sentenceExamples.query) {
        announce("Examples unavailable", { assertive: true });
      }
    }

    // The chip input takes focus when it opens (it replaces autoFocus). Moves
    // focus only; never sets state.
    const chip = this.state.editingChip;
    const prevChip = prevState.editingChip;
    if (chip && (!prevChip || prevChip.posIdx !== chip.posIdx || prevChip.wordIdx !== chip.wordIdx)) {
      const el = this.chipInputRef.current;
      if (el) el.focus();
    }

    this.runQueuedFocus();
  }

  // ── Focus successors (R12) ─────────────────────────────────────────────────
  // An operation that removes the control holding focus names its successor
  // here, a function that finds the element once the update has rendered. It
  // runs from componentDidUpdate and moves focus only; it never sets state. A
  // queue nothing consumed is dropped when the current event finishes, and the
  // first request in an event wins.

  queueFocus = (resolve) => {
    if (this.focusQueue) return;
    const queued = { resolve };
    this.focusQueue = queued;
    setTimeout(() => { if (this.focusQueue === queued) this.focusQueue = null; }, 0);
  };

  runQueuedFocus() {
    const queued = this.focusQueue;
    if (!queued) return;
    this.focusQueue = null;
    const el = queued.resolve();
    if (el) el.focus();
  }

  // The chip a position shows at `wordIdx`, or the last one if that is past the
  // end, or the position's place button when it has none: the successor of a
  // removed chip (next, else previous, else the place button).
  chipOrPlaceButton(posIdx, wordIdx) {
    const words = this.posHasWords(posIdx) ? this.props.sentence[posIdx].text : [];
    if (!words.length) return document.getElementById(`cs-place-${posIdx}`);
    return document.getElementById(`cs-chip-${posIdx}-${Math.min(wordIdx, words.length - 1)}`);
  }

  // The staged clause's input, or, with nothing staged, the Clause button that
  // renders in its place (D-14).
  clauseInputOrButton() {
    return (
      document.getElementById("staged-clause-input") ||
      document.querySelector(".cs__compose .cs__clause--locked .cs__clause-move") ||
      document.querySelector(".cs__clause-source")
    );
  }

  // Placed clause ids in the order the field shows them.
  placedClauseIds() {
    const ids = this.clausesAt(-1).map(c => c.id);
    this.getPositionList().forEach((_, idx) => this.clausesAt(idx).forEach(c => ids.push(c.id)));
    return ids;
  }

  nextId = (prefix) => `${prefix}-${++this.seq}`;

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

  clausesAt(anchor) {
    return this.state.clauses.filter(c => c.after === anchor);
  }

  clauseText(clause) {
    return clause.tokens.map(t => t.value).join(" ").trim();
  }

  // Walks the field in reading order: any clause anchored before the first
  // position, then each filled position followed by the clauses anchored to it.
  eachSentencePart(visit) {
    const { sentence } = this.props;
    this.clausesAt(-1).forEach(c => visit(this.clauseText(c), c));
    this.getPositionList().forEach((pos, idx) => {
      if (this.posHasWords(idx)) {
        const words = sentence[idx].text.join(" ");
        const punc = pos.punctuation === "period" ? "." : pos.punctuation === "comma" ? "," : "";
        visit(words + punc, null);
      }
      this.clausesAt(idx).forEach(c => visit(this.clauseText(c), c));
    });
  }

  buildSentenceText() {
    const parts = [];
    this.eachSentencePart(text => { if (text) parts.push(text); });
    return parts.join(" ");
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

  // ── Recycle Vocab ──────────────────────────────────────────────────────────
  // Paging only changes which basket words are rendered. It touches none of
  // sentence, clauses, staged or selectedWord, and sends no request.

  // A basket's order, built the first time it renders for this assignment and
  // then reused, so a shuffled basket keeps one permutation for the visit.
  // Mutates only the instance field; never calls setState.
  recycleOrder(key, length, order) {
    const assignmentId = this.props.assignment.id;
    if (!this.recycleOrders || this.recycleOrders.assignmentId !== assignmentId) {
      this.recycleOrders = { assignmentId, wer: null, was: null, grabBag: null };
    }
    const existing = this.recycleOrders[key];
    if (!existing || existing.length !== length) {
      this.recycleOrders[key] = basketOrder(length, order);
    }
    return this.recycleOrders[key];
  }

  recyclePageFor(key) {
    const { recyclePage } = this.state;
    return recyclePage.assignmentId === this.props.assignment.id ? recyclePage[key] : 0;
  }

  // { words, footer }. Words pass through untouched (same array, no footer)
  // when recycle is off or this basket doesn't page.
  visibleBasket(key, words, recycle) {
    const count = recycle ? recycle.counts[key] : null;
    if (count == null || words.length <= count) return { words, footer: null };
    return basketView(
      words,
      count,
      this.recycleOrder(key, words.length, recycle.order),
      this.recyclePageFor(key)
    );
  }

  // ── Handlers ───────────────────────────────────────────────────────────────

  selectWord = (word) => {
    this.setState({ selectedWord: word, wordInfoLoading: true, wordTranslation: null, movingClause: null });
    this.props.getWordInfo(word.spelling).then(() => {
      this.setState({ wordInfoLoading: false });
      const info = this.props.wordInfo;
      // Only for the word still selected (R22): a slow earlier lookup stays silent.
      const current = this.state.selectedWord;
      if (current && current.spelling === word.spelling && (!info || !info.error)) {
        announce(`Word info for ${word.spelling}`);
      }
    });
    this.props.getParadigm(word.spelling);
    axios
      .get(`${RULE_ENGINE_URL}/translate?text=${encodeURIComponent(word.spelling)}`)
      .then(({ data }) => {
        if (data.translation) this.setState({ wordTranslation: data.translation });
      })
      .catch(() => {});
  };

  // Advances one basket; the other two keep their pages.
  handleRecycle = (key, pages) => {
    const assignmentId = this.props.assignment.id;
    this.setState(prev => {
      const base = prev.recyclePage.assignmentId === assignmentId
        ? prev.recyclePage
        : { assignmentId, wer: 0, was: 0, grabBag: 0 };
      return { recyclePage: { ...base, [key]: nextPage(base[key] % pages, pages) } };
    });
  };

  handleDragStart = (word, e) => {
    this.draggedWord = word;
    this.dragKind = "word";
    e.dataTransfer.effectAllowed = "copy";
    // Firefox refuses to start a drag unless something is on the transfer.
    try { e.dataTransfer.setData("text/plain", word.spelling); } catch (_) {}
    this.setState({ draggingWord: true });
    this.selectWord(word);
  };

  handleDragEnd = () => {
    this.draggedWord = null;
    this.dragKind = null;
    this.movingClauseId = null;
    this.setState({
      dragOverPosition: null,
      clauseDropAnchor: null,
      slotOver: null,
      draggingClause: false,
      draggingWord: false,
      editTargetOver: false,
    });
  };

  handleDragOver = (idx, e) => {
    if (this.dragKind !== "word") return;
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
    if (this.dragKind !== "word") return;
    e.preventDefault();
    this.setState({ dragOverPosition: null });
    if (!this.draggedWord) return;
    this.placeWord(idx, this.draggedWord);
    this.draggedWord = null;
  };

  // Shared by a drop and by the position's place button.
  placeWord = (idx, word) => {
    const { updateSentence, sentence } = this.props;
    const existing = sentence[idx];
    const newText = this.posHasWords(idx)
      ? [...existing.text, word.spelling]
      : [word.spelling];
    updateSentence(idx, newText, idx);
    announce(`${word.spelling} placed in position ${idx + 1}`);
  };

  handlePlaceClick = (idx) => {
    const { selectedWord } = this.state;
    if (!selectedWord) return;
    this.queueFocus(() => {
      const { sentence } = this.props;
      const n = this.posHasWords(idx) ? sentence[idx].text.length : 0;
      return document.getElementById(`cs-chip-${idx}-${n - 1}`);
    });
    this.placeWord(idx, selectedWord);
  };

  handleClearPosition = (idx, e) => {
    e.stopPropagation();
    this.queueFocus(() => document.getElementById(`cs-place-${idx}`));
    this.props.updateSentence(idx, [""], idx);
  };

  handleClearAll = () => {
    this.queueFocus(() =>
      document.querySelector(".cs__baskets .cs__word-btn") || document.getElementById("cs-clear-all")
    );
    this.getPositionList().forEach((_, idx) =>
      this.props.updateSentence(idx, [""], idx)
    );
    this.props.getExamples("");
    this.props.getTranslation("");
    this.setState({
      selectedWord: null,
      wordTranslation: null,
      clauses: [],
      staged: null,
      movingClause: null,
    });
  };

  handleExport = () => {
    const { assignment, sentence } = this.props;
    const positionList = this.getPositionList();

    const payload = buildExportPayload({ assignment, sentence, positionList, clauses: this.state.clauses });

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `gc-export-${assignment.id}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    announce(`Exported gc-export-${assignment.id}.json`);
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
    announce("Copied to clipboard");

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

  // ── Clauses ────────────────────────────────────────────────────────────────
  //
  // Two phases. A clause is composed in the staging row above the sentence,
  // where it is the only editable clause on screen; the checkmark locks it.
  // A locked clause is inert text that can be dragged into the sentence, moved
  // between insertion points, dropped back on the button to edit again, or
  // deleted. Composing never touches `clauses`, so it costs no API calls.

  handleCreateClause = () => {
    if (this.state.staged) return;
    this.setState(
      { staged: { id: this.nextId("clause"), tokens: [], draft: "", caret: 0, locked: false, editing: null } },
      () => {
        const el = document.getElementById("staged-clause-input");
        if (el) el.focus();
      }
    );
  };

  updateStaged = (patch, cb) => {
    this.setState(
      prev => (prev.staged ? { staged: { ...prev.staged, ...patch } } : null),
      cb
    );
  };

  // ── Composing ──────────────────────────────────────────────────────────────

  insertStagedToken = (kind, value, index) => {
    this.setState(prev => {
      if (!prev.staged) return null;
      const at = index === undefined ? prev.staged.tokens.length : index;
      const tokens = [...prev.staged.tokens];
      tokens.splice(at, 0, { id: this.nextId("tok"), kind, value });
      return { staged: { ...prev.staged, tokens, caret: at + 1 } };
    });
  };

  removeStagedTokenAt = (index) => {
    this.setState(prev => {
      if (!prev.staged) return null;
      const tokens = prev.staged.tokens.filter((_, i) => i !== index);
      const caret = prev.staged.caret > index ? prev.staged.caret - 1 : prev.staged.caret;
      return { staged: { ...prev.staged, tokens, caret: Math.min(caret, tokens.length) } };
    });
  };

  commitStagedDraft = () => {
    const { staged } = this.state;
    if (!staged) return;
    const draft = staged.draft.trim();
    if (!draft) return;
    this.setState(prev => {
      if (!prev.staged) return null;
      const at = Math.min(prev.staged.caret, prev.staged.tokens.length);
      const tokens = [...prev.staged.tokens];
      tokens.splice(at, 0, { id: this.nextId("tok"), kind: "text", value: draft });
      return { staged: { ...prev.staged, tokens, draft: "", caret: at + 1 } };
    });
  };

  // mousedown with preventDefault rather than click, so the input never blurs
  // and a pending draft is committed exactly once, at the old caret.
  handleSlotActivate = (index, e) => {
    if (e) e.preventDefault();
    const { staged } = this.state;
    if (!staged) return;
    const draft = staged.draft.trim();
    const caret = Math.min(staged.caret, staged.tokens.length);
    let target = index;
    if (draft) {
      this.commitStagedDraft();
      if (index > caret) target = index + 1;
    }
    this.updateStaged({ caret: target }, () => {
      const el = document.getElementById("staged-clause-input");
      if (el) el.focus();
    });
  };

  handleStagedKeyDown = (e) => {
    const { staged } = this.state;
    if (!staged) return;
    const { draft, caret, tokens } = staged;

    if (e.key === "Enter") {
      e.preventDefault();
      if (draft.trim()) this.commitStagedDraft();
      else if (tokens.length) this.handleLockClause();
      return;
    }
    if (!draft && e.key === "ArrowLeft" && caret > 0) {
      e.preventDefault();
      this.updateStaged({ caret: caret - 1 });
      return;
    }
    if (!draft && e.key === "ArrowRight" && caret < tokens.length) {
      e.preventDefault();
      this.updateStaged({ caret: caret + 1 });
      return;
    }
    if (!draft && e.key === "Backspace" && caret > 0) {
      e.preventDefault();
      this.removeStagedTokenAt(caret - 1);
    }
  };

  handleSlotDragOver = (index, e) => {
    if (this.dragKind !== "word" || !this.state.staged || this.state.staged.locked) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = "copy";
    if (this.state.slotOver !== index) this.setState({ slotOver: index });
  };

  handleSlotDragLeave = () => {
    if (this.state.slotOver !== null) this.setState({ slotOver: null });
  };

  handleSlotDrop = (index, e) => {
    if (this.dragKind !== "word" || !this.draggedWord) return;
    e.preventDefault();
    e.stopPropagation();
    this.insertStagedToken("word", this.draggedWord.spelling, index);
    this.setState({ slotOver: null, draggingWord: false });
    this.draggedWord = null;
    this.dragKind = null;
  };

  // Dropping on the tile rather than a slot appends at the end.
  handleStagedDragOver = (e) => {
    if (this.dragKind !== "word" || !this.state.staged || this.state.staged.locked) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  };

  handleStagedDrop = (e) => {
    if (this.dragKind !== "word" || !this.draggedWord) return;
    e.preventDefault();
    this.insertStagedToken("word", this.draggedWord.spelling);
    this.setState({ slotOver: null, draggingWord: false });
    this.draggedWord = null;
    this.dragKind = null;
  };

  // Words arrive in their base form — "lesen", not "liest" — so a token has to
  // be editable in place, the same way a position chip is. mousedown with
  // preventDefault keeps the caret input from blurring, so a pending draft is
  // committed exactly once and the token index is corrected for the insert.
  handleTokenEdit = (index, e) => {
    if (e) e.preventDefault();
    const { staged } = this.state;
    if (!staged || staged.locked) return;
    const draft = staged.draft.trim();
    const caret = Math.min(staged.caret, staged.tokens.length);
    let target = index;
    if (draft) {
      this.commitStagedDraft();
      if (index >= caret) target = index + 1;
    }
    this.setState(
      prev => {
        if (!prev.staged) return null;
        const tok = prev.staged.tokens[target];
        if (!tok) return null;
        return { staged: { ...prev.staged, editing: { index: target, value: tok.value } } };
      },
      () => {
        const el = document.getElementById("staged-token-input");
        if (el) { el.focus(); el.select(); }
      }
    );
  };

  handleTokenEditChange = (value) => {
    this.setState(prev =>
      prev.staged && prev.staged.editing
        ? { staged: { ...prev.staged, editing: { ...prev.staged.editing, value } } }
        : null
    );
  };

  // Clearing a token out commits as a deletion, matching the chip behaviour.
  handleTokenEditCommit = () => {
    this.setState(prev => {
      if (!prev.staged || !prev.staged.editing) return null;
      const { index, value } = prev.staged.editing;
      const trimmed = value.trim();
      const tokens = [...prev.staged.tokens];
      if (trimmed) tokens[index] = { ...tokens[index], value: trimmed };
      else tokens.splice(index, 1);
      const caret = Math.min(prev.staged.caret, tokens.length);
      return { staged: { ...prev.staged, tokens, caret, editing: null } };
    });
  };

  handleTokenEditCancel = () => {
    this.setState(prev =>
      prev.staged ? { staged: { ...prev.staged, editing: null } } : null
    );
  };

  // Enter and Escape name a focus successor (R12, D-17): the token's button, or
  // the clause input when the commit emptied the token. A blur commit does not,
  // so clicking elsewhere never pulls focus back. Focus only; the index logic
  // in handleTokenEdit and the commit's setState are unchanged.
  queueTokenEditFocus(emptied) {
    const { staged } = this.state;
    const editing = staged && staged.editing;
    const tok = editing && staged.tokens[editing.index];
    if (!tok) return;
    const id = `cs-token-${tok.id}`;
    this.queueFocus(() =>
      (!emptied && document.getElementById(id)) || document.getElementById("staged-clause-input")
    );
  }

  handleTokenEditKeyDown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      const { staged } = this.state;
      this.queueTokenEditFocus(!!(staged && staged.editing && !staged.editing.value.trim()));
      this.handleTokenEditCommit();
    }
    if (e.key === "Escape") {
      e.preventDefault();
      this.queueTokenEditFocus(false);
      this.handleTokenEditCancel();
    }
  };

  // ── Locking and placing ────────────────────────────────────────────────────

  // Folds an in-flight token edit and any pending draft into the token list in
  // a single update — the lock button suppresses blur, so neither would have
  // committed on its own.
  handleLockClause = () => {
    this.queueFocus(() => document.querySelector(".cs__compose .cs__clause--locked .cs__clause-move"));
    this.setState(prev => {
      if (!prev.staged || prev.staged.locked) return null;
      const tokens = [...prev.staged.tokens];

      const editing = prev.staged.editing;
      if (editing) {
        const value = editing.value.trim();
        if (value) tokens[editing.index] = { ...tokens[editing.index], value };
        else tokens.splice(editing.index, 1);
      }

      const draft = prev.staged.draft.trim();
      if (draft) {
        const at = Math.min(prev.staged.caret, tokens.length);
        tokens.splice(at, 0, { id: this.nextId("tok"), kind: "text", value: draft });
      }

      if (!tokens.length) return null; // nothing to lock
      return {
        staged: {
          ...prev.staged,
          tokens,
          draft: "",
          editing: null,
          caret: tokens.length,
          locked: true,
        },
      };
    });
  };

  handleStagedDragStart = (e) => {
    const { staged } = this.state;
    if (!staged || !staged.locked) {
      e.preventDefault();
      return;
    }
    this.draggedWord = null;
    this.dragKind = "place-clause";
    e.dataTransfer.effectAllowed = "move";
    try { e.dataTransfer.setData("text/plain", "clause"); } catch (_) {}
    this.setState({ draggingClause: true, movingClause: null });
  };

  handlePlacedDragStart = (clauseId, e) => {
    this.draggedWord = null;
    this.dragKind = "move-clause";
    this.movingClauseId = clauseId;
    e.dataTransfer.effectAllowed = "move";
    try { e.dataTransfer.setData("text/plain", "clause"); } catch (_) {}
    this.setState({ draggingClause: true, movingClause: null });
  };

  isClauseDrag() {
    return this.dragKind === "place-clause" || this.dragKind === "move-clause";
  }

  handleZoneDragOver = (anchor, e) => {
    if (!this.isClauseDrag()) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (this.state.clauseDropAnchor !== anchor) {
      this.setState({ clauseDropAnchor: anchor });
    }
  };

  handleZoneDragLeave = () => {
    if (this.state.clauseDropAnchor !== null) this.setState({ clauseDropAnchor: null });
  };

  handleZoneDrop = (anchor, e) => {
    if (!this.isClauseDrag()) return;
    e.preventDefault();
    this.placeClause(this.dragKind, this.movingClauseId, anchor);
    this.movingClauseId = null;
    this.dragKind = null;
  };

  // Shared by a drop on an insertion point and by "Place clause here".
  // kind "place-clause" locks the staged clause into the sentence; "move-clause"
  // moves the placed clause `id` to the anchor.
  placeClause = (kind, id, anchor) => {
    let applied = false;
    this.setState(prev => {
      const next = {
        clauseDropAnchor: null,
        draggingClause: false,
        editTargetOver: false,
        movingClause: null,
      };
      if (kind === "place-clause") {
        if (!prev.staged) return next;
        const { id: stagedId, tokens } = prev.staged;
        next.clauses = [...prev.clauses, { id: stagedId, after: anchor, tokens }];
        next.staged = null;
        applied = true;
      } else {
        const clause = prev.clauses.find(c => c.id === id);
        if (!clause) return next;
        // Re-appending puts it last within its new anchor group.
        const rest = prev.clauses.filter(c => c.id !== id);
        next.clauses = [...rest, { ...clause, after: anchor }];
        applied = true;
      }
      return next;
    }, () => {
      // R21: a clause placement is announced like a word placement.
      if (!applied) return;
      const where = anchor < 0 ? "before position 1" : `after position ${anchor + 1}`;
      announce(`Clause ${kind === "move-clause" ? "moved" : "placed"} ${where}`);
    });
  };

  // ── Moving a clause by keyboard ────────────────────────────────────────────

  handleMoveClause = (id, placed) => {
    this.setState({ movingClause: { id, placed }, selectedWord: null, wordTranslation: null });
  };

  handlePlaceClauseClick = (anchor) => {
    const { movingClause } = this.state;
    if (!movingClause) return;
    this.queueFocus(() => document.getElementById(`cs-move-${movingClause.id}`));
    this.placeClause(movingClause.placed ? "move-clause" : "place-clause", movingClause.id, anchor);
  };

  handleEditThisClause = () => {
    const { movingClause, staged } = this.state;
    if (!movingClause || !movingClause.placed || staged) return;
    this.reopenClause(movingClause.id);
  };

  handleBuilderKeyDown = (e) => {
    const { movingClause } = this.state;
    if (e.key === "Escape" && movingClause) {
      // Cancelling changes neither sentence nor clauses, so the clause is still there.
      this.queueFocus(() => document.getElementById(`cs-move-${movingClause.id}`));
      this.setState({ movingClause: null });
    }
  };

  // ── Back to edit ───────────────────────────────────────────────────────────

  handleEditTargetDragOver = (e) => {
    // Only a placed clause can come back for editing, and only if the staging
    // row is free.
    if (this.dragKind !== "move-clause" || this.state.staged) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (!this.state.editTargetOver) this.setState({ editTargetOver: true });
  };

  handleEditTargetDragLeave = () => {
    if (this.state.editTargetOver) this.setState({ editTargetOver: false });
  };

  handleEditTargetDrop = (e) => {
    if (this.dragKind !== "move-clause" || this.state.staged) return;
    e.preventDefault();
    this.reopenClause(this.movingClauseId);
    this.movingClauseId = null;
    this.dragKind = null;
  };

  // Shared by a drop on Edit Clause and by "Edit this clause": a placed clause
  // goes back to the staging row, unlocked, with its text intact.
  reopenClause = (id) => {
    this.setState(prev => {
      const clause = prev.clauses.find(c => c.id === id);
      if (!clause) return { editTargetOver: false, draggingClause: false, movingClause: null };
      return {
        clauses: prev.clauses.filter(c => c.id !== id),
        staged: {
          id: clause.id,
          tokens: clause.tokens,
          draft: "",
          caret: clause.tokens.length,
          locked: false,
          editing: null,
        },
        editTargetOver: false,
        draggingClause: false,
        movingClause: null,
      };
    }, () => {
      const el = document.getElementById("staged-clause-input");
      if (el) el.focus();
    });
  };

  // ── Deleting ───────────────────────────────────────────────────────────────

  handleDiscardStaged = (e) => {
    if (e) e.stopPropagation();
    this.queueFocus(() => this.clauseInputOrButton());
    this.setState({ staged: null, movingClause: null });
  };

  handleRemoveClause = (clauseId, e) => {
    if (e) e.stopPropagation();
    const order = this.placedClauseIds();
    const at = order.indexOf(clauseId);
    const successor = order[at + 1] || order[at - 1]; // next clause, else previous
    this.queueFocus(() =>
      (successor && document.getElementById(`cs-move-${successor}`)) || this.clauseInputOrButton()
    );
    this.setState(prev => ({
      clauses: prev.clauses.filter(c => c.id !== clauseId),
      movingClause: prev.movingClause && prev.movingClause.id === clauseId ? null : prev.movingClause,
    }));
  };

  // ── Chip handlers ──────────────────────────────────────────────────────────

  handleChipClick = (posIdx, wordIdx) => {
    const word = this.props.sentence[posIdx].text[wordIdx];
    this.setState({ editingChip: { posIdx, wordIdx, value: word } });
  };

  handleChipChange = (value) => {
    this.setState(prev => ({ editingChip: { ...prev.editingChip, value } }));
  };

  // `refocus` is true for Enter and Tab, which commit from the keyboard and
  // leave focus on the input that is about to unmount. A blur commit leaves
  // focus where the user sent it.
  handleChipCommit = (refocus) => {
    const { editingChip } = this.state;
    if (!editingChip) return;
    const { posIdx, wordIdx, value } = editingChip;
    const currentText = this.props.sentence[posIdx].text;
    const trimmed = value.trim();
    if (refocus === true) {
      this.queueFocus(() =>
        trimmed
          ? document.getElementById(`cs-chip-${posIdx}-${wordIdx}`)
          : this.chipOrPlaceButton(posIdx, wordIdx)
      );
    }
    const newText = trimmed
      ? currentText.map((w, i) => i === wordIdx ? trimmed : w)
      : currentText.filter((_, i) => i !== wordIdx);
    this.props.updateSentence(posIdx, newText.length ? newText : [""], posIdx);
    this.setState({ editingChip: null });
  };

  handleChipCancel = () => {
    const { editingChip } = this.state;
    if (editingChip) {
      const { posIdx, wordIdx } = editingChip;
      this.queueFocus(() => document.getElementById(`cs-chip-${posIdx}-${wordIdx}`));
    }
    this.setState({ editingChip: null });
  };

  handleRemoveChip = (posIdx, wordIdx, e) => {
    e.stopPropagation();
    this.queueFocus(() => this.chipOrPlaceButton(posIdx, wordIdx));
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
            ref={this.chipInputRef}
            value={editingChip.value}
            aria-label={`Edit word, position ${posIdx + 1}`}
            onChange={e => this.handleChipChange(e.target.value)}
            lang="de"
            onBlur={() => this.handleChipCommit()}
            onKeyDown={e => {
              if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); this.handleChipCommit(true); }
              if (e.key === "Escape") this.handleChipCancel();
            }}
          />
        );
      }
      return (
        <span key={wIdx} className="cs__chip">
          <button
            type="button"
            className="cs__chip-text"
            id={`cs-chip-${posIdx}-${wIdx}`}
            lang="de"
            onClick={e => { e.stopPropagation(); this.handleChipClick(posIdx, wIdx); }}
            title="Click to edit"
          >
            {word}
          </button>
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
        lang="de"
        aria-pressed={isSelected ? "true" : "false"}
        draggable
        onDragStart={(e) => this.handleDragStart(word, e)}
        onDragEnd={this.handleDragEnd}
        onClick={() => this.selectWord(word)}
      >
        {word.spelling}
      </button>
    );
  }

  // Counter and Recycle button under a paging basket. The button suppresses
  // mousedown, like the staged slots, so a staged draft or chip edit keeps
  // focus; onClick also covers Enter and Space.
  renderBasketFooter(key, label, footer) {
    if (!footer) return null;
    return (
      <div className="cs__basket-footer">
        <p className="cs__basket-count" aria-live="polite">
          {`Showing ${footer.start}–${footer.end} of ${footer.total}`}
        </p>
        <button
          type="button"
          className="bold--sm cs__recycle-btn"
          aria-label={`Recycle Vocab, ${label}`}
          onMouseDown={e => e.preventDefault()}
          onClick={() => this.handleRecycle(key, footer.pages)}
        >
          Recycle Vocab
        </button>
      </div>
    );
  }

  // Slot i sits before token i; the last slot sits after the final token. The
  // text input is rendered at whichever slot holds the caret, so typing and
  // word drops both land at that point rather than only at the end.
  // Slot i sits before token i; the last sits after the final token. The text
  // input renders at whichever slot holds the caret, so typing and word drops
  // both land at that point rather than only at the end.
  renderStagedSlot(index) {
    const over = this.state.slotOver === index;
    return (
      <span
        role="presentation"
        key={`slot-${index}`}
        className={
          "cs__slot" +
          (this.state.draggingWord ? " cs__slot--armed" : "") +
          (over ? " cs__slot--over" : "")
        }
        onMouseDown={e => this.handleSlotActivate(index, e)}
        onDragOver={e => this.handleSlotDragOver(index, e)}
        onDragLeave={this.handleSlotDragLeave}
        onDrop={e => this.handleSlotDrop(index, e)}
        title="Type or drop a word here"
      />
    );
  }

  // The staging row: the one clause a student is allowed to edit.
  renderStagedClause() {
    const { staged } = this.state;
    if (!staged) return null;

    const { tokens, draft, caret, locked, editing } = staged;
    const empty = tokens.length === 0 && !draft.trim();

    if (locked) {
      return (
        <span className="cs__compose">
          {this.renderClauseTile(staged, { placed: false })}
        </span>
      );
    }

    const input = (
      <input
        key="input"
        id="staged-clause-input"
        lang="de"
        className={`cs__clause-input${empty ? " cs__clause-input--initial" : ""}`}
        value={draft}
        placeholder={empty ? "type or drag words in\u2026" : ""}
        aria-label="Clause text"
        onChange={e => this.updateStaged({ draft: e.target.value })}
        onBlur={this.commitStagedDraft}
        onKeyDown={this.handleStagedKeyDown}
      />
    );

    const parts = [];
    const safeCaret = Math.min(caret, tokens.length);
    for (let n = 0; n <= tokens.length; n++) {
      parts.push(n === safeCaret ? input : this.renderStagedSlot(n));
      if (n < tokens.length) {
        const tok = tokens[n];
        if (editing && editing.index === n) {
          parts.push(
            <input
              key={tok.id}
              id="staged-token-input"
              lang="de"
              className="cs__clause-token-input"
              value={editing.value}
              size={Math.max(editing.value.length + 1, 4)}
              aria-label={`Edit ${tok.value}`}
              onChange={e => this.handleTokenEditChange(e.target.value)}
              onBlur={this.handleTokenEditCommit}
              onKeyDown={this.handleTokenEditKeyDown}
            />
          );
        } else {
          parts.push(
            <span key={tok.id} className={`cs__clause-token cs__clause-token--${tok.kind}`}>
              {/* mousedown keeps the §7 path; Enter or Space arrives as a click with
                  no pointer (detail 0), so a mouse click never edits twice. */}
              <button
                type="button"
                id={`cs-token-${tok.id}`}
                className="cs__clause-token-text"
                lang="de"
                onMouseDown={e => this.handleTokenEdit(n, e)}
                onClick={e => { if (e.detail === 0) this.handleTokenEdit(n); }}
                title="Click to edit — e.g. lesen → liest"
              >
                {tok.value}
              </button>
              <button
                className="cs__clause-token-remove"
                onClick={() => this.removeStagedTokenAt(n)}
                onMouseDown={e => e.stopPropagation()}
                aria-label={`Remove ${tok.value}`}
              >
                <FontAwesomeIcon icon="times" />
              </button>
            </span>
          );
        }
      }
    }

    return (
      <span className="cs__compose">
        <button
          className="cs__clause-lock"
          onClick={this.handleLockClause}
          onMouseDown={e => e.preventDefault()}
          disabled={empty}
          title={empty ? "Add a word first" : "Lock this clause, then drag it into the sentence"}
          aria-label="Lock clause"
        >
          <FontAwesomeIcon icon="check" />
        </button>
        <span
          role="presentation"
          className="cs__clause cs__clause--editing"
          onDragOver={this.handleStagedDragOver}
          onDrop={this.handleStagedDrop}
        >
          {parts}
          <button
            className="cs__clause-remove"
            onClick={this.handleDiscardStaged}
            onMouseDown={e => e.stopPropagation()}
            title="Discard this clause"
            aria-label="Discard this clause"
          >
            <FontAwesomeIcon icon="times" />
          </button>
        </span>
      </span>
    );
  }

  // A locked clause: inert text, draggable, deletable. Used both in the staging
  // row (before placement) and inside the sentence field (after).
  renderClauseTile(clause, { placed }) {
    const moving = placed
      ? this.state.draggingClause && this.movingClauseId === clause.id
      : this.state.draggingClause && this.dragKind === "place-clause";

    const { movingClause } = this.state;
    const picked = !!movingClause && movingClause.id === clause.id;
    const text = clause.tokens.map(t => t.value).join(" ");

    return (
      <span
        role="presentation"
        key={clause.id}
        className={`cs__clause cs__clause--locked${moving ? " cs__clause--moving" : ""}${picked ? " cs__clause--picked" : ""}`}
        draggable
        onDragStart={
          placed
            ? e => this.handlePlacedDragStart(clause.id, e)
            : this.handleStagedDragStart
        }
        onDragEnd={this.handleDragEnd}
        title={placed ? "Drag to move, or back to Edit Clause to change it" : "Drag into the sentence"}
      >
        <span className="cs__clause-grip" aria-hidden="true">
          <FontAwesomeIcon icon="grip-vertical" />
        </span>
        <span className="cs__clause-text" lang="de">
          {text}
        </span>
        <button
          type="button"
          className="cs__clause-move"
          id={`cs-move-${clause.id}`}
          aria-label={`Move ${text}`}
          onClick={() => this.handleMoveClause(clause.id, placed)}
        >
          Move
        </button>
        <button
          className="cs__clause-remove"
          onClick={e =>
            placed ? this.handleRemoveClause(clause.id, e) : this.handleDiscardStaged(e)
          }
          onMouseDown={e => e.stopPropagation()}
          title="Delete this clause"
          aria-label="Delete this clause"
        >
          <FontAwesomeIcon icon="times" />
        </button>
      </span>
    );
  }

  // Keyboard alternative to dropping a clause on the zone beside it. The zone
  // stays aria-hidden; the visible text is short and the name carries the rest.
  renderPlaceClauseButton(anchor) {
    return (
      <button
        key={`place-clause-${anchor}`}
        type="button"
        className="cs__place-clause-btn"
        aria-label={anchor < 0 ? "Place clause here, before position 1" : `Place clause here, after position ${anchor + 1}`}
        onClick={() => this.handlePlaceClauseClick(anchor)}
      >
        Place
      </button>
    );
  }

  renderDropZone(anchor) {
    const { clauseDropAnchor, draggingClause } = this.state;
    const active = clauseDropAnchor === anchor;
    return (
      <span
        key={`zone-${anchor}`}
        className={
          "cs__zone" +
          (draggingClause ? " cs__zone--armed" : "") +
          (active ? " cs__zone--active" : "")
        }
        onDragOver={e => this.handleZoneDragOver(anchor, e)}
        onDragLeave={this.handleZoneDragLeave}
        onDrop={e => this.handleZoneDrop(anchor, e)}
        aria-hidden="true"
      />
    );
  }

  // The field mirrors the positions: one read-only tile per filled position,
  // with clause tiles and their drop zones interleaved at position boundaries.
  renderField() {
    const { sentence } = this.props;
    const { movingClause } = this.state;
    const nodes = [];

    this.clausesAt(-1).forEach(c => nodes.push(this.renderClauseTile(c, { placed: true })));
    nodes.push(this.renderDropZone(-1));
    if (movingClause) nodes.push(this.renderPlaceClauseButton(-1));

    this.getPositionList().forEach((pos, idx) => {
      if (this.posHasWords(idx)) {
        const punc = pos.punctuation === "period" ? "." : pos.punctuation === "comma" ? "," : "";
        nodes.push(
          <span key={`seg-${idx}`} className="cs__seg" lang="de" title={pos.description}>
            {sentence[idx].text.join(" ") + punc}
          </span>
        );
      }
      this.clausesAt(idx).forEach(c => nodes.push(this.renderClauseTile(c, { placed: true })));
      nodes.push(this.renderDropZone(idx));
      if (movingClause) nodes.push(this.renderPlaceClauseButton(idx));
    });

    return nodes;
  }

  // ── Render ─────────────────────────────────────────────────────────────────

  render() {
    const { assignment, sentence, wordInfo, paradigm, translation, sentenceExamples } = this.props;
    const {
      selectedWord, wordInfoLoading, wordTranslation, dragOverPosition,
      sentenceLog, copyBTNClicked, clauses, staged, draggingClause, editTargetOver, movingClause,
    } = this.state;
    // The button turns into the "edit again" drop target only while a clause
    // that is already placed is being dragged and the staging row is free.
    const isEditTarget = draggingClause && this.dragKind === "move-clause" && !staged;

    const isLoading = !assignment || Array.isArray(assignment);
    if (isLoading) {
      return (
        <PageTemplate title="Language Set">
          <div className="loader" role="status">
            <span className="cs__sr-only">Loading assignment…</span>
          </div>
        </PageTemplate>
      );
    }

    const baskets = this.buildBaskets();
    const positionList = this.getPositionList();
    const sentenceText = this.buildSentenceText();
    const { isVocab } = baskets;
    // Recycle Vocab (null when off, and always for passage / free form).
    const recycle = readRecycle(assignment);
    const werView = this.visibleBasket("wer", baskets.wer, recycle);
    const wasView = this.visibleBasket("was", baskets.was, recycle);
    const grabBagView = this.visibleBasket("grabBag", baskets.grabBag, recycle);

    return (
      <PageTemplate title="Language Set">
        {/* ── Action bar ──────────────────────────────────────────────── */}
        <div className="cs__action-bar" role="presentation" onKeyDown={this.handleBuilderKeyDown}>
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
              id="cs-clear-all"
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
                aria-label="Export your work"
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
                aria-label="Export as ECS entry JSON"
              >
                <FontAwesomeIcon icon="file-export" />
              </button>
            )}
            <button
              className={`cs__copy-btn${copyBTNClicked ? " cs__copy-btn--active" : ""}`}
              onClick={this.handleCopy}
              title="Copy sentence to clipboard"
              aria-label="Copy sentence to clipboard"
            >
              <FontAwesomeIcon icon={copyBTNClicked ? "check" : "clipboard"} />
            </button>
          </div>
        </div>

        {/* ── Three-column layout ──────────────────────────────────────── */}
        <div className="cs__layout" role="presentation" onKeyDown={this.handleBuilderKeyDown}>
          {/* Left: Word Info Panel */}
          <aside className="cs__panel" tabIndex="0" aria-labelledby="cs-info-title">
            <h2 className="cs__panel-title" id="cs-info-title">Word Info</h2>
            {!selectedWord && (
              <p className="cs__info-empty">
                Click or drag any word to view its grammatical forms.
              </p>
            )}
            {selectedWord && wordInfoLoading && (
              <React.Fragment>
                <p className="cs__info-word bold--lg" lang="de">{selectedWord.spelling}</p>
                <p className="cs__info-loading">Loading…</p>
              </React.Fragment>
            )}
            {selectedWord && !wordInfoLoading && wordInfo && !wordInfo.error && (
              <React.Fragment>
                {wordInfo.tokens.map((tok, i) => (
                  <div key={i} className="cs__info-token">
                    <p className="cs__info-word bold--lg" lang="de">{tok.text}</p>
                    {wordTranslation && i === 0 && (
                      <p className="cs__info-translation" lang="en">{wordTranslation}</p>
                    )}
                    <p className="cs__info-type bold--sm">{tok.pos}</p>
                    {tok.lemma && tok.lemma !== tok.text && (
                      <div className="cs__info-feature">
                        <span className="cs__info-feature-key">Lemma</span>
                        <span className="cs__info-feature-val cs__info-lemma" lang="de">{tok.lemma}</span>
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
                    <p className="cs__paradigm-title bold--sm">Conjugation — <span className="cs__paradigm-lemma" lang="de">{paradigm.lemma}</span></p>
                    <table className="cs__paradigm-table">
                      <thead>
                        <tr>
                          <th scope="col"><span className="cs__sr-only">Person</span></th>
                          <th scope="col">Present</th>
                          <th scope="col">Simple Past</th>
                        </tr>
                      </thead>
                      <tbody>
                        {["ich","du","er/sie/es","wir","ihr","sie/Sie"].map(pronoun => (
                          <tr key={pronoun}>
                            <th scope="row" className="cs__paradigm-label" lang="de">{pronoun}</th>
                            <td lang="de">{paradigm.present && paradigm.present[pronoun]}</td>
                            <td lang="de">{paradigm.simple_past && paradigm.simple_past[pronoun]}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {paradigm.hilfsverb && paradigm.partizip_ii && (
                      <div className="cs__paradigm-perfekt">
                        <span className="cs__paradigm-label">Perfekt</span>
                        <span className="cs__paradigm-perfekt-form" lang="de">{paradigm.hilfsverb === "haben" ? "hat" : "ist"} {paradigm.partizip_ii}</span>
                      </div>
                    )}
                  </div>
                )}
                {paradigm && paradigm.type === "noun" && !paradigm.error && (
                  <div className="cs__paradigm">
                    <p className="cs__paradigm-title bold--sm">Declension — <span className="cs__paradigm-lemma" lang="de">{paradigm.lemma}</span></p>
                    <table className="cs__paradigm-table">
                      <thead>
                        <tr>
                          <th scope="col"><span className="cs__sr-only">Case</span></th>
                          <th scope="col">Singular</th>
                          <th scope="col">Plural</th>
                        </tr>
                      </thead>
                      <tbody>
                        {["Nominative","Accusative","Dative","Genitive"].map(c => (
                          <tr key={c}>
                            <th scope="row" className="cs__paradigm-label">{c}</th>
                            <td lang="de">{paradigm.singular && paradigm.singular[c]}</td>
                            <td lang="de">{paradigm.plural && paradigm.plural[c]}</td>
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
                <p className="cs__info-word bold--lg" lang="de">{selectedWord.spelling}</p>
                <p className="cs__info-stub">
                  Word info unavailable — make sure the Rule Engine is running.
                </p>
              </React.Fragment>
            )}
          </aside>

          {/* Center: Translation -> Examples -> Sentence field -> Positions -> Baskets */}
          <div className="cs__center">
            {/* Translation */}
            <section className="cs__strip cs__translation">
              <h2 className="cs__strip-title bold--sm">Translation</h2>
              <p className="cs__translation-value" lang="en">
                {translation && translation.translation
                  ? translation.translation
                  : translation && translation.error === "no_key"
                  ? "Add a DeepL API key to enable translation."
                  : translation && translation.error
                  ? "Translation unavailable"
                  : sentenceText.trim()
                  ? "Translating…"
                  : "Build a sentence below to see its translation."}
              </p>
            </section>

            {/* Editable sentence field — scaffold; free typing and clause
                insertion are not wired up yet. */}
            <section className="cs__strip cs__sentence-field">
              <div className="cs__strip-head">
                <h2 className="cs__strip-title bold--sm">Sentence</h2>
                {/* The button becomes the clause being composed, in place. When
                    idle it doubles as the drop target that reopens a placed
                    clause, which is why it relabels while one is in hand. */}
                {staged ? (
                  this.renderStagedClause()
                ) : movingClause && movingClause.placed ? (
                  <button
                    type="button"
                    className="cs__clause-source cs__clause-source--target"
                    onClick={this.handleEditThisClause}
                    title="Edit this clause again"
                  >
                    <FontAwesomeIcon icon="pencil-alt" className="mr-10" />
                    Edit this clause
                  </button>
                ) : (
                  <button
                    className={
                      "cs__clause-source" +
                      (isEditTarget ? " cs__clause-source--target" : "") +
                      (editTargetOver ? " cs__clause-source--over" : "")
                    }
                    onClick={this.handleCreateClause}
                    onDragOver={this.handleEditTargetDragOver}
                    onDragLeave={this.handleEditTargetDragLeave}
                    onDrop={this.handleEditTargetDrop}
                    title={
                      isEditTarget
                        ? "Drop here to edit this clause again"
                        : "Start a new clause"
                    }
                  >
                    <FontAwesomeIcon icon={isEditTarget ? "pencil-alt" : "plus"} className="mr-10" />
                    {isEditTarget ? "Edit Clause" : "Clause"}
                  </button>
                )}
              </div>

              <div
                className={`cs__field${draggingClause ? " cs__field--arming" : ""}`}
                role="group"
                aria-label="Sentence"
              >
                {this.renderField()}
              </div>

              <p className="cs__strip-empty">
                {staged && !staged.locked
                  ? "Type or drag words into the clause, then select Lock clause to lock it."
                  : staged
                  ? "Locked. Drag it into the sentence wherever it belongs, or select Move and then Place clause here."
                  : sentenceText.trim() || clauses.length > 0
                  ? "Positions build the sentence. Add a clause to drop one in between."
                  : "Fill the positions below to build your sentence, then add a clause."}
              </p>
            </section>

            {/* Positions */}
            <section className="cs__builder">
              <p className="cs__builder-hint">
                Select a word from a basket below, then choose a position&apos;s Place button, or drag the word onto a position.
              </p>
              <div className="cs__positions">
                {positionList.map((pos, idx) => {
                  const filled = this.posHasWords(idx);
                  const isDragOver = dragOverPosition === idx;
                  return (
                    <div
                      key={idx}
                      className="cs__position"
                      role="group"
                      aria-label={`Position ${idx + 1}: ${pos.description}${filled ? ", " + sentence[idx].text.join(" ") : ", empty"}`}
                    >
                      <div
                        role="presentation"
                        className={`cs__position-slot${isDragOver ? " cs__position-slot--dragover" : ""}${filled ? " cs__position-slot--filled" : ""}`}
                        onDragOver={(e) => this.handleDragOver(idx, e)}
                        onDragLeave={this.handleDragLeave}
                        onDrop={(e) => this.handleDrop(idx, e)}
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
                      <button
                        type="button"
                        className="cs__place-btn"
                        id={`cs-place-${idx}`}
                        aria-label={selectedWord
                          ? `Place ${selectedWord.spelling} in position ${idx + 1}, ${pos.description}`
                          : `Position ${idx + 1}, ${pos.description}: select a word first`}
                        aria-disabled={selectedWord ? undefined : "true"}
                        onClick={() => this.handlePlaceClick(idx)}
                      >
                        {selectedWord ? "Place" : "Select a word first"}
                      </button>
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
                    <h3 className="cs__basket-title">
                      <span lang="de">Wer?</span>{" "}
                      <span className="cs__basket-subtitle" lang="en">(Actors)</span>
                    </h3>
                    <div className="cs__basket-words">
                      {baskets.wer.length === 0 && (
                        <span className="cs__basket-empty">&mdash;</span>
                      )}
                      {werView.words.map(word => this.renderWordBtn(word))}
                    </div>
                    {this.renderBasketFooter("wer", "Wer?", werView.footer)}
                  </div>

                  <div className="cs__basket">
                    <h3 className="cs__basket-title">
                      <span lang="de">Was?</span>{" "}
                      <span className="cs__basket-subtitle" lang="en">(Actions)</span>
                    </h3>
                    <div className="cs__basket-words">
                      {baskets.was.length === 0 && (
                        <span className="cs__basket-empty">&mdash;</span>
                      )}
                      {wasView.words.map(word => this.renderWordBtn(word))}
                    </div>
                    {this.renderBasketFooter("was", "Was?", wasView.footer)}
                  </div>
                </React.Fragment>
              )}

              <div className={`cs__basket${isVocab ? " cs__basket--wide" : " cs__basket--full"}`}>
                <h3 className="cs__basket-title">
                  {isVocab ? "Modifiers" : "Words"}
                </h3>
                <div className="cs__basket-words">
                  {baskets.grabBag.length === 0 && (
                    <span className="cs__basket-empty">&mdash;</span>
                  )}
                  {grabBagView.words.map(word => this.renderWordBtn(word))}
                </div>
                {this.renderBasketFooter(
                  "grabBag",
                  isVocab ? "Modifiers" : "Words",
                  grabBagView.footer
                )}
              </div>
            </div>
          </div>

          {/* Right: Sentence Log */}
          <aside className="cs__panel" tabIndex="0" aria-labelledby="cs-log-title">
            <h2 className="cs__panel-title" id="cs-log-title">Sentence Log</h2>
            <div className="cs__log-current">
              <p className="bold--sm cs__log-label">Current:</p>
              <p className="cs__log-sentence" lang="de">{sentenceText || "—"}</p>
            </div>
            <div className="cs__log-history">
              <p className="bold--sm cs__log-label">Copied:</p>
              {sentenceLog.length === 0 ? (
                <p className="cs__log-empty">No sentences copied yet.</p>
              ) : (
                sentenceLog.map((entry, i) => (
                  <div key={i} className="cs__log-entry">
                    <span className="cs__log-time">{entry.time}</span>
                    <p className="cs__log-sentence" lang="de">{entry.text}</p>
                  </div>
                ))
              )}
            </div>

            {/* Example sentences — moved out of the centre column to give the
                builder more height. */}
            <div className="cs__examples">
              <h2 className="cs__panel-title cs__examples-title">
                Example Sentences
                {sentenceExamples &&
                  sentenceExamples.query &&
                  sentenceExamples.query !== sentenceText && (
                    <span className="cs__examples-query">
                      {" "}
                      &mdash; for "<span className="cs__examples-query-text" lang="de">{sentenceExamples.query}</span>"
                    </span>
                  )}
              </h2>
              {sentenceExamples && sentenceExamples.examples && sentenceExamples.examples.length > 0 ? (
                sentenceExamples.examples.map((ex, i) => (
                  <div key={i} className="cs__example">
                    <p className="cs__example-de" lang="de">{ex.de}</p>
                    {ex.en && <p className="cs__example-en" lang="en">{ex.en}</p>}
                  </div>
                ))
              ) : (
                <p className="cs__log-empty">
                  {sentenceExamples && sentenceExamples.query && sentenceExamples.query === sentenceText && sentenceText.trim()
                    ? "Examples unavailable"
                    : sentenceText.trim()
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
