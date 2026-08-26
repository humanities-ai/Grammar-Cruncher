# Grammar Cruncher — The Student App, Explained

*A plain-language guide for everyone on the project. No technical background needed.*

---

## What it is

Grammar Cruncher is a web tool that helps university students learn German sentence
structure. Instead of typing a sentence into a blank box and hoping for the best, students
are given a set of vocabulary words and a set of labeled slots, and they build the sentence
piece by piece — dragging words into place and correcting the grammar as they go.

The project has two websites and one behind-the-scenes helper:

| Piece | Who uses it | What it does |
|---|---|---|
| **Instructor site** (`gc-admin`) | Instructors and staff | Build the word dictionary, group words into vocabulary lists, and create assignments |
| **Student site** (`gc-student`) | Students | Do the assignments — *this document is about this one* |
| **Rule Engine** | Nobody directly | A German-language "expert" the student site asks questions of |

### The bigger picture: TDP

Grammar Cruncher is one half of **TDP — True Digital Poesis**, a pairing meant to become a
complete language-learning environment. The other half is the **Event Cruncher Stylus
(ECS)**, a separate application. The two are designed to be used in tandem eventually; for
now they run independently. The only connection between them today is the file Grammar
Cruncher exports, which is organized as an "ECS entry" — laid out by what each part of a
sentence answers, in the form ECS will eventually read.

---

## What a student actually does

**1. Pick a course and section.**
Two dropdowns — for example course *GER5006*, section *T700*. Picking a course narrows the
section list to that course's sections.

**2. Choose an assignment.**
The student sees cards for the assignments their instructor published to their section, each
showing the type, whether it's practice or graded, and the start and due dates. The cards can
be sorted three ways: by course module, by due date, or by start date.

**3. Read the directions.**
The instructor's own instructions, the list of sentence positions they'll be filling in, and
a short "how to use" walkthrough.

**4. Build the sentence.**
This is the main screen, and the rest of this document is about it.

---

## The sentence-building screen

The screen has three columns.

```
┌────────────────┬─────────────────────────────────────┬────────────────┐
│                │   TRANSLATION of what you built     │  SENTENCE LOG  │
│   WORD INFO    ├─────────────────────────────────────┤  Current:      │
│                │   SENTENCE          [+ Clause]      │  die Profess…  │
│  Professorin   │   ⟦die Professorin⟧ ⟦erklärt⟧ …     │  Copied:       │
│  Noun          ├─────────────────────────────────────┤  10:42  …      │
│  Feminine      │   POSITIONS                         ├────────────────┤
│  Nominative    │   ① Subject ② Verb ③ Object ④…      │  EXAMPLES      │
│                ├─────────────────────────────────────┤  Die Prof…     │
│  [full table]  │   WORD BASKETS                      │  Die Prof…     │
│                │   Wer? │ Was? │ Modifiers           │  Die Prof…     │
└────────────────┴─────────────────────────────────────┴────────────────┘
```

Reading down the middle: what the sentence *means*, the sentence *itself*, the slots that
build it, and the words to build it from.

### The word baskets (bottom middle)

The vocabulary the instructor chose, sorted into three baskets that mirror the questions a
German sentence answers:

- **Wer?** (Who?) — the nouns
- **Was?** (What?) — the verbs
- **Modifiers** — everything else: *when*, *where*, *why* and *how* words and phrases
  (*jeden Tag*, *in der Bibliothek*, *sehr gern*)

Words appear in their **dictionary form** — nouns with no article, verbs unconjugated. Making
them fit the sentence is the exercise.

### The positions (middle)

Numbered slots drawn as cubes, each labeled by the instructor: *Subjekt (Wer?)*, *Verb
(Was?)*, *Objekt*, and so on. The student drags a word from a basket into a slot. More than
one word can go in the same slot.

Once a word is in a slot, **clicking it lets the student type over it**. This is the heart of
the exercise: drag *Professorin*, then edit it to *die Professorin*; drag *erklären*, then
edit it to *erklärt*. The app never does the grammar for the student — it gives them the
information to do it themselves.

### The sentence field and clauses (middle)

Above the positions, the sentence reads back as a row of tiles — one per filled slot. This is
also where a student adds a **clause**: a phrase that isn't one of the instructor's numbered
slots, like *weil sie müde ist* or *obwohl es regnet*.

It works in two steps, on purpose:

1. **Build it.** Clicking **+ Clause** turns the button itself into a small workspace. The
   student types into it and drags words in from the baskets, at any point in the phrase —
   and just like in a slot, a dragged word can be clicked and edited, so *lesen* becomes
   *liest*.
2. **Lock it, then place it.** A green checkmark locks the clause into a single tile. Now it
   can be dragged into the sentence and dropped wherever it belongs — between any two parts.

Locking before placing is what keeps this simple: a clause under construction can't be
half-dropped into a sentence, and a finished clause moves as one piece rather than as a
handful of loose words. To change a locked clause, the student drags it back onto the button —
which reads **Edit Clause** while a clause is in hand — and it reopens for editing. The ✕
deletes it outright.

### The Word Info panel (left)

Click any word — in a basket or in a slot — and the left panel fills in with everything
known about it:

- Its English translation
- What kind of word it is (noun, verb, preposition…)
- Its grammatical details (gender, case, number, tense…)
- A **full reference table**: for nouns, all four German cases in singular and plural with
  the right article; for verbs, the complete present and simple-past conjugation plus the
  perfect form

This is a built-in reference book that removes the need to leave the app to look something up.

### Translation (top middle) and examples (right)

Both update as the student works:

- **A live English translation** sits at the top of the column, so a student can immediately
  see whether they've built what they meant to build.
- **Three example sentences** that start with the same words the student has built, written
  at a beginner-to-intermediate level, each with its English translation. These come from an
  AI language model and are there to show what a natural continuation looks like. They live
  in the right column, under the Sentence Log, to leave the middle free for building.

### The Sentence Log (right)

Shows the sentence as it currently reads, plus a timestamped history of every sentence the
student has saved with the copy button — so they can build several versions of a sentence
and compare them side by side.

---

## Finishing an assignment

What the student does at the end depends on how the instructor labeled the assignment:

- **Practice work** — a copy button puts the sentence on the clipboard, to be pasted
  wherever it's wanted, and adds it to the Sentence Log.
- **Graded work** — an **Export** button downloads the student's work as a data file,
  organized by what each part of the sentence answers (Who / What / Where / When / How /
  Why). Any clauses the student added travel alongside that, recorded separately with the
  point in the sentence they sit at — a clause isn't one of the six questions, so it isn't
  filed under one. That file is what gets handed in.

---

## Where the language knowledge comes from

The student site itself knows no German. Every grammatical fact on the screen is fetched
live from the **Rule Engine**, a small service that runs alongside the app and combines four
sources:

| Question | Answered by |
|---|---|
| What kind of word is this, and what form is it in? | **spaCy**, an open-source German language-analysis library |
| What are all the forms of this noun? | **german-nouns**, an open German noun dictionary |
| What are all the forms of this verb? | **German Wiktionary**, read live |
| What does this mean in English? | **DeepL**, a commercial translation service |
| Show me example sentences | **Claude Haiku**, an AI language model from Anthropic |

Two practical consequences worth knowing:

1. **If the Rule Engine isn't running, the app still works** — students can still drag,
   edit, and build. They just lose the word tables, translations, and examples, and see a
   short "unavailable" note instead.
2. **The last two services cost money per use.** Every translation and every set of examples
   is a paid API call. Usage scales with how much students type, not with how many students
   there are.

---

## Honest limits of the current version

These are known, deliberate characteristics of where the app stands today — useful context
when planning next steps or setting expectations with instructors.

**Work is not saved.** Everything lives in the browser tab. If a student refreshes the page
or navigates away, the sentence they were building is gone. The copy button and the export
file are the only ways to keep work.

**Nothing is submitted through the app.** There is no grade book and no submission inbox. A
graded assignment produces a downloaded file that the student must hand in some other way.

**There is no login.** A student reaches an assignment through a web address containing the
course, section, and assignment identifiers. The app checks that those three agree with each
other, but anyone holding a valid address can open the assignment.

**Building requires a mouse.** Words are moved by dragging, and a finished clause is placed
by dragging. A student who navigates by keyboard — including students using assistive
technology — cannot currently place a word in a slot or a clause in a sentence. An earlier
version of the app had keyboard dragging; the rebuilt screen has not restored it yet. This is
the most significant accessibility gap. (Composing a clause *is* fully typeable once it is
open — it is only the placing that needs a mouse.)

**The live link to ECS is not built yet.** The greyed-out "ECS Switch" button on the main
screen is a placeholder for handing a sentence straight to the Event Cruncher Stylus. Until
that Phase 2.1 work happens, the exported file is the only bridge between the two halves of
TDP.

**Feedback is descriptive, not corrective.** The app tells the student what a word *is* and
what the sentence *currently means*. It does not mark answers right or wrong. Assessment
still depends on the instructor reading the exported work.

---

## The short version

Grammar Cruncher's student app turns sentence construction into something physical:
words you can pick up, slots you can drop them into, and a reference book that opens itself
to the right page as you go. It hands students the raw materials and the grammar tables, and
leaves the thinking — which case, which conjugation, which word order — to them, which is
precisely the thinking the course is trying to teach.
