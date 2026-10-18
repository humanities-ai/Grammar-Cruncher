// Mock data for local development. Injected by getActions.js when NODE_ENV=development.
//
// IDs match the student app mockData.js so the Preview link opens the correct assignment.
// Course "1" = GER2340, "2" = GER5006.
// Sections "1" = T600, "2" = T601, "3" = T700.
// Assignments "101"–"103" belong to GER2340/T600; "201" belongs to GER5006/T700.

const NOW = Date.now();
const DAY = 24 * 60 * 60 * 1000;

// ─── Stats ───────────────────────────────────────────────────────────────────

export const mockStats = {
  words: 38,
  drafts: 1,
  delayedPublishes: 0,
};

// ─── Courses (with nested modules and sections) ───────────────────────────────

export const mockCourses = [
  {
    id: "1",
    name: "GER2340",
    module: [
      { id: "m1", name: "Module 1: Nouns",  courseid: "1" },
      { id: "m2", name: "Module 2: Verbs",  courseid: "1" },
    ],
    section: [
      { id: "1", name: "T600" },
      { id: "2", name: "T601" },
    ],
  },
  {
    id: "2",
    name: "GER5006",
    module: [
      { id: "m3", name: "Module 3: Complex Sentence Structure", courseid: "2" },
    ],
    section: [
      { id: "3", name: "T700" },
    ],
  },
];

// ─── Dictionary words ─────────────────────────────────────────────────────────
// Shape: { id, posid, spelling, pos, definition, link, ...pos-specific fields }

const noun = (id, posid, spelling, definition, gender, weak = 0) => ({
  id, posid, spelling, pos: "noun", definition, gender, weak, form: [], link: [],
});
const verb = (id, posid, spelling, definition, auxiliary = 0) => ({
  id, posid, spelling, pos: "verb", definition, auxiliary, form: [], link: [],
});
const modifier = (id, posid, spelling, definition, tmp = "Manner") => ({
  id, posid, spelling, pos: "modifier", definition, tmp, link: [],
});
const article = (id, posid, spelling, definition) => ({
  id, posid, spelling, pos: "article", definition, link: [],
});

export const mockWords = [
  // Nouns — GER5006 vocab
  noun("1",  "n1",  "Professorin",  "professor (female)",         "feminine"),
  noun("2",  "n2",  "Student",      "student (male)",             "masculine", 1),
  noun("3",  "n3",  "Kind",         "child",                      "neuter"),
  noun("4",  "n4",  "Lehrer",       "teacher (male)",             "masculine"),
  noun("5",  "n5",  "Schülerin",    "pupil (female)",             "feminine"),
  noun("6",  "n6",  "Grammatik",    "grammar",                    "feminine"),
  noun("7",  "n7",  "Buch",         "book",                       "neuter"),
  noun("8",  "n8",  "Brief",        "letter",                     "masculine"),
  noun("9",  "n9",  "Kurs",         "course / class",             "masculine"),
  // Nouns — GER2340 vocab (Kind already above)
  noun("10", "n10", "Mann",         "man",                        "masculine"),
  noun("11", "n11", "Frau",         "woman / Mrs.",               "feminine"),
  noun("12", "n12", "Hund",         "dog",                        "masculine"),
  noun("13", "n13", "Tisch",        "table / desk",               "masculine"),

  // Verbs — GER5006
  verb("14", "v1",  "erklären",     "to explain"),
  verb("15", "v2",  "lesen",        "to read"),
  verb("16", "v3",  "schreiben",    "to write"),
  verb("17", "v4",  "verstehen",    "to understand"),
  verb("18", "v5",  "lernen",       "to learn"),
  verb("19", "v6",  "unterrichten", "to teach"),
  verb("20", "v7",  "besuchen",     "to visit / attend"),
  verb("21", "v8",  "fragen",       "to ask"),
  // Verbs — GER2340
  verb("22", "v9",  "sein",         "to be",  1),
  verb("23", "v10", "haben",        "to have", 1),
  verb("24", "v11", "gehen",        "to go"),
  verb("25", "v12", "kommen",       "to come"),

  // Modifiers — GER5006 grab bag
  modifier("26", "mod1",  "jeden Tag",              "every day",                  "Time"),
  modifier("27", "mod2",  "heute",                  "today",                      "Time"),
  modifier("28", "mod3",  "oft",                    "often"),
  modifier("29", "mod4",  "manchmal",               "sometimes"),
  modifier("30", "mod5",  "immer",                  "always"),
  modifier("31", "mod6",  "in der Bibliothek",      "in the library",             "Space"),
  modifier("32", "mod7",  "im Kursraum",            "in the classroom",           "Space"),
  modifier("33", "mod8",  "zu Hause",               "at home",                    "Space"),
  modifier("34", "mod9",  "für die Prüfung",        "for the exam",               "Reason"),
  modifier("35", "mod10", "wegen der Hausaufgaben", "because of the homework",    "Reason"),
  modifier("36", "mod11", "sehr gern",              "very gladly",                "Manner"),
  modifier("37", "mod12", "schnell",                "quickly / fast"),

  // Articles — GER2340 nominative case
  article("38", "art1", "der",  "the (masculine nominative)"),
  article("39", "art2", "die",  "the (feminine / plural nominative)"),
  article("40", "art3", "das",  "the (neuter nominative)"),
  article("41", "art4", "ein",  "a / an (masculine / neuter)"),
  article("42", "art5", "eine", "a / an (feminine)"),
];

// ─── Vocab lists ──────────────────────────────────────────────────────────────
// module[] uses the same shape classFilter expects: { id, name, courseid }
// List items need at minimum: { posid, spelling } (modifiers also need pos)

const wrapNoun     = (posid, spelling) => ({ posid, spelling, pos: "noun" });
const wrapVerb     = (posid, spelling) => ({ posid, spelling, pos: "verb" });
const wrapModifier = (posid, spelling, pos = "Manner") => ({ posid, spelling, pos });

export const mockVocabLists = [
  {
    id: "vl1",
    name: "Komplexe Sätze Vocab",
    module: [{ id: "m3", name: "Module 3: Complex Sentence Structure", courseid: "2" }],
    nounlist: [
      wrapNoun("n1",  "Professorin"),
      wrapNoun("n2",  "Student"),
      wrapNoun("n3",  "Kind"),
      wrapNoun("n4",  "Lehrer"),
      wrapNoun("n5",  "Schülerin"),
      wrapNoun("n6",  "Grammatik"),
      wrapNoun("n7",  "Buch"),
      wrapNoun("n8",  "Brief"),
      wrapNoun("n9",  "Kurs"),
    ],
    verblist: [
      wrapVerb("v1", "erklären"),
      wrapVerb("v2", "lesen"),
      wrapVerb("v3", "schreiben"),
      wrapVerb("v4", "verstehen"),
      wrapVerb("v5", "lernen"),
      wrapVerb("v6", "unterrichten"),
      wrapVerb("v7", "besuchen"),
      wrapVerb("v8", "fragen"),
    ],
    modifierlist: [
      wrapModifier("mod1",  "jeden Tag",              "Time"),
      wrapModifier("mod2",  "heute",                  "Time"),
      wrapModifier("mod3",  "oft"),
      wrapModifier("mod4",  "manchmal"),
      wrapModifier("mod5",  "immer"),
      wrapModifier("mod6",  "in der Bibliothek",      "Space"),
      wrapModifier("mod7",  "im Kursraum",            "Space"),
      wrapModifier("mod8",  "zu Hause",               "Space"),
      wrapModifier("mod9",  "für die Prüfung",        "Reason"),
      wrapModifier("mod10", "wegen der Hausaufgaben", "Reason"),
      wrapModifier("mod11", "sehr gern"),
      wrapModifier("mod12", "schnell"),
    ],
  },
  {
    id: "vl2",
    name: "Nominative Case Vocab",
    module: [{ id: "m1", name: "Module 1: Nouns", courseid: "1" }],
    nounlist: [
      wrapNoun("n10", "Mann"),
      wrapNoun("n11", "Frau"),
      wrapNoun("n3",  "Kind"),
      wrapNoun("n12", "Hund"),
      wrapNoun("n7",  "Buch"),
      wrapNoun("n13", "Tisch"),
    ],
    verblist: [
      wrapVerb("v9",  "sein"),
      wrapVerb("v10", "haben"),
      wrapVerb("v11", "gehen"),
      wrapVerb("v12", "kommen"),
    ],
    modifierlist: [
      wrapModifier("art1", "der",  "article"),
      wrapModifier("art2", "die",  "article"),
      wrapModifier("art3", "das",  "article"),
      wrapModifier("art4", "ein",  "article"),
      wrapModifier("art5", "eine", "article"),
    ],
  },
];

// ─── Assignments (list view) ──────────────────────────────────────────────────

export const mockAssignments = [
  {
    id: "201",
    name: "Komplexe Sätze: Subjekt, Verb, Objekt & Adverbiale",
    type: "vocab list",
    grade: "assessment",
    published: 1,
    start: NOW - 2 * DAY,
    due:   NOW + 10 * DAY,
    course:  { id: "2", name: "GER5006" },
    module:  { id: "m3", name: "Module 3: Complex Sentence Structure" },
    section: { id: "3", name: "T700" },
    vocabid: "vl1",
  },
  {
    id: "101",
    name: "Nominative Case: der/die/das",
    type: "vocab list",
    grade: "practice",
    published: 1,
    start: NOW - 7 * DAY,
    due:   NOW + 7 * DAY,
    course:  { id: "1", name: "GER2340" },
    module:  { id: "m1", name: "Module 1: Nouns" },
    section: { id: "1", name: "T600" },
    vocabid: "vl2",
  },
  {
    id: "102",
    name: "Accusative Case Practice",
    type: "passage",
    grade: "assessment",
    published: 1,
    start: NOW - 3 * DAY,
    due:   NOW + 14 * DAY,
    course:  { id: "1", name: "GER2340" },
    module:  { id: "m1", name: "Module 1: Nouns" },
    section: { id: "1", name: "T600" },
    vocabid: null,
  },
  {
    id: "103",
    name: "Verb Conjugation: sein & haben",
    type: "free form",
    grade: "practice",
    published: 0,
    start: null,
    due:   null,
    course:  { id: "1", name: "GER2340" },
    module:  { id: "m2", name: "Module 2: Verbs" },
    section: { id: "1", name: "T600" },
    vocabid: null,
  },
];

// ─── Specific assignments (full detail, keyed by id) ──────────────────────────
// Used by getAssignment(id) → EditAssignment form.

export const mockAssignmentDetails = {
  "201": {
    ...mockAssignments[0],
    directions: "Build a grammatically correct German sentence by dragging words into each position slot. Words appear in their base form — nouns have no article and verbs are in the infinitive. Use the Word Info panel to look up conjugations and declensions.",
    passage: null,
    position: [
      { description: "Subjekt (Wer?)",        punctuation: "none",   mapping: "WHO"  },
      { description: "Verb (Was?)",            punctuation: "none",   mapping: "WHAT" },
      { description: "Objekt (Wen/Was?)",      punctuation: "none",   mapping: "WHO"  },
      { description: "Adverbiale Bestimmung",  punctuation: "period", mapping: "WHEN" },
    ],
  },
  "101": {
    ...mockAssignments[1],
    directions: "Match each German noun with its correct nominative article (der, die, or das).",
    passage: null,
    position: [
      { description: "Article", punctuation: "none",   mapping: "WHO" },
      { description: "Noun",    punctuation: "period", mapping: "WHO" },
    ],
  },
  "102": {
    ...mockAssignments[2],
    directions: "Drag each word into the correct accusative case position.",
    passage: "{Sentence 1} Der Mann kauft einen Hund . {Sentence 2} Das Kind liest ein Buch . {Sentence 3} Die Frau findet einen Tisch .",
    position: [
      { description: "Subject",       punctuation: "none",   mapping: "WHO"  },
      { description: "Verb",          punctuation: "none",   mapping: "WHAT" },
      { description: "Direct Object", punctuation: "period", mapping: "WHO"  },
    ],
  },
  "103": {
    ...mockAssignments[3],
    directions: "Conjugate sein and haben for each pronoun and drag them into the correct position.",
    passage: "ich bin du bist er ist sie ist es ist wir sind ihr seid sie sind ich habe du hast er hat sie hat es hat wir haben ihr habt sie haben",
    position: [
      { description: "Pronoun",            punctuation: "none",   mapping: "WHO"  },
      { description: "Verb (conjugated)",  punctuation: "period", mapping: "WHAT" },
    ],
  },
};
