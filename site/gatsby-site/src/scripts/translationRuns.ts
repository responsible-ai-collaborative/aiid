/**
 * Each translation run, real or dry, saves a summary to `translations.runs`: what it planned to
 * translate per language, how many characters it sent, which translations failed, and why it
 * stopped if it did. The editor console's Translation status panel reads these.
 * SEE: server/editorConsole/translations.ts
 */

export const TRANSLATION_RUNS_COLLECTION = 'runs';

export interface TranslationRun {
  kind: 'reports' | 'incidents';
  started_at: Date;
  finished_at?: Date;
  dry_run: boolean;
  max_chars_per_run: number;
  /** TRANSLATE_SUBMISSION_DATE_START or TRANSLATE_INCIDENT_CREATION_DATE_START, if set */
  date_start: string | null;
  planned: { language: string; new: number; dirty: number; chars: number }[];
  planned_chars: number;
  chars_sent: number;
  failures: { id: number; language: string; message: string }[];
  error: string | null;
}

export const startRun = ({
  kind,
  dryRun,
  maxCharsPerRun,
  dateStart,
}: {
  kind: TranslationRun['kind'];
  dryRun: boolean;
  maxCharsPerRun: number;
  dateStart?: string | null;
}): TranslationRun => ({
  kind,
  started_at: new Date(),
  dry_run: dryRun,
  max_chars_per_run: maxCharsPerRun,
  date_start: dateStart || null,
  planned: [],
  planned_chars: 0,
  chars_sent: 0,
  failures: [],
  error: null,
});

export const plannedLanguages = (
  plan: { to: string; toTranslate: { dirty: boolean }[]; chars: number }[]
) =>
  plan.map(({ to, toTranslate, chars }) => {
    const dirty = toTranslate.filter((item) => item.dirty).length;

    return { language: to, new: toTranslate.length - dirty, dirty, chars };
  });

/** Saves a run's summary. A run is never failed because its summary couldn't be saved. */
export const saveRun = async (
  mongoClient: any,
  run: TranslationRun,
  {
    charsSent,
    failures,
  }: {
    charsSent: number;
    failures: {
      report_number?: number;
      incident_id?: number;
      language: string;
      message?: string;
    }[];
  },
  reporter: { warn: (message: string) => void }
) => {
  try {
    await mongoClient
      .db('translations')
      .collection(TRANSLATION_RUNS_COLLECTION)
      .insertOne({
        ...run,
        finished_at: new Date(),
        chars_sent: charsSent,
        failures: failures.slice(0, 500).map((failure) => ({
          id: (failure.report_number ?? failure.incident_id) as number,
          language: failure.language,
          message: String(failure.message ?? '').slice(0, 500),
        })),
      });
  } catch (error) {
    reporter.warn(
      `Could not save this run's summary: ${error instanceof Error ? error.message : String(error)}`
    );
  }
};
