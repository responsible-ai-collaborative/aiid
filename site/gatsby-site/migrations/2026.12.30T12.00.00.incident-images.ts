import { MongoClient } from 'mongodb';
import { fillMissingIncidentImages } from '../server/incidentImage';

/**
 * Gives every incident its own image (`image_url` and `cloudinary_id`), the image of its earliest
 * published report that has a real one. Incidents whose reports have no image are left without.
 * SEE: server/incidentImage.ts
 *
 * Idempotent: an incident that already has an image keeps it. `down` removes the fields from every
 * incident, including images editors set since (such as generative covers).
 */

export const up = async ({ context: { client } }: { context: { client: MongoClient } }) => {
  const filled = await fillMissingIncidentImages(client, {});

  console.log(`Gave ${filled.length} incidents an image from their reports.`);
};

export const down = async ({ context: { client } }: { context: { client: MongoClient } }) => {
  const result = await client
    .db('aiidprod')
    .collection('incidents')
    .updateMany(
      { $or: [{ image_url: { $exists: true } }, { cloudinary_id: { $exists: true } }] },
      { $unset: { image_url: '', cloudinary_id: '' } }
    );

  console.log(`Removed the image of ${result.modifiedCount} incidents.`);
};
