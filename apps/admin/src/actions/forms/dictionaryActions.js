import { DictionaryFormActions } from "../types";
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

export const resetDictionaryForm = () => ({
  type: RESET_DICTIONARY_FORM
});

export const updateDictionarySubmissionStatus = payload => ({
  type: UPDATE_DICTIONARY_SUBMISSION_STATUS,
  payload
});

// ############### ARTICLE ACTIONS ###############
export const articleUpdateAllProps = payload => ({
  type: ARTICLE_UPDATE_ALL_PROPS,
  payload
});

export const articleUpdateCaseSelection = payload => ({
  type: ARTICLE_UPDATE_CASE_SELECTION,
  payload
});

export const articleUpdateDefinitenessSelection = payload => ({
  type: ARTICLE_UPDATE_DEFINITENESS_SELECTION,
  payload
});

export const articleUpdateGenderSelection = payload => ({
  type: ARTICLE_UPDATE_GENDER_SELECTION,
  payload
});

export const articleUpdateInterrogativeSelection = payload => ({
  type: ARTICLE_UPDATE_INTERROGATIVE_SELECTION,
  payload
});

export const articleUpdateNegativeSelection = payload => ({
  type: ARTICLE_UPDATE_NEGATIVE_SELECTION,
  payload
});

export const articleUpdateNumberSelection = payload => ({
  type: ARTICLE_UPDATE_NUMBER_SELECTION,
  payload
});

export const articleUpdatePersonSelection = payload => ({
  type: ARTICLE_UPDATE_PERSON_SELECTION,
  payload
});

export const articleUpdateProximitySelection = payload => ({
  type: ARTICLE_UPDATE_PROXIMITY_SELECTION,
  payload
});

// ############### MODIFIER ACTIONS ###############
export const modifierUpdateAllProps = payload => ({
  type: MODIFIER_UPDATE_ALL_PROPS,
  payload
});

export const modifierUpdateTypeSelection = payload => ({
  type: MODIFIER_UPDATE_TYPE_SELECTION,
  payload
});

// ############### NOUN ACTIONS ###############
export const nounUpdateAllProps = payload => ({
  type: NOUN_UPDATE_ALL_PROPS,
  payload
});

export const nounUpdateGenderSelection = payload => ({
  type: NOUN_UPDATE_GENDER_SELECTION,
  payload
});

export const nounUpdateSingularAccusative = payload => ({
  type: NOUN_UPDATE_SINGULAR_ACCUSATIVE,
  payload
});

export const nounUpdateSingularDative = payload => ({
  type: NOUN_UPDATE_SINGULAR_DATIVE,
  payload
});

export const nounUpdateSingularGenitive = payload => ({
  type: NOUN_UPDATE_SINGULAR_GENITIVE,
  payload
});

export const nounUpdateSingularNominative = payload => ({
  type: NOUN_UPDATE_SINGULAR_NOMINATIVE,
  payload
});

export const nounUpdatePluralAccusative = payload => ({
  type: NOUN_UPDATE_PLURAL_ACCUSATIVE,
  payload
});

export const nounUpdatePluralDative = payload => ({
  type: NOUN_UPDATE_PLURAL_DATIVE,
  payload
});

export const nounUpdatePluralGenitive = payload => ({
  type: NOUN_UPDATE_PLURAL_GENITIVE,
  payload
});

export const nounUpdatePluralNominative = payload => ({
  type: NOUN_UPDATE_PLURAL_NOMINATIVE,
  payload
});

export const nounUpdateWeakSelection = payload => ({
  type: NOUN_UPDATE_WEAK_SELECTION,
  payload
});

// ############### PREPOSITION ACTIONS ###############
export const prepositionUpdateAllProps = payload => ({
  type: PREPOSITION_UPDATE_ALL_PROPS,
  payload
});

export const prepositionUpdateTypeSelection = payload => ({
  type: PREPOSITION_UPDATE_TYPE_SELECTION,
  payload
});

// ############### PRONOUN ACTIONS ###############
export const pronounUpdateAllProps = payload => ({
  type: PRONOUN_UPDATE_ALL_PROPS,
  payload
});

export const pronounUpdateCaseSelecton = payload => ({
  type: PRONOUN_UPDATE_CASE_SELECTION,
  payload
});

export const pronounUpdateGenderSelection = payload => ({
  type: PRONOUN_UPDATE_GENDER_SELECTION,
  payload
});

export const pronounUpdateNumberSelection = payload => ({
  type: PRONOUN_UPDATE_NUMBER_SELECTION,
  payload
});

export const pronounUpdatePersonSelection = payload => ({
  type: PRONOUN_UPDATE_PERSON_SELECTION,
  payload
});

export const pronounUpdateReflexiveSelection = payload => ({
  type: PRONOUN_UPDATE_REFLEXIVE_SELECTION,
  payload
});

// ############### SHARED ACTIONS ###############
export const sharedAddDefinitionLink = payload => ({
  type: SHARED_ADD_DEFINITION_LINK,
  payload
});

export const sharedDeleteLink = payload => ({
  type: SHARED_DELETE_LINK,
  payload
});

export const sharedUpdateAllSharedEntries = payload => ({
  type: SHARED_UPDATE_ALL_SHARED_ENTRIES,
  payload
});

export const sharedUpdateDefinition = payload => ({
  type: SHARED_UPDATE_DEFINITION,
  payload
});

export const sharedUpdateLinkText = payload => ({
  type: SHARED_UPDATE_LINK_TEXT,
  payload
});

export const sharedUpdateLinkURL = payload => ({
  type: SHARED_UPDATE_LINK_URL,
  payload
});

export const sharedUpdatePOS = payload => ({
  type: SHARED_UPDATE_POS,
  payload
});

export const sharedUpdateSpelling = payload => ({
  type: SHARED_UPDATE_SPELLING,
  payload
});

export const updateWordLookup = payload => ({
  type: UPDATE_WORD_LOOKUP,
  payload
});

// ############### VERB ACTIONS ###############
export const verbUpdateAllProps = payload => ({
  type: VERB_UPDATE_ALL_PROPS,
  payload
});

export const verbUpdateAuxiliarySelection = payload => ({
  type: VERB_UPDATE_AUXILIARY_SELECTION,
  payload
});

export const verbUpdateSimplePastSingularFirst = payload => ({
  type: VERB_UPDATE_SIMPLE_PAST_SINGULAR_FIRST,
  payload
});

export const verbUpdateSimplePastSingularSecond = payload => ({
  type: VERB_UPDATE_SIMPLE_PAST_SINGULAR_SECOND,
  payload
});

export const verbUpdateSimplePastSingularThird = payload => ({
  type: VERB_UPDATE_SIMPLE_PAST_SINGULAR_THIRD,
  payload
});

export const verbUpdateSimplePastPluralFirst = payload => ({
  type: VERB_UPDATE_SIMPLE_PAST_PLURAL_FIRST,
  payload
});

export const verbUpdateSimplePastPluralSecond = payload => ({
  type: VERB_UPDATE_SIMPLE_PAST_PLURAL_SECOND,
  payload
});

export const verbUpdateSimplePastPluralThird = payload => ({
  type: VERB_UPDATE_SIMPLE_PAST_PLURAL_THIRD,
  payload
});

export const verbUpdatePerfectHelperSelection = payload => ({
  type: VERB_UPDATE_PERFECT_HELPER_SELECTION,
  payload
});

export const verbUpdatePerfectSpelling = payload => ({
  type: VERB_UPDATE_PERFECT_SPELLING,
  payload
});

export const verbUpdatePresentSingularFirst = payload => ({
  type: VERB_UPDATE_PRESENT_SINGULAR_FIRST,
  payload
});

export const verbUpdatePresentSingularSecond = payload => ({
  type: VERB_UPDATE_PRESENT_SINGULAR_SECOND,
  payload
});

export const verbUpdatePresentSingularThird = payload => ({
  type: VERB_UPDATE_PRESENT_SINGULAR_THIRD,
  payload
});

export const verbUpdatePresentPluralFirst = payload => ({
  type: VERB_UPDATE_PRESENT_PLURAL_FIRST,
  payload
});

export const verbUpdatePresentPluralSecond = payload => ({
  type: VERB_UPDATE_PRESENT_PLURAL_SECOND,
  payload
});

export const verbUpdatePresentPluralThird = payload => ({
  type: VERB_UPDATE_PRESENT_PLURAL_THIRD,
  payload
});
