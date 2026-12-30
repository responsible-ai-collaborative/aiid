import { Context } from "../interfaces";
import { incidentEmbedding, logIncidentHistory } from "../fields/common";
import { db } from "./common";

/** Saving incidents changed by the editor console's merges. SEE: mergeSplit.ts, reportMerge.ts */

export const embeddingFor = async (context: Context, report_numbers: number[]) => {

    const reports = await db(context.client).reports.find({ report_number: { $in: report_numbers } }).toArray();

    return incidentEmbedding(reports);
}

/** Saves an incident's new state with a fresh embedding and history entry. */
export const saveIncident = async (context: Context, incident_id: number, $set: Record<string, unknown>) => {

    const incidents = db(context.client).incidents;

    const embedding = $set.reports ? await embeddingFor(context, $set.reports as number[]) : undefined;

    const update: Record<string, unknown> = { $set: { ...$set, date_modified: new Date() } };

    if (embedding) (update.$set as Record<string, unknown>).embedding = embedding;

    if (embedding === null) update.$unset = { embedding: '' };

    await incidents.updateOne({ incident_id }, update);

    const updated = (await incidents.findOne({ incident_id }))!;

    await logIncidentHistory(updated, context);

    return updated;
}

/** Recomputes an incident's embedding from its reports, without a history entry: the embedding isn't shown. */
export const recomputeIncidentEmbedding = async (context: Context, incident_id: number) => {

    const incidents = db(context.client).incidents;

    const incident = await incidents.findOne({ incident_id }, { projection: { reports: 1 } });

    if (!incident) return;

    const embedding = await embeddingFor(context, incident.reports || []);

    await incidents.updateOne({ incident_id }, embedding ? { $set: { embedding } } : { $unset: { embedding: '' } });
}
