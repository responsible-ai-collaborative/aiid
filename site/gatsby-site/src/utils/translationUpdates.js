import pick from 'lodash/pick';

const isFilled = (value) => typeof value === 'string' && value.trim() !== '';

/**
 * The translations an edit form should save, one per language.
 *
 * A language is left out unless every field has text: the form shows empty fields for a
 * translation that doesn't exist yet, and saving those would store a blank translation that
 * the integrity tests reject. The translator writes missing translations on its next run.
 *
 * When the source text changed, the translations that are saved are marked dirty so the
 * translator replaces them. Otherwise `dirty` is not sent, so a pending re-translation is kept.
 */
export function translationUpdates({ values, languages, fields, sourceChanged }) {
  return languages
    .map((language) => ({ language, ...pick(values[`translations_${language}`], fields) }))
    .filter((translation) => fields.every((field) => isFilled(translation[field])))
    .map((translation) => (sourceChanged ? { ...translation, dirty: true } : translation));
}
