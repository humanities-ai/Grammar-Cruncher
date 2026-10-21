// Seed dataset for the GC mock backend.
//
// IDs are deliberately identical to the fixtures in gc-admin/src/mockData.js and
// gc-student/src/mockData.js, so gc-admin's assignment "Preview" link opens the
// matching assignment in gc-student.
//
//   Courses     "1" = GER2340, "2" = GER5006
//   Sections    "1" = T600, "2" = T601, "3" = T700
//   Assignments "101"-"104" -> GER2340/T600, "201" -> GER5006/T700
//
// "104" is the demo assignment: a TeKaMoLo word-order exercise whose six
// positions cover all six 5W1H faces, so its Export shows the whole ECS mapping.
// Words "43"+ exist to serve it.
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

  // ── Demo assignment 104 (TeKaMoLo) ──
  noun("43", "n14", "Studentin",     "student (female)",  "feminine"),
  noun("44", "n15", "Professor",     "professor (male)",  "masculine"),
  noun("45", "n16", "Mitbewohnerin", "roommate (female)", "feminine"),
  noun("46", "n17", "Freund",        "friend (male)",     "masculine"),
  noun("47", "n18", "Oma",           "grandma",           "feminine"),

  verb("48", "v13", "fahren",      "to go (by vehicle) / drive / ride"),
  verb("49", "v14", "laufen",      "to run / walk"),
  verb("50", "v15", "arbeiten",    "to work"),
  verb("51", "v16", "frühstücken", "to have breakfast"),
  verb("52", "v17", "schwimmen",   "to swim"),
  verb("53", "v18", "kochen",      "to cook"),

  modifier("54", "mod13", "morgen",           "tomorrow",               "Time"),
  modifier("55", "mod14", "am Wochenende",    "on the weekend",         "Time"),
  modifier("56", "mod15", "nach dem Seminar", "after the seminar",      "Time"),
  modifier("57", "mod16", "um acht Uhr",      "at eight o'clock",       "Time"),
  // Causal phrases. gc-admin's modifier types are only Time / Manner / Space,
  // so these use Manner to stay editable there (mod9/mod10 above use "Reason").
  // Open issue: ARCHITECTURE.md §11, gotcha 13. Move these once Reason exists.
  modifier("58", "mod17", "wegen des Regens",  "because of the rain",   "Manner"),
  modifier("59", "mod18", "wegen der Prüfung", "because of the exam",   "Manner"),
  modifier("60", "mod19", "aus Spaß",          "for fun",               "Manner"),
  modifier("61", "mod20", "trotz der Kälte",   "despite the cold",      "Manner"),
  modifier("62", "mod21", "mit dem Bus",       "by bus",                "Manner"),
  modifier("63", "mod22", "zu Fuß",            "on foot",               "Manner"),
  modifier("64", "mod23", "mit dem Fahrrad",   "by bike",               "Manner"),
  modifier("65", "mod24", "allein",            "alone",                 "Manner"),
  modifier("66", "mod25", "zur Uni",           "to the university",     "Space"),
  modifier("67", "mod26", "in die Mensa",      "to the cafeteria",      "Space"),
  modifier("68", "mod27", "im Park",           "in the park",           "Space"),
  modifier("69", "mod28", "in die Stadt",      "into town",             "Space"),
];

// Drop the authoring key; the wire shape carries posid === id.
const words = authored.map(({ key, ...w }) => ({ ...w, posid: w.id }));

// Resolve a seed-authoring key to the id a vocab list actually stores.
const ref = (key, pos) => {
  const w = authored.find((x) => x.key === key);
  if (!w) throw new Error(`seed: no word with key "${key}"`);
  return { posid: w.id, spelling: w.spelling, pos: pos || w.pos };
};

// Recycle settings (R10): the off form every assignment without Recycle writes out.
const RECYCLE_OFF = {
  recycle: 0, recycleorder: null, recyclenoun: null, recycleverb: null, recyclemodifier: null,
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
    { id: "m4", name: "Module 3: Word Order", courseid: "1" },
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
    {
      id: "vl3",
      name: "Alltag & Uni: TeKaMoLo",
      moduleids: ["m4"],
      nounlist: ["n14", "n15", "n16", "n17", "n18", "n3", "n4", "n2"].map((p) => ref(p)),
      verblist: ["v13", "v14", "v15", "v16", "v17", "v18", "v11", "v5", "v12"].map((p) => ref(p)),
      // Grouped te-ka-mo-lo, the order students must produce.
      modifierlist: [
        "mod13", "mod14", "mod15", "mod16", "mod2", "mod1",
        "mod17", "mod18", "mod19", "mod20",
        "mod21", "mod22", "mod23", "mod24", "mod11",
        "mod25", "mod26", "mod27", "mod28", "mod6", "mod8",
      ].map((p) => ref(p)),
    },
  ],

  assignments: [
    {
      // The demo assignment -- see the header. Assessment, so the student app
      // shows Export (the ECS file) rather than copy-to-clipboard.
      id: "104",
      ...RECYCLE_OFF,
      name: "Mein Alltag: Wortstellung mit TeKaMoLo",
      type: "vocab list",
      grade: "assessment",
      published: 1,
      start: NOW - 1 * DAY,
      due: NOW + 6 * DAY,
      moduleid: "m4",
      sectionid: "1",
      vocabid: "vl3",
      passage: null,
      directions:
        "Describe a day in your life. Build one German sentence with a subject, a conjugated verb, and one phrase each for when, why, how and where — in that order: TEmporal, KAusal, MOdal, LOkal (TeKaMoLo). Words appear in their base form, so conjugate the verb to match your subject and add an article to the noun; use Word Info to check your forms. Remember that the conjugated verb always comes second. Example: 'Die Studentin fährt morgen wegen der Prüfung mit dem Bus zur Uni.' Finished early? Add a clause, such as 'weil sie viel lernen muss.'",
      position: [
        { description: "Subjekt (Wer?)",           punctuation: "none",   mapping: "WHO" },
        { description: "Verb, konjugiert (Was?)",  punctuation: "none",   mapping: "WHAT" },
        { description: "Temporal (Wann?)",         punctuation: "none",   mapping: "WHEN" },
        { description: "Kausal (Warum?)",          punctuation: "none",   mapping: "WHY" },
        { description: "Modal (Wie?)",             punctuation: "none",   mapping: "HOW" },
        { description: "Lokal (Wo? / Wohin?)",     punctuation: "period", mapping: "WHERE" },
      ],
    },
    {
      // 104 with Recycle on (R7, R22): same vocab list, so the student sees all
      // 8 nouns, 9 verbs and 21 modifiers, paged 4 / 4 / 6 in list order.
      id: "105",
      recycle: 1,
      recycleorder: "list",
      recyclenoun: 4,
      recycleverb: 4,
      recyclemodifier: 6,
      name: "Mein Alltag (Recycle)",
      type: "vocab list",
      grade: "assessment",
      published: 1,
      start: NOW - 1 * DAY,
      due: NOW + 6 * DAY,
      moduleid: "m4",
      sectionid: "1",
      vocabid: "vl3",
      passage: null,
      directions:
        "Describe a day in your life. Build one German sentence with a subject, a conjugated verb, and one phrase each for when, why, how and where — in that order: TEmporal, KAusal, MOdal, LOkal (TeKaMoLo). Words appear in their base form, so conjugate the verb to match your subject and add an article to the noun; use Word Info to check your forms. Remember that the conjugated verb always comes second. Example: 'Die Studentin fährt morgen wegen der Prüfung mit dem Bus zur Uni.' Finished early? Add a clause, such as 'weil sie viel lernen muss.'",
      position: [
        { description: "Subjekt (Wer?)",           punctuation: "none",   mapping: "WHO" },
        { description: "Verb, konjugiert (Was?)",  punctuation: "none",   mapping: "WHAT" },
        { description: "Temporal (Wann?)",         punctuation: "none",   mapping: "WHEN" },
        { description: "Kausal (Warum?)",          punctuation: "none",   mapping: "WHY" },
        { description: "Modal (Wie?)",             punctuation: "none",   mapping: "HOW" },
        { description: "Lokal (Wo? / Wohin?)",     punctuation: "period", mapping: "WHERE" },
      ],
    },
    {
      id: "201",
      ...RECYCLE_OFF,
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
      ...RECYCLE_OFF,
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
      ...RECYCLE_OFF,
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
      ...RECYCLE_OFF,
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

  counters: { word: 70, posid: 100, course: 3, module: 5, section: 4, vocab: 4, assignment: 300 },
});
