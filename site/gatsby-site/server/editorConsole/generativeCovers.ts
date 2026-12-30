import axios from "axios";
import { Context } from "../interfaces";
import { logIncidentHistory } from "../fields/common";
import { cloudinaryIdFor, fillMissingIncidentImages, hasImage, pickIncidentImage } from "../incidentImage";
import { db } from "./common";

/**
 * Generative covers: images generated for incidents whose reports have none, published by the
 * generative covers job. SEE: https://github.com/responsible-ai-collaborative/generative-covers
 *
 * The job writes a manifest to its GitHub Pages site. The console reads it, matches each cover to
 * its incident here, and lets editors make a cover the incident's image. A cover set this way can
 * be removed again while it is still the incident's image.
 */

export const MANIFEST_URL = 'https://responsible-ai-collaborative.github.io/generative-covers/manifest.json';

/** The site's own copy is cached for 10 minutes, like GitHub Pages. */
const CACHE_MS = 10 * 60 * 1000;

type ManifestItem = {
    incident_id: number,
    url: string,
    public_id?: string,
    model?: string,
    prompt_version?: string,
    created_at?: string,
    width?: number,
    height?: number,
};

type Manifest = {
    generated_at?: string,
    cover_count?: number,
    incidents_without_report_images?: number,
    error?: string | null,
    items: ManifestItem[],
};

let cache: { at: number, manifest: Manifest } | null = null;

export const clearGenerativeCoversCache = () => {
    cache = null;
}

const loadManifest = async (fresh = false): Promise<Manifest> => {

    if (!fresh && cache && Date.now() - cache.at < CACHE_MS) return cache.manifest;

    const response = await axios.get(MANIFEST_URL, { timeout: 15000, headers: { Accept: 'application/json' } });

    const data = response.data || {};

    const manifest: Manifest = {
        generated_at: data.generated_at ?? null,
        cover_count: data.cover_count ?? null,
        incidents_without_report_images: data.incidents_without_report_images ?? null,
        error: data.error ?? null,
        items: (Array.isArray(data.items) ? data.items : [])
            .filter((item: ManifestItem) => Number.isInteger(item?.incident_id) && typeof item?.url === 'string' && /^https:\/\//.test(item.url)),
    };

    cache = { at: Date.now(), manifest };

    return manifest;
}

/** Where an incident's image comes from, as far as covers are concerned. */
const statusOf = (incident: Record<string, any> | undefined, cover: ManifestItem, reportHasImage: boolean) => {

    if (!incident) return 'missing_incident';

    if (hasImage(incident)) return incident.image_url === cover.url ? 'cover_in_use' : 'has_image';

    return reportHasImage ? 'report_image' : 'needs_image';
}

export const findGenerativeCovers = async (context: Context, args: { fresh?: boolean | null }) => {

    const manifest = await loadManifest(!!args.fresh);

    const collections = db(context.client);

    const ids = manifest.items.map((item) => item.incident_id);

    const incidents = await collections.incidents
        .find({ incident_id: { $in: ids } }, { projection: { _id: 0, incident_id: 1, title: 1, description: 1, date: 1, reports: 1, image_url: 1, cloudinary_id: 1 } })
        .toArray();

    const reportNumbers = incidents.flatMap((incident) => incident.reports || []);

    const withImages = new Set((await collections.reports
        .find({ report_number: { $in: reportNumbers } }, { projection: { _id: 0, report_number: 1, image_url: 1, cloudinary_id: 1 } })
        .toArray())
        .filter(hasImage)
        .map((report) => report.report_number as number));

    const byId = new Map(incidents.map((incident) => [incident.incident_id as number, incident]));

    const covers = manifest.items.map((item) => {

        const incident = byId.get(item.incident_id);

        const reportHasImage = !!incident && (incident.reports || []).some((number: number) => withImages.has(number));

        return {
            incident_id: item.incident_id,
            title: incident?.title ?? null,
            description: incident?.description ?? null,
            date: incident?.date ?? null,
            report_count: incident?.reports?.length ?? 0,
            cover_url: item.url,
            model: item.model ?? null,
            created_at: item.created_at ?? null,
            width: item.width ?? null,
            height: item.height ?? null,
            status: statusOf(incident, item, reportHasImage),
            image_url: incident?.image_url ?? null,
            cloudinary_id: incident?.cloudinary_id ?? null,
        };
    });

    return {
        manifest_url: MANIFEST_URL,
        generated_at: manifest.generated_at,
        error: manifest.error,
        covers: covers.sort((a, b) => b.incident_id - a.incident_id),
    };
}

const findCover = async (incident_id: number) => {

    const manifest = await loadManifest();

    let cover = manifest.items.find((item) => item.incident_id === incident_id);

    // A cover published since the copy was cached.
    if (!cover) cover = (await loadManifest(true)).items.find((item) => item.incident_id === incident_id);

    if (!cover) throw new Error(`Incident ${incident_id} has no generative cover`);

    return cover;
}

const saveImage = async (context: Context, incident_id: number, update: Record<string, unknown>) => {

    const incidents = db(context.client).incidents;

    await incidents.updateOne({ incident_id }, { ...update, $set: { ...((update.$set as object) || {}), date_modified: new Date() } });

    const updated = await incidents.findOne({ incident_id });

    if (updated) await logIncidentHistory(updated as any, context);

    return updated;
}

/**
 * Makes an incident's generative cover its image. Refused when the incident or one of its reports
 * has an image: the incident then takes its report's image, as it would have when the report was saved.
 */
export const useGenerativeCover = async (context: Context, args: { incident_id: number }) => {

    const cover = await findCover(args.incident_id);

    const incident = await db(context.client).incidents.findOne({ incident_id: args.incident_id }, { projection: { image_url: 1, cloudinary_id: 1 } });

    if (!incident) throw new Error(`Incident ${args.incident_id} not found`);

    if (hasImage(incident)) return { ok: true, message: incident.image_url === cover.url ? 'already_in_use' : 'has_image', incident_id: args.incident_id };

    if ((await fillMissingIncidentImages(context.client, { incident_id: args.incident_id })).length) {

        return { ok: true, message: 'has_image', incident_id: args.incident_id };
    }

    await saveImage(context, args.incident_id, { $set: { image_url: cover.url, cloudinary_id: cloudinaryIdFor(cover.url) } });

    return { ok: true, message: null, incident_id: args.incident_id };
}

/**
 * Takes an incident's generative cover off it. The incident then takes the image of its reports,
 * if one has an image since.
 */
export const removeGenerativeCover = async (context: Context, args: { incident_id: number }) => {

    const cover = await findCover(args.incident_id);

    const incidents = db(context.client).incidents;

    const incident = await incidents.findOne({ incident_id: args.incident_id }, { projection: { image_url: 1, reports: 1 } });

    if (!incident) throw new Error(`Incident ${args.incident_id} not found`);

    if (incident.image_url !== cover.url) return { ok: true, message: 'not_in_use', incident_id: args.incident_id };

    const reports = await db(context.client).reports
        .find({ report_number: { $in: incident.reports || [] } }, { projection: { _id: 0, report_number: 1, image_url: 1, cloudinary_id: 1, epoch_date_published: 1 } })
        .toArray();

    const fromReports = pickIncidentImage(reports as any);

    await saveImage(context, args.incident_id, fromReports
        ? { $set: { image_url: fromReports.image_url, cloudinary_id: fromReports.cloudinary_id } }
        : { $unset: { image_url: '', cloudinary_id: '' } });

    return { ok: true, message: null, incident_id: args.incident_id };
}
