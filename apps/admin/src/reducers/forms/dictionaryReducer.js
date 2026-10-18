import { DictionaryFormActions } from "../../actions/types";
const {
  RESET_DICTIONARY_FORM,
  UPDATE_DICTIONARY_SUBMISSION_STATUS,
  // article action types
  ARTICLE_UPDATE_ALL_PROPS,
  ARTICLE_UPDATE_CASE_SELECTION,
  ARTICLE_UPDATE_DEFINITENESS_SELECTION,
  ARTICLE_UPDATE_GENDER_SELECTION,
  ARTICLE_UPDATE_INTERROGATIVE_SELECTION,
  ARTICLE_UPDATE_NEGATIVE_SELECTION,
  ARTICLE_UPDATE_NUMBER_SELECTION,
  ARTICLE_UPDATE_PERSON_SELECTION,
  ARTICLE_UPDATE_PROXIMITY_SELECTION,
  // modifier action types
  MODIFIER_UPDATE_ALL_PROPS,
  MODIFIER_UPDATE_TYPE_SELECTION,
  //noun action types
  NOUN_UPDATE_ALL_PROPS,
  NOUN_UPDATE_GENDER_SELECTION,
  NOUN_UPDATE_SINGULAR_ACCUSATIVE,
  NOUN_UPDATE_SINGULAR_DATIVE,
  NOUN_UPDATE_SINGULAR_GENITIVE,
  NOUN_UPDATE_SINGULAR_NOMINATIVE,
  NOUN_UPDATE_PLURAL_ACCUSATIVE,
  NOUN_UPDATE_PLURAL_DATIVE,
  NOUN_UPDATE_PLURAL_GENITIVE,
  NOUN_UPDATE_PLURAL_NOMINATIVE,
  NOUN_UPDATE_WEAK_SELECTION,
  // preposition action types
  PREPOSITION_UPDATE_ALL_PROPS,
  PREPOSITION_UPDATE_TYPE_SELECTION,
  // pronoun action types
  PRONOUN_UPDATE_ALL_PROPS,
  PRONOUN_UPDATE_CASE_SELECTION,
  PRONOUN_UPDATE_GENDER_SELECTION,
  PRONOUN_UPDATE_NUMBER_SELECTION,
  PRONOUN_UPDATE_PERSON_SELECTION,
  PRONOUN_UPDATE_REFLEXIVE_SELECTION,
  // shared action types
  SHARED_ADD_DEFINITION_LINK,
  SHARED_DELETE_LINK,
  SHARED_UPDATE_ALL_SHARED_ENTRIES,
  SHARED_UPDATE_DEFINITION,
  SHARED_UPDATE_LINK_TEXT,
  SHARED_UPDATE_LINK_URL,
  SHARED_UPDATE_POS,
  SHARED_UPDATE_SPELLING,
  UPDATE_WORD_LOOKUP,
  // verb action types
  VERB_UPDATE_ALL_PROPS,
  VERB_UPDATE_AUXILIARY_SELECTION,
  VERB_UPDATE_SIMPLE_PAST_SINGULAR_FIRST,
  VERB_UPDATE_SIMPLE_PAST_SINGULAR_SECOND,
  VERB_UPDATE_SIMPLE_PAST_SINGULAR_THIRD,
  VERB_UPDATE_SIMPLE_PAST_PLURAL_FIRST,
  VERB_UPDATE_SIMPLE_PAST_PLURAL_SECOND,
  VERB_UPDATE_SIMPLE_PAST_PLURAL_THIRD,
  VERB_UPDATE_PERFECT_HELPER_SELECTION,
  VERB_UPDATE_PERFECT_SPELLING,
  VERB_UPDATE_PRESENT_SINGULAR_FIRST,
  VERB_UPDATE_PRESENT_SINGULAR_SECOND,
  VERB_UPDATE_PRESENT_SINGULAR_THIRD,
  VERB_UPDATE_PRESENT_PLURAL_FIRST,
  VERB_UPDATE_PRESENT_PLURAL_SECOND,
  VERB_UPDATE_PRESENT_PLURAL_THIRD
} = DictionaryFormActions;

const initialState = {
  article: {
    caseOptions: ["Nominative", "Dative", "Genitive", "Accusative"],
    caseSelection: [],
    numberOptions: ["Singular", "Plural"],
    numberSelection: [],
    genderOptions: ["Feminine", "Masculine", "Neuter"],
    genderSelection: [],
    interrogativeOptions: ["True", "False"],
    interrogativeSelection: [],
    definitenessOptions: ["Definite", "Indefinite"],
    definitenessSelection: [],
    negative: ["Is negative"],
    negativeSelection: [],
    personOptions: ["1st", "2nd", "3rd", "None"],
    personSelection: [],
    proximityOptions: ["Near", "Far", "None"],
    proximitySelection: []
  },
  modifier: {
    typeOptions: ["Time", "Manner", "Space"],
    typeSelection: []
  },
  noun: {
    weakOptions: ["Is a weak noun"],
    weakSelection: [],
    genderOptions: ["Feminine", "Masculine", "Neuter"],
    genderSelection: [],
    singular: {
      nominative: "",
      dative: "",
      genitive: "",
      accusative: ""
    },
    plural: {
      nominative: "",
      dative: "",
      genitive: "",
      accusative: ""
    }
  },
  preposition: {
    typeOptions: ["Dative", "Accusative", "Two Way", "Genitive"],
    typeSelection: []
  },
  pronoun: {
    genderOptions: ["Feminine", "Masculine", "Neuter"],
    genderSelection: [],
    personOptions: ["1st", "2nd", "3rd"],
    personSelection: [],
    caseOptions: ["Nominative", "Dative", "Accusative", "Genitive"],
    caseSelection: [],
    numberOptions: ["Singular", "Plural"],
    numberSelection: [],
    reflexive: ["Is reflexive"],
    reflexiveSelection: []
  },
  shared: {
    spelling: "",
    POSOptions: [
      "Article",
      "Modifier",
      "Preposition",
      "Noun",
      "Pronoun",
      "Verb"
    ],
    POSSelection: [],
    definition: "",
    definitionLinks: [],
    id: undefined,
    wordLookup: { loading: false, tokens: null, error: null }
  },
  submitted: false,
  verb: {
    auxiliary: ["Can be an auxiliary verb"],
    auxiliarySelection: [],
    present: {
      singular: {
        first: "",
        second: "",
        third: ""
      },
      plural: {
        first: "",
        second: "",
        third: ""
      }
    },
    simplePast: {
      singular: {
        first: "",
        second: "",
        third: ""
      },
      plural: {
        first: "",
        second: "",
        third: ""
      }
    },
    perfect: {
      helperOptions: ["ist", "hat"],
      helperSelection: [],
      spelling: ""
    }
  }
};

export default function(state = initialState, action) {
  switch (action.type) {
    case RESET_DICTIONARY_FORM:
      return {
        ...state,
        article: {
          ...state.article,
          caseSelection: [],
          numberSelection: [],
          genderSelection: [],
          interrogativeSelection: [],
          definitenessSelection: [],
          negativeSelection: [],
          personSelection: [],
          proximitySelection: []
        },
        modifier: {
          ...state.modifier,
          typeSelection: []
        },
        noun: {
          ...state.noun,
          weakSelection: [],
          genderSelection: [],
          singular: {
            ...state.noun.singular,
            nominative: "",
            dative: "",
            genitive: "",
            accusative: ""
          },
          plural: {
            ...state.noun.plural,
            nominative: "",
            dative: "",
            genitive: "",
            accusative: ""
          }
        },
        preposition: {
          ...state.preposition,
          typeSelection: []
        },
        pronoun: {
          ...state.pronoun,
          genderSelection: [],
          personSelection: [],
          caseSelection: [],
          numberSelection: [],
          reflexiveSelection: []
        },
        shared: {
          ...state.shared,
          spelling: "",
          POSSelection: [],
          definition: "",
          definitionLinks: [],
          id: undefined,
          wordLookup: { loading: false, tokens: null, paradigm: null, error: null }
        },
        submitted: false,
        verb: {
          ...state.verb,
          auxiliarySelection: [],
          present: {
            ...state.verb.present,
            singular: {
              ...state.verb.present.singular,
              first: "",
              second: "",
              third: ""
            },
            plural: {
              ...state.verb.present.plural,
              first: "",
              second: "",
              third: ""
            }
          },
          simplePast: {
            ...state.verb.simplePast,
            singular: {
              ...state.verb.simplePast.singular,
              first: "",
              second: "",
              third: ""
            },
            plural: {
              ...state.verb.simplePast.plural,
              first: "",
              second: "",
              third: ""
            }
          },
          perfect: {
            ...state.verb.perfect,
            helperSelection: [],
            spelling: ""
          }
        }
      };
    case UPDATE_DICTIONARY_SUBMISSION_STATUS:
      return {
        ...state,
        submitted: action.payload
      };
    // ############### ARTICLE ###############
    case ARTICLE_UPDATE_ALL_PROPS:
      return {
        ...state,
        article: {
          ...state.article,
          caseSelection: [action.payload.grammaticalcase],
          numberSelection: [action.payload.number],
          genderSelection: [action.payload.gender],
          interrogativeSelection: [action.payload.interrogative],
          definitenessSelection:
            action.payload.definite === 0 ? ["Indefinite"] : ["Definite"],
          negativeSelection:
            action.payload.negative === 0 ? [] : state.article.negative,
          personSelection: [action.payload.person],
          proximitySelection: [action.payload.proximity]
        }
      };
    case ARTICLE_UPDATE_CASE_SELECTION:
      return {
        ...state,
        article: {
          ...state.article,
          caseSelection: [action.payload]
        }
      };
    case ARTICLE_UPDATE_DEFINITENESS_SELECTION:
      return {
        ...state,
        article: {
          ...state.article,
          definitenessSelection: [action.payload]
        }
      };
    case ARTICLE_UPDATE_GENDER_SELECTION:
      return {
        ...state,
        article: {
          ...state.article,
          genderSelection: [action.payload]
        }
      };
    case ARTICLE_UPDATE_INTERROGATIVE_SELECTION:
      return {
        ...state,
        article: {
          ...state.article,
          interrogativeSelection: [action.payload]
        }
      };
    case ARTICLE_UPDATE_NEGATIVE_SELECTION:
      return {
        ...state,
        article: {
          ...state.article,
          negativeSelection: action.payload ? [action.payload] : []
        }
      };
    case ARTICLE_UPDATE_NUMBER_SELECTION:
      return {
        ...state,
        article: {
          ...state.article,
          numberSelection: [action.payload]
        }
      };
    case ARTICLE_UPDATE_PERSON_SELECTION:
      return {
        ...state,
        article: {
          ...state.article,
          personSelection: [action.payload]
        }
      };
    case ARTICLE_UPDATE_PROXIMITY_SELECTION:
      return {
        ...state,
        article: {
          ...state.article,
          proximitySelection: [action.payload]
        }
      };

    // ############### MODIFIER ###############
    case MODIFIER_UPDATE_ALL_PROPS:
      return {
        ...state,
        modifier: {
          ...state.modifier,
          typeSelection: [action.payload.tmp]
        }
      };
    case MODIFIER_UPDATE_TYPE_SELECTION:
      return {
        ...state,
        modifier: {
          ...state.modifier,
          typeSelection: [action.payload]
        }
      };

    // ############### NOUN ###############
    case NOUN_UPDATE_ALL_PROPS:
      return {
        ...state,
        noun: {
          ...state.noun,
          weakSelection: action.payload.weak === 0 ? [] : state.weakOptions,
          genderSelection: [action.payload.gender],
          singular: action.payload.singular,
          plural: action.payload.plural
        }
      };
    case NOUN_UPDATE_GENDER_SELECTION:
      return {
        ...state,
        noun: {
          ...state.noun,
          genderSelection: [action.payload]
        }
      };
    case NOUN_UPDATE_SINGULAR_ACCUSATIVE:
      return {
        ...state,
        noun: {
          ...state.noun,
          singular: {
            ...state.noun.singular,
            accusative: action.payload
          }
        }
      };
    case NOUN_UPDATE_SINGULAR_DATIVE:
      return {
        ...state,
        noun: {
          ...state.noun,
          singular: {
            ...state.noun.singular,
            dative: action.payload
          }
        }
      };
    case NOUN_UPDATE_SINGULAR_GENITIVE:
      return {
        ...state,
        noun: {
          ...state.noun,
          singular: {
            ...state.noun.singular,
            genitive: action.payload
          }
        }
      };
    case NOUN_UPDATE_SINGULAR_NOMINATIVE:
      return {
        ...state,
        noun: {
          ...state.noun,
          singular: {
            ...state.noun.singular,
            nominative: action.payload
          }
        }
      };
    case NOUN_UPDATE_PLURAL_ACCUSATIVE:
      return {
        ...state,
        noun: {
          ...state.noun,
          plural: {
            ...state.noun.plural,
            accusative: action.payload
          }
        }
      };
    case NOUN_UPDATE_PLURAL_DATIVE:
      return {
        ...state,
        noun: {
          ...state.noun,
          plural: {
            ...state.noun.plural,
            dative: action.payload
          }
        }
      };
    case NOUN_UPDATE_PLURAL_GENITIVE:
      return {
        ...state,
        noun: {
          ...state.noun,
          plural: {
            ...state.noun.plural,
            genitive: action.payload
          }
        }
      };
    case NOUN_UPDATE_PLURAL_NOMINATIVE:
      return {
        ...state,
        noun: {
          ...state.noun,
          plural: {
            ...state.noun.plural,
            nominative: action.payload
          }
        }
      };
    case NOUN_UPDATE_WEAK_SELECTION:
      return {
        ...state,
        noun: {
          ...state.noun,
          weakSelection: action.payload ? [action.payload] : []
        }
      };

    // ############### PREPOSITION ###############
    case PREPOSITION_UPDATE_ALL_PROPS:
      return {
        ...state,
        preposition: {
          ...state.preposition,
          typeSelection: [action.payload.grammaticalcase]
        }
      };
    case PREPOSITION_UPDATE_TYPE_SELECTION:
      return {
        ...state,
        preposition: {
          ...state.preposition,
          typeSelection: [action.payload]
        }
      };

    // ############### PRONOUN ###############
    case PRONOUN_UPDATE_ALL_PROPS:
      return {
        ...state,
        pronoun: {
          ...state.pronoun,
          genderSelection: [action.payload.gender],
          personSelection: [action.payload.person],
          caseSelection: [action.payload.grammaticalcase],
          numberSelection: [action.payload.number],
          reflexiveSelection:
            action.payload.number === 0 ? [] : state.pronoun.reflexive
        }
      };
    case PRONOUN_UPDATE_CASE_SELECTION:
      return {
        ...state,
        pronoun: {
          ...state.pronoun,
          caseSelection: [action.payload]
        }
      };
    case PRONOUN_UPDATE_GENDER_SELECTION:
      return {
        ...state,
        pronoun: {
          ...state.pronoun,
          genderSelection: [action.payload]
        }
      };
    case PRONOUN_UPDATE_NUMBER_SELECTION:
      return {
        ...state,
        pronoun: {
          ...state.pronoun,
          numberSelection: [action.payload]
        }
      };
    case PRONOUN_UPDATE_PERSON_SELECTION:
      return {
        ...state,
        pronoun: {
          ...state.pronoun,
          personSelection: [action.payload]
        }
      };
    case PRONOUN_UPDATE_REFLEXIVE_SELECTION:
      return {
        ...state,
        pronoun: {
          ...state.pronoun,
          reflexiveSelection: action.payload ? [action.payload] : []
        }
      };

    // ############### SHARED ###############
    case SHARED_ADD_DEFINITION_LINK:
      return {
        ...state,
        shared: {
          ...state.shared,
          definitionLinks: [
            ...state.shared.definitionLinks,
            {
              text: action.payload.text,
              url: action.payload.url
            }
          ]
        }
      };
    case SHARED_DELETE_LINK:
      return {
        ...state,
        shared: {
          ...state.shared,
          definitionLinks: state.shared.definitionLinks.filter(
            (link, index) => action.payload !== index
          )
        }
      };
    case SHARED_UPDATE_ALL_SHARED_ENTRIES:
      return {
        ...state,
        shared: {
          ...state.shared,
          spelling: action.payload.spelling,
          POSSelection: [action.payload.pos],
          definition: action.payload.definition,
          definitionLinks: !action.payload.links
            ? []
            : action.payload.links.map(item => ({
                text: item.text,
                url: item.url
              })),
          id: action.payload.id
        }
      };
    case SHARED_UPDATE_DEFINITION:
      return {
        ...state,
        shared: {
          ...state.shared,
          definition: action.payload
        }
      };
    case SHARED_UPDATE_LINK_TEXT:
      return {
        ...state,
        shared: {
          ...state.shared,
          definitionLinks: state.shared.definitionLinks.map((link, index) => {
            if (index === action.payload.index) {
              return {
                text: action.payload.text,
                url: link.url
              };
            } else {
              return link;
            }
          })
        }
      };
    case SHARED_UPDATE_LINK_URL:
      return {
        ...state,
        shared: {
          ...state.shared,
          definitionLinks: state.shared.definitionLinks.map((link, index) => {
            if (index === action.payload.index) {
              return {
                text: link.text,
                url: action.payload.url
              };
            } else {
              return link;
            }
          })
        }
      };
    case UPDATE_WORD_LOOKUP: {
      const lookup = action.payload;
      if (!lookup.tokens) {
        return { ...state, shared: { ...state.shared, wordLookup: lookup } };
      }
      const POS_TO_DB = {
        "Noun": "Noun", "Proper Noun": "Noun",
        "Verb": "Verb", "Auxiliary Verb": "Verb",
        "Adjective": "Modifier", "Adverb": "Modifier",
        "Article": "Article", "Preposition": "Preposition", "Pronoun": "Pronoun"
      };
      const mainToken =
        lookup.tokens.find(t => t.pos === "Noun" || t.pos === "Proper Noun") ||
        lookup.tokens.find(t => t.pos === "Verb" || t.pos === "Auxiliary Verb") ||
        lookup.tokens.find(t => t.pos === "Pronoun") ||
        lookup.tokens[0];
      const detectedPOS = mainToken ? POS_TO_DB[mainToken.pos] : null;
      const nounToken = lookup.tokens.find(t => t.pos === "Noun" || t.pos === "Proper Noun");
      const spaCyGender = nounToken && nounToken.features.Gender ? nounToken.features.Gender : null;
      const paradigmGender = lookup.paradigm && lookup.paradigm.type === "noun" ? lookup.paradigm.gender : null;
      const detectedGender = paradigmGender || spaCyGender;
      const isAux = lookup.tokens.some(t => t.pos === "Auxiliary Verb");
      return {
        ...state,
        shared: {
          ...state.shared,
          wordLookup: lookup,
          POSSelection: detectedPOS ? [detectedPOS] : state.shared.POSSelection
        },
        noun: {
          ...state.noun,
          genderSelection: detectedGender ? [detectedGender] : state.noun.genderSelection
        },
        verb: {
          ...state.verb,
          auxiliarySelection: isAux ? state.verb.auxiliary : []
        }
      };
    }
    case SHARED_UPDATE_POS:
      return {
        ...state,
        shared: {
          ...state.shared,
          POSSelection: [action.payload]
        }
      };
    case SHARED_UPDATE_SPELLING:
      return {
        ...state,
        shared: {
          ...state.shared,
          spelling: action.payload
        }
      };
    // ############### VERB ###############
    case VERB_UPDATE_ALL_PROPS:
      return {
        ...state,
        verb: {
          ...state.verb,
          auxiliarySelection:
            action.payload.auxiliary === 0 ? [] : state.verb.auxiliary,
          present: {
            ...state.verb.present,
            singular: {
              ...state.verb.present.singular,
              first: action.payload.present.singular["1st"],
              second: action.payload.present.singular["2nd"],
              third: action.payload.present.singular["3rd"]
            },
            plural: {
              ...state.verb.present.plural,
              first: action.payload.present.plural["1st"],
              second: action.payload.present.plural["2nd"],
              third: action.payload.present.plural["3rd"]
            }
          },
          simplePast: {
            ...state.verb.simplePast,
            singular: {
              ...state.verb.simplePast.singular,
              first: action.payload.simplePast.singular["1st"],
              second: action.payload.simplePast.singular["2nd"],
              third: action.payload.simplePast.singular["3rd"]
            },
            plural: {
              ...state.verb.simplePast.plural,
              first: action.payload.simplePast.plural["1st"],
              second: action.payload.simplePast.plural["2nd"],
              third: action.payload.simplePast.plural["3rd"]
            }
          },
          perfect: {
            ...state.verb.perfect,
            helperSelection: [action.payload.helper],
            spelling: action.payload.perfectSpelling
          }
        }
      };
    case VERB_UPDATE_AUXILIARY_SELECTION:
      return {
        ...state,
        verb: {
          ...state.verb,
          auxiliarySelection: action.payload ? [action.payload] : []
        }
      };
    case VERB_UPDATE_SIMPLE_PAST_SINGULAR_FIRST:
      return {
        ...state,
        verb: {
          ...state.verb,
          simplePast: {
            ...state.verb.simplePast,
            singular: {
              ...state.verb.simplePast.singular,
              first: action.payload
            }
          }
        }
      };
    case VERB_UPDATE_SIMPLE_PAST_SINGULAR_SECOND:
      return {
        ...state,
        verb: {
          ...state.verb,
          simplePast: {
            ...state.verb.simplePast,
            singular: {
              ...state.verb.simplePast.singular,
              second: action.payload
            }
          }
        }
      };
    case VERB_UPDATE_SIMPLE_PAST_SINGULAR_THIRD:
      return {
        ...state,
        verb: {
          ...state.verb,
          simplePast: {
            ...state.verb.simplePast,
            singular: {
              ...state.verb.simplePast.singular,
              third: action.payload
            }
          }
        }
      };
    case VERB_UPDATE_SIMPLE_PAST_PLURAL_FIRST:
      return {
        ...state,
        verb: {
          ...state.verb,
          simplePast: {
            ...state.verb.simplePast,
            plural: {
              ...state.verb.simplePast.plural,
              first: action.payload
            }
          }
        }
      };
    case VERB_UPDATE_SIMPLE_PAST_PLURAL_SECOND:
      return {
        ...state,
        verb: {
          ...state.verb,
          simplePast: {
            ...state.verb.simplePast,
            plural: {
              ...state.verb.simplePast.plural,
              second: action.payload
            }
          }
        }
      };
    case VERB_UPDATE_SIMPLE_PAST_PLURAL_THIRD:
      return {
        ...state,
        verb: {
          ...state.verb,
          simplePast: {
            ...state.verb.simplePast,
            plural: {
              ...state.verb.simplePast.plural,
              third: action.payload
            }
          }
        }
      };
    case VERB_UPDATE_PERFECT_HELPER_SELECTION:
      return {
        ...state,
        verb: {
          ...state.verb,
          perfect: {
            ...state.verb.perfect,
            helperSelection: [action.payload]
          }
        }
      };
    case VERB_UPDATE_PERFECT_SPELLING:
      return {
        ...state,
        verb: {
          ...state.verb,
          perfect: {
            ...state.verb.perfect,
            spelling: action.payload
          }
        }
      };
    case VERB_UPDATE_PRESENT_SINGULAR_FIRST:
      return {
        ...state,
        verb: {
          ...state.verb,
          present: {
            ...state.verb.present,
            singular: {
              ...state.verb.present.singular,
              first: action.payload
            }
          }
        }
      };
    case VERB_UPDATE_PRESENT_SINGULAR_SECOND:
      return {
        ...state,
        verb: {
          ...state.verb,
          present: {
            ...state.verb.present,
            singular: {
              ...state.verb.present.singular,
              second: action.payload
            }
          }
        }
      };
    case VERB_UPDATE_PRESENT_SINGULAR_THIRD:
      return {
        ...state,
        verb: {
          ...state.verb,
          present: {
            ...state.verb.present,
            singular: {
              ...state.verb.present.singular,
              third: action.payload
            }
          }
        }
      };
    case VERB_UPDATE_PRESENT_PLURAL_FIRST:
      return {
        ...state,
        verb: {
          ...state.verb,
          present: {
            ...state.verb.present,
            plural: {
              ...state.verb.present.plural,
              first: action.payload
            }
          }
        }
      };
    case VERB_UPDATE_PRESENT_PLURAL_SECOND:
      return {
        ...state,
        verb: {
          ...state.verb,
          present: {
            ...state.verb.present,
            plural: {
              ...state.verb.present.plural,
              second: action.payload
            }
          }
        }
      };
    case VERB_UPDATE_PRESENT_PLURAL_THIRD:
      return {
        ...state,
        verb: {
          ...state.verb,
          present: {
            ...state.verb.present,
            plural: {
              ...state.verb.present.plural,
              third: action.payload
            }
          }
        }
      };
    default:
      return state;
  }
}
