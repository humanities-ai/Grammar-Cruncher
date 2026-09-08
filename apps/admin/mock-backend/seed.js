// Seed dataset for the GC mock backend.
//
// IDs are deliberately identical to the fixtures in gc-admin/src/mockData.js and
// gc-student/src/mockData.js, so gc-admin's assignment "Preview" link opens the
// matching assignment in gc-student.
//
//   Courses     "1" = GER2340, "2" = GER5006
//   Sections    "1" = T600, "2" = T601, "3" = T700
//   Assignments "101"-"103" -> GER2340/T600, "201" -> GER5006/T700
//
// On word ids: a vocab-list entry's `posid` IS the dictionary entry's `id`.
// gc-admin proves this both ways -- WordView.jsx compares `item.posid !== word.id`
// when deciding whether a word is already in the list, and VocabList.jsx's bulk
// add stores `{ posid: entry.id }`. Nothing in either app ever reads a *word's*
// own `posid`, so words carry `posid === id` and vocab lists reference that.
//
// Giving words a separate posid namespace ("n1" alongside id "1") looks tidier
// and silently breaks everything: saves drop every word, and duplicate detection
// never matches. The short keys below are seed-authoring conveniences only --
// ref() resolves them to real ids before anything is emitted.

const NOW = Date.now();
const DAY = 24 * 60 * 60 * 1000;

// The second argument is a seed-local lookup key, not a field. It never reaches
// the API: every emitted word gets posid === id (see the note above).
const noun = (id, key, spelling, definition, gender, weak = 0) => ({
  id, key, spelling, pos: "noun", definition, gender, weak, form: [], link: [],
});
const verb = (id, key, spelling, definition, auxiliary = 0) => ({
  id, key, spelling, pos: "verb", definition, auxiliary, form: [], link: [],
});
const modifier = (id, key, spelling, definition, tmp = "Manner") => ({
  id, key, spelling, pos: "modifier", definition, tmp, link: [],
});
const article = (id, key, spelling, definition) => ({
  id, key, spelling, pos: "article", definition, link: [],
});

const authored = [
  noun("1",  "n1",  "Professorin", "professor (female)", "feminine"),
  noun("2",  "n2",  "Student",     "student (male)",     "masculine", 1),
  noun("3",  "n3",  "Kind",        "child",              "neuter"),
  noun("4",  "n4",  "Lehrer",      "teacher (male)",     "masculine"),
  noun("5",  "n5",  "Schülerin",   "pupil (female)",     "feminine"),
  noun("6",  "n6",  "Grammatik",   "grammar",            "feminine"),
  noun("7",  "n7",  "Buch",        "book",               "neuter"),
  noun("8",  "n8",  "Brief",       "letter",             "masculine"),
  noun("9",  "n9",  "Kurs",        "course / class",     "masculine"),
  noun("10", "n10", "Mann",        "man",                "masculine"),
  noun("11", "n11", "Frau",        "woman / Mrs.",       "feminine"),
  noun("12", "n12", "Hund",        "dog",                "masculine"),
  noun("13", "n13", "Tisch",       "table / desk",       "masculine"),

  verb("14", "v1",  "erklären",     "to explain"),
  verb("15", "v2",  "lesen",        "to read"),
  verb("16", "v3",  "schreiben",    "to write"),
  verb("17", "v4",  "verstehen",    "to understand"),
  verb("18", "v5",  "lernen",       "to learn"),
  verb("19", "v6",  "unterrichten", "to teach"),
  verb("20", "v7",  "besuchen",     "to visit / attend"),
  verb("21", "v8",  "fragen",       "to ask"),
  verb("22", "v9",  "sein",         "to be",   1),
  verb("23", "v10", "haben",        "to have", 1),
  verb("24", "v11", "gehen",        "to go"),
  verb("25", "v12", "kommen",       "to come"),

  modifier("26", "mod1",  "jeden Tag",              "every day",               "Time"),
  modifier("27", "mod2",  "heute",                  "today",                   "Time"),
  modifier("28", "mod3",  "oft",                    "often"),
  modifier("29", "mod4",  "manchmal",               "sometimes"),
  modifier("30", "mod5",  "immer",                  "always"),
  modifier("31", "mod6",  "in der Bibliothek",      "in the library",          "Space"),
  modifier("32", "mod7",  "im Kursraum",            "in the classroom",        "Space"),
  modifier("33", "mod8",  "zu Hause",               "at home",                 "Space"),
  modifier("34", "mod9",  "für die Prüfung",        "for the exam",            "Reason"),
  modifier("35", "mod10", "wegen der Hausaufgaben", "because of the homework", "Reason"),
  modifier("36", "mod11", "sehr gern",              "very gladly",             "Manner"),
  modifier("37", "mod12", "schnell",                "quickly / fast"),

  article("38", "art1", "der",  "the (masculine nominative)"),
  article("39", "art2", "die",  "the (feminine / plural nominative)"),
  article("40", "art3", "das",  "the (neuter nominative)"),
  article("41", "art4", "ein",  "a / an (masculine / neuter)"),
  article("42", "art5", "eine", "a / an (feminine)"),
];

// Drop the authoring key; the wire shape carries posid === id.
const words = authored.map(({ key, ...w }) => ({ ...w, posid: w.id }));

// Resolve a seed-authoring key to the id a vocab list actually stores.
const ref = (key, pos) => {
  const w = authored.find((x) => x.key === key);
  if (!w) throw new Error(`seed: no word with key "${key}"`);
  return { posid: w.id, spelling: w.spelling, pos: pos || w.pos };
};

module.exports = () => ({
  courses: [
    { id: "1", name: "GER2340" },
    { id: "2", name: "GER5006" },
  ],

  modules: [
    { id: "m1", name: "Module 1: Nouns", courseid: "1" },
    { id: "m2", name: "Module 2: Verbs", courseid: "1" },
    { id: "m3", name: "Module 3: Complex Sentence Structure", courseid: "2" },
  ],

  sections: [
    { id: "1", name: "T600", courseid: "1" },
    { id: "2", name: "T601", courseid: "1" },
    { id: "3", name: "T700", courseid: "2" },
  ],

  words,

  vocab: [
    {
      id: "vl1",
      name: "Komplexe Sätze Vocab",
      moduleids: ["m3"],
      nounlist: ["n1", "n2", "n3", "n4", "n5", "n6", "n7", "n8", "n9"].map((p) => ref(p)),
      verblist: ["v1", "v2", "v3", "v4", "v5", "v6", "v7", "v8"].map((p) => ref(p)),
      modifierlist: [
        ref("mod1", "Time"), ref("mod2", "Time"), ref("mod3"), ref("mod4"),
        ref("mod5"), ref("mod6", "Space"), ref("mod7", "Space"), ref("mod8", "Space"),
        ref("mod9", "Reason"), ref("mod10", "Reason"), ref("mod11"), ref("mod12"),
      ],
    },
    {
      id: "vl2",
      name: "Nominative Case Vocab",
      moduleids: ["m1"],
      nounlist: ["n10", "n11", "n3", "n12", "n7", "n13"].map((p) => ref(p)),
      verblist: ["v9", "v10", "v11", "v12"].map((p) => ref(p)),
      // Articles route into modifierlist -- the student app has only three baskets.
      modifierlist: ["art1", "art2", "art3", "art4", "art5"].map((p) => ref(p, "article")),
    },
  ],

  assignments: [
    {
      id: "201",
      name: "Komplexe Sätze: Subjekt, Verb, Objekt & Adverbiale",
      type: "vocab list",
      grade: "assessment",
      published: 1,
      start: NOW - 2 * DAY,
      due: NOW + 10 * DAY,
      moduleid: "m3",
      sectionid: "3",
      vocabid: "vl1",
      passage: null,
      directions:
        "Build a grammatically correct German sentence by dragging words into each position slot. Words appear in their base form — nouns have no article and verbs are in the infinitive. You will need to inflect them correctly. Use the Word Info panel to look up conjugations and declensions. Example: drag 'Professorin' → 'die Professorin'; drag 'erklären' → 'erklärt'.",
      position: [
        { description: "Subjekt (Wer?)",       punctuation: "none",   mapping: "WHO" },
        { description: "Verb (Was?)",          punctuation: "none",   mapping: "WHAT" },
        { description: "Objekt (Wen/Was?)",    punctuation: "none",   mapping: "WHO" },
        { description: "Adverbiale Bestimmung", punctuation: "period", mapping: "WHEN" },
      ],
    },
    {
      id: "101",
      name: "Nominative Case: der/die/das",
      type: "vocab list",
      grade: "practice",
      published: 1,
      start: NOW - 7 * DAY,
      due: NOW + 7 * DAY,
      moduleid: "m1",
      sectionid: "1",
      vocabid: "vl2",
      passage: null,
      directions:
        "Match each German noun with its correct nominative article (der, die, or das).",
      position: [
        { description: "Article", punctuation: "none",   mapping: "WHO" },
        { description: "Noun",    punctuation: "period", mapping: "WHO" },
      ],
    },
    {
      id: "102",
      name: "Accusative Case Practice",
      type: "passage",
      grade: "assessment",
      published: 1,
      start: NOW - 3 * DAY,
      due: NOW + 14 * DAY,
      moduleid: "m1",
      sectionid: "1",
      vocabid: null,
      passage:
        "{Sentence 1} Der Mann kauft einen Hund . {Sentence 2} Das Kind liest ein Buch . {Sentence 3} Die Frau findet einen Tisch .",
      directions: "Drag each word into the correct accusative case position.",
      position: [
        { description: "Subject",       punctuation: "none",   mapping: "WHO" },
        { description: "Verb",          punctuation: "none",   mapping: "WHAT" },
        { description: "Direct Object", punctuation: "period", mapping: "WHO" },
      ],
    },
    {
      // Deliberately unpublished: it appears in gc-admin but NOT in gc-student,
      // which is how you exercise the publish toggle end to end.
      id: "103",
      name: "Verb Conjugation: sein & haben",
      type: "free form",
      grade: "practice",
      published: 0,
      start: null,
      due: null,
      moduleid: "m2",
      sectionid: "1",
      vocabid: null,
      passage:
        "ich bin du bist er ist sie ist es ist wir sind ihr seid sie sind ich habe du hast er hat sie hat es hat wir haben ihr habt sie haben",
      directions:
        "Conjugate sein and haben for each pronoun and drag them into the correct position.",
      position: [
        { description: "Pronoun",           punctuation: "none",   mapping: "WHO" },
        { description: "Verb (conjugated)", punctuation: "period", mapping: "WHAT" },
      ],
    },
  ],

  counters: { word: 43, posid: 100, course: 3, module: 4, section: 4, vocab: 3, assignment: 300 },
});
