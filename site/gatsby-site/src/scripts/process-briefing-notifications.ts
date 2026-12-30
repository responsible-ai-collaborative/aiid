import { MongoClient } from "mongodb";
import config from "../../server/config";
import { Context, DBEntity, DBIncident, DBNotification, DBReport, DBSubscription } from "../../server/interfaces";
import { sendBulkEmails, SendBulkEmailParams } from "../../server/emails";
import * as prismic from '@prismicio/client';
import { UserCacheManager } from "../../server/fields/userCacheManager";
import { handleNotificationError, markNotificationsAsProcessed } from '../utils/notificationUtils';
import { Collection } from "mongodb";
import { isNotifiableIssueReport } from "../../server/fields/common";
import { isRealImage } from "../../server/incidentImage";

const ISSUE_REPORT_DESCRIPTION_MAX_LENGTH = 500;

// "YYYY-MM-DD", whether the stored value is a Date or an ISO string.
const toDateString = (value: unknown): string => {
  const date = new Date(value as string | Date);
  return isNaN(date.getTime()) ? '' : date.toISOString().split('T')[0];
};

async function notificationsToBriefingIncidents(context: Context) {
  let result = 0;
  const notificationsCollection: Collection<DBNotification> = context.client.db('customData').collection("notifications");
  const subscriptionsCollection = context.client.db('customData').collection("subscriptions");
  const entitiesCollection = context.client.db('aiidprod').collection<DBEntity>("entities");
  const incidentsCollection = context.client.db('aiidprod').collection<DBIncident>("incidents");
  const reportsCollection = context.client.db('aiidprod').collection<DBReport>("reports");

  const pendingBriefingNotificationsToNewIncidents = await notificationsCollection.find({
    processed: false,
    type: 'ai-briefing'
  }).toArray();

  // Get briefing subscribers
  const briefingSubscribers = await subscriptionsCollection.find<DBSubscription>({ type: 'ai-briefing' }).toArray();

  if (briefingSubscribers.length === 0) {
    console.log("No briefing subscribers found.");
    return 0;
  }

  const allEntities = await entitiesCollection.find({}).toArray();

  const userIds = briefingSubscribers.map(s => s.userId);

  const uniqueUserIds: string[] = [...new Set(userIds)]!;

  const userCacheManager = new UserCacheManager();

  const recipients = await userCacheManager.getAndCacheRecipients(uniqueUserIds, context);

  const incidentIds = pendingBriefingNotificationsToNewIncidents
    .map(n => n.incident_id)
    .filter((id): id is number => id !== undefined && id !== null); // Filter out undefined values

  // Briefing notifications without an incident are for issue reports published since the last
  // briefing (SEE: createNotificationsOnNewIssueReport), so each one appears in a single briefing.
  const issueReportNumbers = [...new Set(
    pendingBriefingNotificationsToNewIncidents
      .filter(n => typeof n.incident_id !== 'number')
      .map(n => n.report_number)
      .filter((n): n is number => typeof n === 'number')
  )];

  await markNotificationsAsProcessed(notificationsCollection, pendingBriefingNotificationsToNewIncidents);

  const incidents = await incidentsCollection.find({ incident_id: { $in: incidentIds } }).toArray();

  // Find first report for each incident
  const firstReports = await Promise.all(incidents.map(async (incident) => {
    if (incident.reports && incident.reports.length > 0) {
      const firstReportNumber = incident.reports[0];
      const report = await reportsCollection.findOne({ report_number: firstReportNumber });

      if (!report) {
        console.log(`No report found for incident ${incident.incident_id} with report number ${firstReportNumber}`);
        return null;
      }

      return {
        incident_id: incident.incident_id,
        report_number: report?.report_number,
        image_url: report?.image_url
      };
    }
    return null; // Return null or handle the case where there are no reports
  }).filter(report => report !== null)); // Filter out null values

  const incidentList = incidents.map(i => {
    const developers = buildEntityList(allEntities, i['Alleged developer of AI system']);
    const deployers = buildEntityList(allEntities, i['Alleged deployer of AI system']);
    const entitiesHarmed = buildEntityList(allEntities, i['Alleged harmed or nearly harmed parties']);
    const implicatedSystems = buildEntityList(allEntities, i.implicated_systems);
    const firstReport = firstReports.find(r => r && r.incident_id === i.incident_id);
    if (!firstReport) {
      console.log(`No report found for incident ${i.incident_id}`);
      return null;
    }

    // The incident's own image first. SEE: server/incidentImage.ts
    const reportImageUrl = isRealImage(i.image_url) ? i.image_url : firstReport?.image_url;
    return {
      id: i.incident_id,
      title: i.title,
      url: `${config.SITE_URL}/cite/${i.incident_id}`,
      date: i.date,
      description: i.description ?? '',
      developers,
      deployers,
      entitiesHarmed,
      implicatedSystems,
      reportImageUrl
    }
  }).filter(incident => incident !== null);

  // A report deleted, made quiet, or linked to an incident since it was published is left out.
  const issueReports = issueReportNumbers.length > 0
    ? await reportsCollection.find({ report_number: { $in: issueReportNumbers } }).sort({ report_number: 1 }).toArray()
    : [];

  const issueReportList = issueReports.filter(isNotifiableIssueReport).map(r => {
    const text = r.description || r.plain_text || '';
    return {
      id: r.report_number,
      title: r.title,
      url: `${config.SITE_URL}/reports/${r.report_number}`,
      date: toDateString(r.date_published),
      source: r.source_domain ?? '',
      description: text.length > ISSUE_REPORT_DESCRIPTION_MAX_LENGTH
        ? `${text.slice(0, ISSUE_REPORT_DESCRIPTION_MAX_LENGTH).trimEnd()}…`
        : text,
      reportImageUrl: r.image_url,
    };
  });

  // Initialize the Prismic client
  const prismicClient = await prismic.createClient(config.GATSBY_PRISMIC_REPO_NAME, {
    accessToken: config.PRISMIC_ACCESS_TOKEN,
  });

  const now = new Date();
  const lastWeek = new Date(now);
  lastWeek.setUTCDate(now.getUTCDate() - 7); // Move to 7 days ago
  lastWeek.setUTCHours(15, 0, 0, 0); // Set to start of the day

  const newIncidentIds = incidentList.map(i => i.id);

  const updatedIncidentsRaw = await incidentsCollection.find({
    date_modified: { $gte: lastWeek },
    incident_id: { $nin: newIncidentIds },
  }).sort({ date_modified: -1 }).limit(15).toArray();

  const updatedIncidents = updatedIncidentsRaw.map(i => ({
    id: i.incident_id,
    title: i.title,
    url: `${config.SITE_URL}/cite/${i.incident_id}`,
    date_modified: i.date_modified instanceof Date ? i.date_modified.toISOString().split('T')[0] : i.date_modified,
  }));

  const lastWeekDate = lastWeek.toISOString().split('T')[0]; // 'YYYY-MM-DD'
  const nowDate = now.toISOString().split('T')[0]; // 'YYYY-MM-DD'
  const lastWeekISOString = lastWeek.toISOString().split('.')[0] + 'Z';
  const nowISOString = now.toISOString().split('.')[0] + 'Z';

  let newBlogPosts: any[] = [];

  try {
    const response = await prismicClient.getAllByType('blog', {
      orderings: {
        field: "my.blog.date",
        direction: "desc"
      },
      filters: [
        prismic.filter.dateAfter('my.blog.date', lastWeekDate),
        prismic.filter.dateBefore('my.blog.date', nowDate),
        prismic.filter.at('my.blog.language', 'en')
      ]
    });

    newBlogPosts = response.map((blogPost: any) => ({
      url: `${config.SITE_URL}/journal/${blogPost.data.slug}`,
      title: blogPost.data.title[0]?.text ?? '',
      description: blogPost.data.metadescription ?? '',
      date: blogPost.data.date,
      image: blogPost.data.image.url ?? '',
      author: blogPost.data.author ?? ''
    }));
  } catch (error: any) {
    console.error('Error fetching newBlogPosts:', JSON.stringify(error), JSON.stringify(error.message));
    newBlogPosts = [];
  }

  let updates: any[] = [];

  try {
    const [withEn, withoutLang] = await Promise.all([
      prismicClient.getAllByType("update", {
        filters: [
          prismic.filter.at("my.update.language", "en"),
          prismic.filter.dateAfter("document.first_publication_date", lastWeekISOString),
          prismic.filter.dateBefore("document.first_publication_date", nowISOString),
        ],
        orderings: { field: "document.first_publication_date" },
      }),
      prismicClient.getAllByType("update", {
        filters: [
          prismic.filter.dateAfter("document.first_publication_date", lastWeekISOString),
          prismic.filter.dateBefore("document.first_publication_date", nowISOString),
        ],
        orderings: { field: "document.first_publication_date" },
      }),
    ]);

    // Manually filter out updates that have the 'my.update.language' field
    const withoutLangFiltered = withoutLang.filter((update: any) => !update.data.language);

    const response = [...withEn, ...withoutLangFiltered];

    updates = response.map((update: any) => ({
      title: update.data.title,
      description: convertRichTextToHTML(update.data.text),
    }));

  } catch (error) {
    // NOTE:
    // When querying a field like 'my.update.language' using prismic.filter.missing() or prismic.filter.at() (etc), 
    // Prismic throws an "unexpected field" API error **if there are no published documents**
    // of the requested custom type ('update' in this case).
    //
    // This error is misleading — it's not caused by a typo or incorrect query,
    // but by the fact that Prismic has no indexed documents of that type,
    // so it doesn't recognize the custom type fields yet.
    //
    // See: https://community.prismic.io/t/error-when-there-is-no-document-published-for-particular-custom-type/10803/2

    console.error('Error fetching updates:', JSON.stringify(error));
    updates = [];
  }

  const hasContentToSend = incidentList.length > 0 || issueReportList.length > 0 || updatedIncidents.length > 0 || newBlogPosts.length > 0 || updates.length > 0;
  const shouldSendEmail = recipients.length > 0 && hasContentToSend;

  if (shouldSendEmail) {
    result = recipients.length;
  }

  console.log(`Found ${incidentList.length} incidents, ${issueReportList.length} issue reports, ${updatedIncidents.length} recently updated incidents, ${newBlogPosts.length} new blog posts, and ${updates.length} updates to send to ${recipients.length} users found between ${lastWeekDate} - ${nowDate}`);

  try {
    if (shouldSendEmail) {
      const sendEmailParams: SendBulkEmailParams = {
        recipients,
        subject: "Your AI Incident Briefing",
        dynamicData: {
          newIncidents: incidentList,
          newIssueReports: issueReportList,
          updatedIncidents: updatedIncidents,
          newBlogPosts: newBlogPosts,
          updates: updates
        },
        templateId: "AIIncidentBriefing"
      };

      await sendBulkEmails(sendEmailParams);
    }
  } catch (error: any) {
    await handleNotificationError(
      error,
      notificationsCollection,
      pendingBriefingNotificationsToNewIncidents,
      "[Process Briefing Notifications: AI Incident Briefing]"
    );
  }

  // Reached only when the send was skipped, or when sendBulkEmails resolved — a send
  // failure rethrows in handleNotificationError above. MailerSend's bulk endpoint only
  // acknowledges receipt (HTTP 202), so report a hand-off, not a confirmed delivery.
  if (shouldSendEmail) {
    console.log(`AI Incident Briefing: submitted ${recipients.length} email(s) to MailerSend (delivery not confirmed by this run).`);
  } else {
    console.log(`AI Incident Briefing: nothing sent (recipients: ${recipients.length}, content to send: ${hasContentToSend}).`);
  }

  return result;
}

export const processBriefingNotifications = async () => {
  const userCacheManager = new UserCacheManager();

  userCacheManager.clearUsersCache();

  const client = new MongoClient(config.API_MONGODB_CONNECTION_STRING);

  const context: Context = { client, user: null, req: {} as any };

  const result = await notificationsToBriefingIncidents(context);

  console.log(`Processed ${result} notifications.`);

  return result;
};

const buildEntityList = (allEntities: any, entityIds: any) => {
  const entityNames = entityIds.map((entityId: string) => {
    const entity = allEntities.find((entity: any) => entity.entity_id === entityId);
    return entity ? `<a href="${config.SITE_URL}/entities/${entity.entity_id}">${entity.name}</a>` : '';
  });

  if (entityNames.length < 3) { return entityNames.join(' and '); }

  return `${entityNames.slice(0, - 1).join(', ')}, and ${entityNames[entityNames.length - 1]}`;
}

export const run = async () => {
  try {
    await processBriefingNotifications();
    console.log("Process Briefing Notifications: Completed.");
    process.exit(0);
  } catch (error: any) {
    console.error(error);
    process.exit(1);
  }
};

if (require.main === module) {
  run();
}

function convertRichTextToHTML(richText: any[]): string {
  let html = '';
  let charCount = 0;

  for (const block of richText) {
    if (charCount >= 500) break;

    let content = block.text;
    if (charCount + content.length > 500) {
      content = content.substring(0, 500 - charCount);
    }

    switch (block.type) {
      case 'heading1':
        html += `<h1>${content}</h1>`;
        break;
      case 'paragraph':
        html += `<p>${content}</p>`;
        break;
      // Add more cases as needed for other types
      default:
        html += `<p>${content}</p>`;
    }

    charCount += content.length;
  }

  return html;
}