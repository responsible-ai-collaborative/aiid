import { GraphQLBoolean, GraphQLFieldConfigMap, GraphQLFloat, GraphQLInt, GraphQLList, GraphQLNonNull, GraphQLString } from "graphql";
import { GraphQLDateTime } from "graphql-scalars";
import { Context } from "../interfaces";
import { isRole } from "../rules";
import {
    EditorActionResultType,
    EditorActivityType,
    EditorAuditLogType,
    EditorChangeType,
    EditorDuplicateCandidatesType,
    EditorFlaggedContentType,
    EditorGenerativeCoversType,
    EditorIncidentOperationType,
    EditorIncompleteIncidentsType,
    EditorIncompleteReportsType,
    EditorIntegrityCheckType,
    EditorMergePreviewType,
    EditorMostEditedRecordType,
    EditorRepairResultType,
    EditorRetranslationResultType,
    EditorReviewInboxType,
    EditorReportMergePreviewType,
    EditorSiteBuildStatusType,
    EditorSiteChangesType,
    EditorSubmitterStatsType,
    EditorTranslationQueueType,
    EditorTranslationStatusType,
} from "../types/editorConsole";
import { findIncompleteIncidents, findIncompleteReports } from "../editorConsole/records";
import { findIntegrityIssues, repairIntegrityIssue } from "../editorConsole/integrity";
import { dismissDuplicateCandidate, findDuplicateCandidates } from "../editorConsole/duplicates";
import { listIncidentOperations, mergeIncidents, previewMerge, splitIncident, undoIncidentOperation } from "../editorConsole/mergeSplit";
import { findEditorActivity, findEditorChanges, findMostEditedRecords, findSiteChanges } from "../editorConsole/activity";
import { findSubmitterQuality, rejectPendingSubmissions, setSubmitterMark } from "../editorConsole/submitters";
import { getSiteBuildStatus, triggerSiteBuild } from "../editorConsole/siteBuild";
import { clearReportFlag, findFlaggedContent, resolveSimilarityFlag } from "../editorConsole/flagged";
import { mergeReports, previewReportMerge } from "../editorConsole/reportMerge";
import { findGenerativeCovers, removeGenerativeCover, useGenerativeCover } from "../editorConsole/generativeCovers";
import { findAuditLog } from "../editorConsole/auditLog";
import { findReviewInbox } from "../editorConsole/reviewInbox";
import { findTranslationQueue, findTranslationStatus, queueRetranslation } from "../editorConsole/translations";

/**
 * The editor console (`/apps/editor`): insights and actions across the collections, for
 * incident editors. Everything here is computed on request from the API; none of it goes into
 * the site's static page data.
 */

const window = {
    from: { type: new GraphQLNonNull(GraphQLDateTime) },
    to: { type: new GraphQLNonNull(GraphQLDateTime) },
};

const paging = {
    skip: { type: GraphQLInt },
    limit: { type: GraphQLInt },
};

const sorting = {
    sort: { type: GraphQLString },
    desc: { type: GraphQLBoolean },
};

export const queryFields: GraphQLFieldConfigMap<any, Context> = {

    editorReviewInbox: {
        type: new GraphQLNonNull(EditorReviewInboxType),
        resolve: (_source, _args, context) => findReviewInbox(context),
    },

    editorAuditLog: {
        type: new GraphQLNonNull(EditorAuditLogType),
        args: {
            collection: { type: GraphQLString },
            operation: { type: GraphQLString },
            editor: { type: GraphQLString },
            id: { type: GraphQLString },
            mutation: { type: GraphQLString },
            batch: { type: GraphQLString },
            from: { type: GraphQLDateTime },
            to: { type: GraphQLDateTime },
            ...paging,
        },
        resolve: (_source, args, context) => findAuditLog(context, args),
    },

    editorTranslationStatus: {
        type: new GraphQLNonNull(EditorTranslationStatusType),
        resolve: (_source, _args, context) => findTranslationStatus(context),
    },

    editorTranslationQueue: {
        type: new GraphQLNonNull(EditorTranslationQueueType),
        args: { kind: { type: new GraphQLNonNull(GraphQLString) }, language: { type: new GraphQLNonNull(GraphQLString) }, ...paging },
        resolve: (_source, args, context) => findTranslationQueue(context, args),
    },

    editorIncompleteIncidents: {
        type: new GraphQLNonNull(EditorIncompleteIncidentsType),
        args: { gaps: { type: new GraphQLList(new GraphQLNonNull(GraphQLString)) }, ...paging, ...sorting },
        resolve: (_source, args, context) => findIncompleteIncidents(context.client, args),
    },

    editorIncompleteReports: {
        type: new GraphQLNonNull(EditorIncompleteReportsType),
        args: { gaps: { type: new GraphQLList(new GraphQLNonNull(GraphQLString)) }, ...paging, ...sorting },
        resolve: (_source, args, context) => findIncompleteReports(context.client, args),
    },

    editorIntegrityChecks: {
        type: new GraphQLNonNull(new GraphQLList(new GraphQLNonNull(EditorIntegrityCheckType))),
        resolve: (_source, _args, context) => findIntegrityIssues(context),
    },

    editorDuplicateCandidates: {
        type: new GraphQLNonNull(EditorDuplicateCandidatesType),
        args: { kind: { type: new GraphQLNonNull(GraphQLString) }, threshold: { type: GraphQLFloat }, ...paging },
        resolve: (_source, args, context) => findDuplicateCandidates(context, args),
    },

    editorMergePreview: {
        type: new GraphQLNonNull(EditorMergePreviewType),
        args: {
            duplicate_incident_id: { type: new GraphQLNonNull(GraphQLInt) },
            true_incident_id: { type: new GraphQLNonNull(GraphQLInt) },
        },
        resolve: (_source, args, context) => previewMerge(context, args),
    },

    editorIncidentOperations: {
        type: new GraphQLNonNull(new GraphQLList(new GraphQLNonNull(EditorIncidentOperationType))),
        args: { limit: { type: GraphQLInt } },
        resolve: (_source, args, context) => listIncidentOperations(context, args),
    },

    editorActivity: {
        type: new GraphQLNonNull(new GraphQLList(new GraphQLNonNull(EditorActivityType))),
        args: window,
        resolve: (_source, args, context) => findEditorActivity(context.client, args),
    },

    editorChanges: {
        type: new GraphQLNonNull(new GraphQLList(new GraphQLNonNull(EditorChangeType))),
        args: { userId: { type: new GraphQLNonNull(GraphQLString) }, ...window, limit: { type: GraphQLInt } },
        resolve: (_source, args, context) => findEditorChanges(context.client, args),
    },

    editorMostEditedRecords: {
        type: new GraphQLNonNull(new GraphQLList(new GraphQLNonNull(EditorMostEditedRecordType))),
        args: { ...window, limit: { type: GraphQLInt } },
        resolve: (_source, args, context) => findMostEditedRecords(context.client, args),
    },

    editorSubmitterQuality: {
        type: new GraphQLNonNull(new GraphQLList(new GraphQLNonNull(EditorSubmitterStatsType))),
        args: window,
        resolve: (_source, args, context) => findSubmitterQuality(context, args),
    },

    editorSiteChanges: {
        type: new GraphQLNonNull(EditorSiteChangesType),
        args: { since: { type: new GraphQLNonNull(GraphQLDateTime) } },
        resolve: (_source, args, context) => findSiteChanges(context.client, args),
    },

    editorSiteBuildStatus: {
        type: new GraphQLNonNull(EditorSiteBuildStatusType),
        resolve: () => getSiteBuildStatus(),
    },

    editorFlaggedContent: {
        type: new GraphQLNonNull(EditorFlaggedContentType),
        resolve: (_source, _args, context) => findFlaggedContent(context),
    },

    editorReportMergePreview: {
        type: new GraphQLNonNull(EditorReportMergePreviewType),
        args: {
            report_number: { type: new GraphQLNonNull(GraphQLInt) },
            other_report_number: { type: new GraphQLNonNull(GraphQLInt) },
        },
        resolve: (_source, args, context) => previewReportMerge(context, args),
    },

    editorGenerativeCovers: {
        type: new GraphQLNonNull(EditorGenerativeCoversType),
        args: { fresh: { type: GraphQLBoolean } },
        resolve: (_source, args, context) => findGenerativeCovers(context, args),
    },
};

export const mutationFields: GraphQLFieldConfigMap<any, Context> = {

    editorQueueRetranslation: {
        type: new GraphQLNonNull(EditorRetranslationResultType),
        args: {
            kind: { type: new GraphQLNonNull(GraphQLString) },
            ids: { type: new GraphQLNonNull(new GraphQLList(new GraphQLNonNull(GraphQLInt))) },
            languages: { type: new GraphQLNonNull(new GraphQLList(new GraphQLNonNull(GraphQLString))) },
        },
        resolve: (_source, args, context) => queueRetranslation(context, args),
    },

    editorRepairIntegrityIssue: {
        type: new GraphQLNonNull(EditorRepairResultType),
        args: {
            check: { type: new GraphQLNonNull(GraphQLString) },
            key: { type: new GraphQLNonNull(GraphQLString) },
            action: { type: GraphQLString },
        },
        resolve: (_source, args, context) => repairIntegrityIssue(context, args),
    },

    editorDismissDuplicateCandidate: {
        type: new GraphQLNonNull(EditorActionResultType),
        args: {
            kind: { type: new GraphQLNonNull(GraphQLString) },
            a: { type: new GraphQLNonNull(GraphQLInt) },
            b: { type: new GraphQLNonNull(GraphQLInt) },
        },
        resolve: (_source, args, context) => dismissDuplicateCandidate(context, args),
    },

    editorMergeIncidents: {
        type: new GraphQLNonNull(EditorActionResultType),
        args: {
            duplicate_incident_id: { type: new GraphQLNonNull(GraphQLInt) },
            true_incident_id: { type: new GraphQLNonNull(GraphQLInt) },
            combine_entities: { type: GraphQLBoolean },
        },
        resolve: (_source, args, context) => mergeIncidents(context, args),
    },

    editorSplitIncident: {
        type: new GraphQLNonNull(EditorActionResultType),
        args: {
            incident_id: { type: new GraphQLNonNull(GraphQLInt) },
            report_numbers: { type: new GraphQLNonNull(new GraphQLList(new GraphQLNonNull(GraphQLInt))) },
            title: { type: new GraphQLNonNull(GraphQLString) },
            description: { type: GraphQLString },
            date: { type: GraphQLString },
        },
        resolve: (_source, args, context) => splitIncident(context, args),
    },

    editorUndoIncidentOperation: {
        type: new GraphQLNonNull(EditorActionResultType),
        args: { operation_id: { type: new GraphQLNonNull(GraphQLString) } },
        resolve: (_source, args, context) => undoIncidentOperation(context, args),
    },

    editorSetSubmitterMark: {
        type: new GraphQLNonNull(EditorActionResultType),
        args: {
            key_type: { type: new GraphQLNonNull(GraphQLString) },
            key: { type: new GraphQLNonNull(GraphQLString) },
            mark: { type: GraphQLString },
        },
        resolve: (_source, args, context) => setSubmitterMark(context, args),
    },

    editorRejectPendingSubmissions: {
        type: new GraphQLNonNull(EditorActionResultType),
        args: {
            key_type: { type: new GraphQLNonNull(GraphQLString) },
            key: { type: new GraphQLNonNull(GraphQLString) },
            reason: { type: new GraphQLNonNull(GraphQLString) },
        },
        resolve: (_source, args, context) => rejectPendingSubmissions(context, args),
    },

    editorTriggerSiteBuild: {
        type: new GraphQLNonNull(EditorActionResultType),
        args: { environment: { type: new GraphQLNonNull(GraphQLString) } },
        resolve: (_source, args) => triggerSiteBuild(args),
    },

    editorClearReportFlag: {
        type: new GraphQLNonNull(EditorActionResultType),
        args: { report_number: { type: new GraphQLNonNull(GraphQLInt) } },
        resolve: (_source, args, context) => clearReportFlag(context, args),
    },

    editorResolveSimilarityFlag: {
        type: new GraphQLNonNull(EditorActionResultType),
        args: {
            incident_id: { type: new GraphQLNonNull(GraphQLInt) },
            other_incident_id: { type: new GraphQLNonNull(GraphQLInt) },
            dissimilar: { type: new GraphQLNonNull(GraphQLBoolean) },
        },
        resolve: (_source, args, context) => resolveSimilarityFlag(context, args),
    },

    editorMergeReports: {
        type: new GraphQLNonNull(EditorActionResultType),
        args: {
            keep_report_number: { type: new GraphQLNonNull(GraphQLInt) },
            discard_report_number: { type: new GraphQLNonNull(GraphQLInt) },
            take_from_discarded: { type: new GraphQLNonNull(new GraphQLList(new GraphQLNonNull(GraphQLString))) },
        },
        resolve: (_source, args, context) => mergeReports(context, args),
    },

    editorUseGenerativeCover: {
        type: new GraphQLNonNull(EditorActionResultType),
        args: { incident_id: { type: new GraphQLNonNull(GraphQLInt) } },
        resolve: (_source, args, context) => useGenerativeCover(context, args),
    },

    editorRemoveGenerativeCover: {
        type: new GraphQLNonNull(EditorActionResultType),
        args: { incident_id: { type: new GraphQLNonNull(GraphQLInt) } },
        resolve: (_source, args, context) => removeGenerativeCover(context, args),
    },
};

const editor = isRole('incident_editor');

export const permissions = {
    Query: Object.fromEntries(Object.keys(queryFields).map((name) => [name, editor])),
    Mutation: Object.fromEntries(Object.keys(mutationFields).map((name) => [name, editor])),
};
