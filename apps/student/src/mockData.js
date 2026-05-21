// Mock data for local development. Injected by getActions.js when NODE_ENV=development.
//
// IMPORTANT: All IDs must be strings. The Assignments and Assignment pages compare
// them against URLSearchParams.get() values which always returns strings, so strict
// equality (===) would fail against number IDs.
//
// start/due timestamps are in milliseconds — Assignments.jsx does moment.unix(ts / 1000).

export const mockCourses = [
  {
    id: "1",
    name: "GER2340",
    section: [
      { id: "1", name: "T600" },
      { id: "2", name: "T601" },
    ],
  },
  {
    id: "2",
    name: "GER5006",
    section: [
      { id: "3", name: "T700" },
    ],
  },
];

export const mockSectionAssignments = [
  {
    id: "201",
    name: "Komplexe Sätze: Subjekt, Verb, Objekt & Adverbiale",
    type: "vocab list",
    grade: "assessment",
    start: Date.now() - 2 * 24 * 60 * 60 * 1000,
    due:   Date.now() + 10 * 24 * 60 * 60 * 1000,
    module: { name: "Module 3: Complex Sentence Structure" },
    course:  { id: "2", name: "GER5006" },
    section: { id: "3", name: "T700" },
  },
  {
    id: "101",
    name: "Nominative Case: der/die/das",
    type: "vocab list",
    grade: "practice",
    start: Date.now() - 7 * 24 * 60 * 60 * 1000,   // 1 week ago
    due:   Date.now() + 7 * 24 * 60 * 60 * 1000,   // 1 week from now
    module: { name: "Module 1: Nouns" },
    course:  { id: "1", name: "GER2340" },
    section: { id: "1", name: "T600" },
  },
  {
    id: "102",
    name: "Accusative Case Practice",
    type: "passage",
    grade: "assessment",
    start: Date.now() - 3 * 24 * 60 * 60 * 1000,
    due:   Date.now() + 14 * 24 * 60 * 60 * 1000,
    module: { name: "Module 1: Nouns" },
    course:  { id: "1", name: "GER2340" },
    section: { id: "1", name: "T600" },
  },
  {
    id: "103",
    name: "Verb Conjugation: sein & haben",
    type: "free form",
    grade: "practice",
    start: null,
    due:   null,
    module: { name: "Module 2: Verbs" },
    course:  { id: "1", name: "GER2340" },
    section: { id: "1", name: "T600" },
  },
];

// Full assignment detail keyed by id — matches what getAssignment() returns (res.data[0]).
// position.punctuation must be "none", "period", or "comma" (Assignment/index.js maps these).
export const mockAssignmentDetails = {
  "201": {
    id: "201",
    name: "Komplexe Sätze: Subjekt, Verb, Objekt & Adverbiale",
    type: "vocab list",
    grade: "assessment",
    directions: "Build a grammatically correct German sentence by dragging words into each position slot. Words appear in their base form — nouns have no article and verbs are in the infinitive. You will need to inflect them correctly. Use the Word Info panel to look up conjugations and declensions. Example: drag 'Professorin' → 'die Professorin'; drag 'erklären' → 'erklärt'.",
    course:  { id: "2", name: "GER5006" },
    section: { id: "3", name: "T700" },
    module:  { name: "Module 3: Complex Sentence Structure" },
    passage: null,
    position: [
      { description: "Subjekt (Wer?)",        punctuation: "none",   mapping: "WHO"  },
      { description: "Verb (Was?)",           punctuation: "none",   mapping: "WHAT" },
      { description: "Objekt (Wen/Was?)",     punctuation: "none",   mapping: "WHO"  },
      { description: "Adverbiale Bestimmung", punctuation: "period", mapping: "WHEN" },
    ],
    vocab: {
      nounlist: [
        { id: "n1",  spelling: "Professorin" },
        { id: "n2",  spelling: "Student"     },
        { id: "n3",  spelling: "Kind"        },
        { id: "n4",  spelling: "Lehrer"      },
        { id: "n5",  spelling: "Schülerin"   },
        { id: "n6",  spelling: "Grammatik"   },
        { id: "n7",  spelling: "Buch"        },
        { id: "n8",  spelling: "Brief"       },
        { id: "n9",  spelling: "Kurs"        },
      ],
      verblist: [
        { id: "v1", spelling: "erklären"     },
        { id: "v2", spelling: "lesen"        },
        { id: "v3", spelling: "schreiben"    },
        { id: "v4", spelling: "verstehen"    },
        { id: "v5", spelling: "lernen"       },
        { id: "v6", spelling: "unterrichten" },
        { id: "v7", spelling: "besuchen"     },
        { id: "v8", spelling: "fragen"       },
      ],
      modifierlist: [
        { id: "m1",  spelling: "jeden Tag"              },
        { id: "m2",  spelling: "heute"                  },
        { id: "m3",  spelling: "oft"                    },
        { id: "m4",  spelling: "manchmal"               },
        { id: "m5",  spelling: "immer"                  },
        { id: "m6",  spelling: "in der Bibliothek"      },
        { id: "m7",  spelling: "im Kursraum"            },
        { id: "m8",  spelling: "zu Hause"               },
        { id: "m9",  spelling: "für die Prüfung"        },
        { id: "m10", spelling: "wegen der Hausaufgaben" },
        { id: "m11", spelling: "sehr gern"              },
        { id: "m12", spelling: "schnell"                },
      ],
    },
  },

  "101": {
    id: "101",
    name: "Nominative Case: der/die/das",
    type: "vocab list",
    grade: "practice",
    directions: "Match each German noun with its correct nominative article (der, die, or das).",
    course:  { id: "1", name: "GER2340" },
    section: { id: "1", name: "T600" },
    module:  { name: "Module 1: Nouns" },
    passage: null,
    position: [
      { description: "Article", punctuation: "none",   mapping: "WHO" },
      { description: "Noun",    punctuation: "period",  mapping: "WHO" },
    ],
    vocab: {
      verblist: [
        { id: "v1", spelling: "sein"   },
        { id: "v2", spelling: "haben"  },
        { id: "v3", spelling: "gehen"  },
        { id: "v4", spelling: "kommen" },
      ],
      nounlist: [
        { id: "n1", spelling: "Mann"  },
        { id: "n2", spelling: "Frau"  },
        { id: "n3", spelling: "Kind"  },
        { id: "n4", spelling: "Hund"  },
        { id: "n5", spelling: "Buch"  },
        { id: "n6", spelling: "Tisch" },
      ],
      modifierlist: [
        { id: "m1", spelling: "der"  },
        { id: "m2", spelling: "die"  },
        { id: "m3", spelling: "das"  },
        { id: "m4", spelling: "ein"  },
        { id: "m5", spelling: "eine" },
      ],
    },
  },

  "102": {
    id: "102",
    name: "Accusative Case Practice",
    type: "passage",
    grade: "assessment",
    directions: "Drag each word into the correct accusative case position.",
    course:  { id: "1", name: "GER2340" },
    section: { id: "1", name: "T600" },
    module:  { name: "Module 1: Nouns" },
    // Space-separated passage; {text} tokens render as non-draggable section headers.
    passage: "{Sentence 1} Der Mann kauft einen Hund . {Sentence 2} Das Kind liest ein Buch . {Sentence 3} Die Frau findet einen Tisch .",
    position: [
      { description: "Subject",       punctuation: "none",   mapping: "WHO"  },
      { description: "Verb",          punctuation: "none",   mapping: "WHAT" },
      { description: "Direct Object", punctuation: "period", mapping: "WHO"  },
    ],
    vocab: null,
  },

  "103": {
    id: "103",
    name: "Verb Conjugation: sein & haben",
    type: "free form",
    grade: "practice",
    directions: "Conjugate sein and haben for each pronoun and drag them into the correct position.",
    course:  { id: "1", name: "GER2340" },
    section: { id: "1", name: "T600" },
    module:  { name: "Module 2: Verbs" },
    passage: "ich bin du bist er ist sie ist es ist wir sind ihr seid sie sind ich habe du hast er hat sie hat es hat wir haben ihr habt sie haben",
    position: [
      { description: "Pronoun",           punctuation: "none",   mapping: "WHO"  },
      { description: "Verb (conjugated)", punctuation: "period", mapping: "WHAT" },
    ],
    vocab: null,
  },
};
