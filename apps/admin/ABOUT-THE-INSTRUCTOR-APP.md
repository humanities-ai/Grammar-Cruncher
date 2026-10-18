# Grammar Cruncher — The Instructor App, Explained

*A plain-language guide for everyone on the project. No technical background needed.*

---

## What it is

Grammar Cruncher is a web tool that helps university students learn German sentence
structure. This document is about the half instructors use: the place where all the course
content is made.

Nothing a student sees is automatic. Every word, every vocabulary list, and every assignment
in the student app was created by a person in this tool. It is the only part of the system
that can add or change anything — the student app can only read.

| Piece | Who uses it | What it does |
|---|---|---|
| **Instructor site** (`gc-admin`) | Instructors and staff | *This document* — build words, lists, and assignments |
| **Student site** (`gc-student`) | Students | Do the assignments |
| **Rule Engine** | Nobody directly | A German-language "expert" both sites can ask questions of |

### The bigger picture: TDP

Grammar Cruncher is one half of **TDP — True Digital Poesis**, a pairing meant to become a
complete language-learning environment. The other half is the **Event Cruncher Stylus
(ECS)**, a separate application. The two are designed to work in tandem eventually; for now
they run independently.

---

## The four things you build

Content is built in layers, and each layer depends on the one before it.

**1. Courses, modules and sections** — the skeleton. A course (*GER2340*) contains modules
(*Module 1: Nouns*) and sections (*T600*). Everything else attaches to these.

**2. Words** — the dictionary. Each German word is recorded along with its full grammar.

**3. Vocabulary lists** — named collections of words, assigned to one or more course modules.

**4. Assignments** — what a student actually opens: a vocabulary list plus the sentence slots
to fill, directions to read, and dates.

---

## The dictionary

This is the heart of the tool and where most of the work goes.

A word is not just a spelling. Each entry records what kind of word it is and every
grammatical detail that goes with that kind:

| Kind of word | What gets recorded |
|---|---|
| **Noun** | Gender, whether it's a weak noun, and all eight forms — four cases in singular and plural |
| **Verb** | Present and past tense for all six persons, the perfect form, and which helper verb it takes |
| **Article** | Case, number, gender, person, and whether it's definite, negative, or a question word |
| **Pronoun** | Gender, number, case, person, and whether it's reflexive |
| **Preposition** | Which case it governs |
| **Modifier** | Whether it describes time, manner, or space |

One spelling can have several entries — a word that works as both a noun and a verb gets one
entry for each, and they can be edited or deleted independently.

### The app fills in the grammar for you

Typing all of that by hand for every word would be punishing, so the tool can look a word up.
Type a spelling, click look up, and the **Rule Engine** analyzes it and fills in the
grammatical fields — gender, all four cases, the whole conjugation. You review and correct
what it proposes rather than starting from an empty form.

### Bulk import

For getting a lot of words in at once, paste a list of spellings — one per line — and the app
analyzes them all, shows what kind of word it thinks each one is, and lets you correct any it
got wrong before importing.

Two things to know about bulk import:

- **It only handles nouns, verbs, and modifiers.** Articles, pronouns and prepositions have
  to be entered by hand.
- **It creates rough entries, not finished ones.** Definitions come in empty, and where the
  lookup found no gender it guesses. Bulk import is for getting words *into* the system
  quickly; someone still needs to go back and correct them.

Words already in the dictionary are skipped rather than duplicated.

---

## Vocabulary lists

A vocabulary list is a named set of words attached to one or more course modules — the pool a
student draws from in an assignment.

Words go into **three buckets**, matching the three baskets the student sees: nouns go to
*Wer? (Who)*, verbs go to *Was? (What)*, and **everything else** — modifiers, articles,
prepositions, pronouns — goes to the *Modifiers* bucket. That is deliberate: the student
screen has three baskets, so the six kinds of word collapse into three.

You can add words one at a time by searching the dictionary, or paste a batch and let the app
sort them into the right buckets automatically.

**One thing to watch:** the list is created as soon as you name it, before you add any words.
If you start a list and then navigate away, an empty list is left behind and has to be deleted
manually.

---

## Assignments

Building an assignment is a five-step form.

| Step | What you choose |
|---|---|
| **1 · General info** | Name, course, module, section, the type of assignment, and whether it's practice or graded |
| **2 · Directions** | The instructions the student reads before starting |
| **3 · Content** | The vocabulary list to use, or the passage of text, depending on type |
| **4 · Positions** | The sentence slots the student fills in |
| **5 · Publish** | Whether it's live, and its start and due dates |

### Positions are the real design work

Positions are the numbered slots on the student's screen — the shape of the sentence you want
them to build. Each position gets a label the student sees (*Subjekt (Wer?)*), any punctuation
that follows it, and a **tag** saying which question it answers: Who, What, When, Where, How,
or Why.

New assignments start with all six of those tags pre-filled, in that order. You reorder,
rename, remove, or add slots to shape the exercise — a two-slot assignment for article
practice, a four-slot one for full sentences.

Those tags are how a student's finished work gets organized when they export it. **A slot
left without a tag disappears from the export** — the student's work in that slot is not
included in the file they hand in. Worth checking before publishing a graded assignment.

Positions are not the only thing a student can put in a sentence: they can also add their own
**clauses** — phrases like *weil sie müde ist* that sit between your slots. Those are the
student's own construction, not something you author, and they are recorded separately in the
export rather than under one of the six tags. Designing positions is still what shapes the
exercise; clauses are the room the student has to go beyond it.

### Preview

The assignment list has a preview action that opens the assignment in the student site
exactly as a student would see it. It is the only way to check your work — there is no preview
inside the instructor tool itself.

---

## What the tool doesn't do

Useful context when planning work or setting expectations.

**There is no login.** The instructor site has no sign-in screen at all. Anyone who can reach
its web address can create, edit and delete every word, list and assignment. Whatever
protection exists comes from how the site is hosted, not from the app. This is worth raising
before the tool goes anywhere more public.

**Nothing is versioned or recoverable.** Deleting a word or a list is immediate and permanent.
There is no undo, no trash, and no history of who changed what.

**There is no submissions view.** Instructors cannot see student work in this tool. Students
download a file and hand it in some other way; grading happens entirely outside Grammar
Cruncher.

**Content quality depends on the person.** The app checks that fields are filled in, but it
cannot tell a correct declension from a plausible-looking wrong one. The Rule Engine's
suggestions are good, not authoritative — they still need a knowledgeable reviewer.

**There are no automated tests.** Nothing checks the app for regressions before changes ship,
in the one piece of the system that can alter live course content. This is the most
significant structural risk in the project.

---

## The short version

The instructor tool is where Grammar Cruncher's intelligence actually comes from. The student
app looks smart because someone recorded the grammar of every word, sorted them into
meaningful baskets, and designed sentence slots that teach a specific point. The Rule Engine
makes that work faster; it doesn't replace the person doing it.
