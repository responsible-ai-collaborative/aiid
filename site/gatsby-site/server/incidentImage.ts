import { MongoClient } from "mongodb";

/**
 * An incident's own image (`image_url` and `cloudinary_id` on the incident record).
 *
 * Incidents used to have no image of their own: each page picked one of the incident's report
 * images by its own rule. The incident record now keeps one, chosen by `pickIncidentImage` from
 * its reports, or set by an editor (for example a generative cover, SEE:
 * server/editorConsole/generativeCovers.ts). It is filled in whenever an incident without one gets
 * a report with an image, and never replaced automatically.
 *
 * The rules here match the generative covers job, which decides what still needs a cover.
 * SEE: https://github.com/responsible-ai-collaborative/generative-covers (generative_covers/aiid.py)
 */

/** Any record with image fields: a report, an incident or a Mongo document of either. */
export type ImageFields = { image_url?: string | null, cloudinary_id?: string | null, [field: string]: any };

/** A real image: set, and not the site's placeholder. */
export const isRealImage = (value: unknown) =>
    typeof value === 'string' && value.trim() !== '' && !value.toLowerCase().includes('placeholder');

/** A Cloudinary ID made from an empty address is just the `reports/` prefix. */
const isRealCloudinaryId = (value: unknown) =>
    isRealImage(value) && (value as string).trim().replace(/^reports\//, '') !== '';

export const hasImage = (record: ImageFields | null | undefined) =>
    !!record && (isRealCloudinaryId(record.cloudinary_id) || isRealImage(record.image_url));

/**
 * The Cloudinary ID the site uses for an image address: Cloudinary fetches anything under
 * `reports/` from the address that follows. SEE: getCloudinaryPublicID in src/utils/cloudinary.js
 */
export const cloudinaryIdFor = (url: string) => 'reports/' + url.trim().replace(/^https?:\/\//, '');

/** A record's image as the fields to store on an incident, or null without a real image. */
export const imageFieldsOf = (record: ImageFields) => {

    if (!hasImage(record)) return null;

    const image_url = isRealImage(record.image_url) ? record.image_url!.trim() : null;

    const cloudinary_id = isRealCloudinaryId(record.cloudinary_id) ? record.cloudinary_id!.trim() : cloudinaryIdFor(image_url!);

    return { image_url, cloudinary_id };
}

type ReportImage = ImageFields & { report_number: number, epoch_date_published?: number | null };

/** The incident's image from its reports: the earliest published report with a real image. */
export const pickIncidentImage = (reports: ReportImage[]) => {

    const withImages = reports.filter(hasImage).sort((a, b) =>
        (a.epoch_date_published ?? Infinity) - (b.epoch_date_published ?? Infinity) || a.report_number - b.report_number
    );

    return withImages.length ? imageFieldsOf(withImages[0]) : null;
}

const MISSING_IMAGE = {
    $nor: [
        { cloudinary_id: { $regex: /\S/ } },
        { image_url: { $regex: /\S/ } },
    ],
};

/**
 * Gives each incident matching `filter` that has no image the image of its reports, if they have
 * one. Returns the ids of the incidents that got an image.
 */
export const fillMissingIncidentImages = async (client: MongoClient, filter: Record<string, unknown>) => {

    const incidents = client.db('aiidprod').collection('incidents');

    const reports = client.db('aiidprod').collection('reports');

    const candidates = (await incidents.find(
        { $and: [filter, MISSING_IMAGE] },
        { projection: { _id: 0, incident_id: 1, reports: 1, image_url: 1, cloudinary_id: 1 } }
    ).toArray()).filter((incident) => !hasImage(incident));

    const filled: number[] = [];

    for (const incident of candidates) {

        const found = await reports.find(
            { report_number: { $in: incident.reports || [] } },
            { projection: { _id: 0, report_number: 1, image_url: 1, cloudinary_id: 1, epoch_date_published: 1 } }
        ).toArray();

        const image = pickIncidentImage(found as unknown as ReportImage[]);

        if (image) {

            await incidents.updateOne({ incident_id: incident.incident_id, ...MISSING_IMAGE }, { $set: image });

            filled.push(incident.incident_id);
        }
    }

    return filled;
}
