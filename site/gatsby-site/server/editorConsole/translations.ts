import { Context } from "../interfaces";
import { db } from "./common";

/**
 * Translation status for the editor console: for each language, how many reports and incidents
 * are translated, missing a translation, or have a translation that is out of date (`dirty`,
 * set when the source text changes), and what the next translation run would send.
 *
 * It applies the translators' own rules (SEE: src/scripts/reportTranslator.js and
 * src/scripts/incidentTranslator.ts), including the start dates of the last run, so "missing"
 * means "the next run will translate it". The runs themselves save a summary to
 * `translations.runs` (SEE: src/scripts/translationRuns.ts).
 *
 * Queuing a record for re-translation marks its stored translations dirty. It sends nothing:
 * the next scheduled run translates it, and only production runs send text to Google Translate
 * (SEE: .github/workflows/translate.yml).
 */

type Kind = 'reports' | 'incidents';

const SOURCE_FIELDS: Record<Kind, string[]> = {
    reports: ['title', 'text'],
    incidents: ['title', 'description'],
};

const ID_FIELD: Record<Kind, string> = { reports: 'report_number', incidents: 'incident_id' };

export const MAX_QUEUE = 500;

const RECENT_RUNS = 10;

/** The configured languages, as the API sees them. Incidents are written in English. */
export const translationLanguages = (kind: Kind, configured = process.env.GATSBY_AVAILABLE_LANGUAGES) => {

    const languages = String(configured || '').split(',').map((code) => code.trim()).filter(Boolean);

    return kind === 'incidents' ? languages.filter((code) => code !== 'en') : languages;
}

const length = (field: string) => ({ $cond: [{ $eq: [{ $type: `$${field}` }, 'string'] }, { $strLenCP: `$${field}` }, 0] });

const filled = (field: string) => ({ $cond: [{ $eq: [{ $type: `$${field}` }, 'string'] }, { $regexMatch: { input: `$${field}`, regex: /\S/ } }, false] });

const runs = (context: Context) => context.client.db('translations').collection('runs');

/** The records a run would consider, with their size in characters. */
const sources = async (context: Context, kind: Kind, dateStart: string | null) => {

    const collections = db(context.client);

    const fields = SOURCE_FIELDS[kind];

    const match: Record<string, unknown> = kind === 'reports'
        ? { tags: { $nin: ['variant:unreviewed', 'variant:rejected'] } }
        : {};

    if (dateStart && !isNaN(Date.parse(dateStart))) {

        match[kind === 'reports' ? 'date_submitted' : 'created_at'] = { $gte: new Date(dateStart) };
    }

    const collection = kind === 'reports' ? collections.reports : collections.incidents;

    return collection.aggregate<{ id: number, title: string | null, language: string | null, chars: number, complete: boolean }>([
        { $match: match },
        {
            $project: {
                _id: 0,
                id: `$${ID_FIELD[kind]}`,
                title: 1,
                language: 1,
                chars: { $add: fields.map(length) },
                // The translators skip a record with an empty source field, as its translation could never be saved
                complete: { $and: fields.map(filled) },
            },
        },
    ]).toArray();
}

/** The stored translations, keyed by `id/language`. */
const stored = async (context: Context, kind: Kind) => {

    const collections = db(context.client);

    const collection = kind === 'reports' ? collections.reportTranslations : collections.incidentTranslations;

    const required = kind === 'reports' ? [...SOURCE_FIELDS.reports.map(filled), { $ne: [{ $type: '$plain_text' }, 'missing'] }] : SOURCE_FIELDS.incidents.map(filled);

    const translations = await collection.aggregate<{ id: number, language: string, dirty: boolean }>([
        { $match: { $expr: { $and: required } } },
        { $project: { _id: 0, id: `$${ID_FIELD[kind]}`, language: 1, dirty: { $eq: ['$dirty', true] } } },
    ]).toArray();

    // Like the translators, a translation with a blank field counts as missing, and a record
    // with several copies in one language is dirty when any of them is.
    const byKey = new Map<string, { dirty: boolean }>();

    for (const translation of translations) {

        const key = `${translation.id}/${translation.language}`;

        byKey.set(key, { dirty: translation.dirty || !!byKey.get(key)?.dirty });
    }

    return byKey;
}

type State = 'translated' | 'missing' | 'dirty';

const states = async (context: Context, kind: Kind, dateStart: string | null, languages: string[]) => {

    const [records, translations] = await Promise.all([sources(context, kind, dateStart), stored(context, kind)]);

    return languages.map((language) => {

        const rows = records
            .filter((record) => record.complete && record.language !== language)
            .map((record) => {

                const translation = translations.get(`${record.id}/${language}`);

                const state: State = !translation ? 'missing' : translation.dirty ? 'dirty' : 'translated';

                return { ...record, state };
            });

        return { language, rows };
    });
}

const latestRun = async (context: Context, kind: Kind) =>
    runs(context).findOne({ kind }, { sort: { started_at: -1 } });

export const findTranslationStatus = async (context: Context) => {

    const [reportsRun, incidentsRun, recent] = await Promise.all([
        latestRun(context, 'reports'),
        latestRun(context, 'incidents'),
        runs(context).find({}, { sort: { started_at: -1 }, limit: RECENT_RUNS }).toArray(),
    ]);

    const [reports, incidents] = await Promise.all([
        states(context, 'reports', reportsRun?.date_start ?? null, translationLanguages('reports')),
        states(context, 'incidents', incidentsRun?.date_start ?? null, translationLanguages('incidents')),
    ]);

    const summarize = (rows: { state: State, chars: number }[]) => ({
        translated: rows.filter((row) => row.state === 'translated').length,
        missing: rows.filter((row) => row.state === 'missing').length,
        dirty: rows.filter((row) => row.state === 'dirty').length,
        chars: rows.filter((row) => row.state !== 'translated').reduce((total, row) => total + row.chars, 0),
    });

    const languages = [...new Set([...reports, ...incidents].map((entry) => entry.language))];

    const iso = (value: unknown) => (value instanceof Date ? value.toISOString() : null);

    return {
        languages: languages.map((language) => ({
            language,
            reports: summarize(reports.find((entry) => entry.language === language)?.rows ?? []),
            incidents: incidents.some((entry) => entry.language === language)
                ? summarize(incidents.find((entry) => entry.language === language)!.rows)
                : null,
        })),
        pending_chars: {
            reports: reports.reduce((total, entry) => total + summarize(entry.rows).chars, 0),
            incidents: incidents.reduce((total, entry) => total + summarize(entry.rows).chars, 0),
        },
        max_chars_per_run: reportsRun?.max_chars_per_run ?? incidentsRun?.max_chars_per_run ?? null,
        runs: recent.map((run) => ({
            kind: run.kind,
            started_at: iso(run.started_at),
            finished_at: iso(run.finished_at),
            dry_run: !!run.dry_run,
            date_start: run.date_start ?? null,
            planned_chars: run.planned_chars ?? 0,
            chars_sent: run.chars_sent ?? 0,
            planned: run.planned ?? [],
            failures: run.failures ?? [],
            error: run.error ?? null,
        })),
    };
}

/** The records in one language that the next run would translate, largest first. */
export const findTranslationQueue = async (context: Context, args: { kind: string, language: string, skip?: number | null, limit?: number | null }) => {

    const kind = checkKind(args.kind);

    const run = await latestRun(context, kind);

    const [entry] = await states(context, kind, run?.date_start ?? null, [args.language]);

    const rows = entry.rows.filter((row) => row.state !== 'translated').sort((a, b) => b.chars - a.chars || a.id - b.id);

    const skip = Math.max(args.skip ?? 0, 0);

    const limit = Math.min(Math.max(args.limit ?? 50, 1), 200);

    return {
        total: rows.length,
        items: rows.slice(skip, skip + limit).map((row) => ({ id: row.id, title: row.title ?? null, state: row.state, chars: row.chars })),
    };
}

const checkKind = (kind: string): Kind => {

    if (kind !== 'reports' && kind !== 'incidents') throw new Error('kind must be reports or incidents');

    return kind;
}

/** Marks the stored translations of `ids` in `languages` dirty, so the next run replaces them. */
export const queueRetranslation = async (context: Context, args: { kind: string, ids: number[], languages: string[] }) => {

    const kind = checkKind(args.kind);

    const ids = [...new Set(args.ids)];

    if (ids.length === 0) throw new Error('Choose at least one record');

    if (ids.length > MAX_QUEUE) throw new Error(`At most ${MAX_QUEUE} records can be queued at once`);

    const configured = translationLanguages(kind);

    const languages = args.languages.filter((language) => configured.includes(language));

    if (languages.length === 0) throw new Error('Choose at least one configured language');

    const collections = db(context.client);

    const collection = kind === 'reports' ? collections.reportTranslations : collections.incidentTranslations;

    const filter = { [ID_FIELD[kind]]: { $in: ids }, language: { $in: languages } };

    const result = await collection.updateMany(filter, { $set: { dirty: true } });

    const found = await collection.distinct(ID_FIELD[kind], filter);

    return {
        marked: result.matchedCount,
        // Records with no stored translation are translated by the next run anyway
        untranslated: ids.filter((id) => !found.includes(id)),
    };
}
