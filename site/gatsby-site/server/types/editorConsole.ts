import { GraphQLBoolean, GraphQLFloat, GraphQLInt, GraphQLList, GraphQLNonNull, GraphQLNullableType, GraphQLObjectType, GraphQLString } from "graphql";
import { GraphQLDateTime } from "graphql-scalars";

/** Types for the editor console. SEE: server/fields/editorConsole.ts */

const nonNull = <T extends GraphQLNullableType>(type: T) => new GraphQLNonNull(type);

const list = <T extends GraphQLNullableType>(type: T) => new GraphQLNonNull(new GraphQLList(new GraphQLNonNull(type)));

export const EditorGapCountType = new GraphQLObjectType({
    name: 'EditorGapCount',
    fields: {
        gap: { type: nonNull(GraphQLString) },
        count: { type: nonNull(GraphQLInt) },
    },
});

export const EditorIncompleteIncidentsType = new GraphQLObjectType({
    name: 'EditorIncompleteIncidents',
    fields: {
        total: { type: nonNull(GraphQLInt) },
        counts: { type: list(EditorGapCountType) },
        incidents: {
            type: list(new GraphQLObjectType({
                name: 'EditorIncompleteIncident',
                fields: {
                    incident_id: { type: nonNull(GraphQLInt) },
                    title: { type: GraphQLString },
                    date: { type: GraphQLString },
                    report_count: { type: nonNull(GraphQLInt) },
                    gaps: { type: list(GraphQLString) },
                },
            })),
        },
    },
});

export const EditorIncompleteReportsType = new GraphQLObjectType({
    name: 'EditorIncompleteReports',
    fields: {
        total: { type: nonNull(GraphQLInt) },
        counts: { type: list(EditorGapCountType) },
        reports: {
            type: list(new GraphQLObjectType({
                name: 'EditorIncompleteReport',
                fields: {
                    report_number: { type: nonNull(GraphQLInt) },
                    title: { type: GraphQLString },
                    url: { type: GraphQLString },
                    incident_ids: { type: list(GraphQLInt) },
                    gaps: { type: list(GraphQLString) },
                },
            })),
        },
    },
});

export const EditorIntegrityCheckType = new GraphQLObjectType({
    name: 'EditorIntegrityCheck',
    fields: {
        check: { type: nonNull(GraphQLString) },
        count: { type: nonNull(GraphQLInt) },
        repair_all: { type: nonNull(GraphQLBoolean) },
        items: {
            type: list(new GraphQLObjectType({
                name: 'EditorIntegrityItem',
                fields: {
                    key: { type: nonNull(GraphQLString) },
                    detail: { type: GraphQLString },
                    incident_id: { type: GraphQLInt },
                    incident_ids: { type: new GraphQLList(new GraphQLNonNull(GraphQLInt)) },
                    report_number: { type: GraphQLInt },
                    report_numbers: { type: new GraphQLList(new GraphQLNonNull(GraphQLInt)) },
                    entity_id: { type: GraphQLString },
                    suggested_incident_id: { type: GraphQLInt },
                    actions: { type: list(GraphQLString) },
                },
            })),
        },
    },
});

export const EditorRepairResultType = new GraphQLObjectType({
    name: 'EditorRepairResult',
    fields: {
        ok: { type: nonNull(GraphQLBoolean) },
        repaired: { type: nonNull(GraphQLInt) },
        message: { type: GraphQLString },
    },
});

export const EditorActionResultType = new GraphQLObjectType({
    name: 'EditorActionResult',
    fields: {
        ok: { type: nonNull(GraphQLBoolean) },
        message: { type: GraphQLString },
        operation_id: { type: GraphQLString },
        incident_id: { type: GraphQLInt },
        count: { type: GraphQLInt },
    },
});

const EditorRecordRefType = new GraphQLObjectType({
    name: 'EditorRecordRef',
    fields: {
        incident_id: { type: GraphQLInt },
        report_number: { type: GraphQLInt },
        title: { type: GraphQLString },
        date: { type: GraphQLString },
        url: { type: GraphQLString },
        incident_ids: { type: new GraphQLList(new GraphQLNonNull(GraphQLInt)) },
        report_numbers: { type: new GraphQLList(new GraphQLNonNull(GraphQLInt)) },
    },
});

export const EditorDuplicateCandidatesType = new GraphQLObjectType({
    name: 'EditorDuplicateCandidates',
    fields: {
        total: { type: nonNull(GraphQLInt) },
        candidates: {
            type: list(new GraphQLObjectType({
                name: 'EditorDuplicateCandidate',
                fields: {
                    key: { type: nonNull(GraphQLString) },
                    kind: { type: nonNull(GraphQLString) },
                    a: { type: nonNull(EditorRecordRefType) },
                    b: { type: nonNull(EditorRecordRefType) },
                    reasons: { type: list(GraphQLString) },
                    similarity: { type: GraphQLFloat },
                },
            })),
        },
    },
});

export const EditorMergePreviewType = new GraphQLObjectType({
    name: 'EditorMergePreview',
    fields: {
        duplicate: { type: EditorRecordRefType },
        target: { type: EditorRecordRefType },
        reports_to_add: { type: list(GraphQLInt) },
        entities_to_add: {
            type: list(new GraphQLObjectType({
                name: 'EditorEntityRoleChange',
                fields: {
                    field: { type: nonNull(GraphQLString) },
                    entity_ids: { type: list(GraphQLString) },
                },
            })),
        },
        classifications_to_move: { type: list(GraphQLString) },
        classifications_kept: { type: list(GraphQLString) },
        subscriptions_to_move: { type: nonNull(GraphQLInt) },
        redirects_to_update: { type: nonNull(GraphQLInt) },
        problems: { type: list(GraphQLString) },
    },
});

export const EditorIncidentOperationType = new GraphQLObjectType({
    name: 'EditorIncidentOperation',
    fields: {
        operation_id: { type: nonNull(GraphQLString) },
        type: { type: nonNull(GraphQLString) },
        status: { type: nonNull(GraphQLString) },
        // Set for incident merges and splits.
        incident_id: { type: GraphQLInt },
        other_incident_id: { type: GraphQLInt },
        // Set for report merges: the kept report and the deleted one.
        report_number: { type: GraphQLInt },
        other_report_number: { type: GraphQLInt },
        incident_ids: { type: list(GraphQLInt) },
        report_numbers: { type: list(GraphQLInt) },
        created_by: { type: GraphQLString },
        created_by_name: { type: GraphQLString },
        created_at: { type: GraphQLDateTime },
        undone_at: { type: GraphQLDateTime },
        undo_blocked_by: { type: GraphQLString },
    },
});

const EditorUserRefType = new GraphQLObjectType({
    name: 'EditorUserRef',
    fields: {
        userId: { type: nonNull(GraphQLString) },
        name: { type: GraphQLString },
    },
});

export const EditorActivityType = new GraphQLObjectType({
    name: 'EditorActivity',
    fields: {
        userId: { type: nonNull(GraphQLString) },
        name: { type: GraphQLString },
        roles: { type: list(GraphQLString) },
        incident_edits: { type: nonNull(GraphQLInt) },
        report_edits: { type: nonNull(GraphQLInt) },
        incidents_created: { type: nonNull(GraphQLInt) },
        submissions_accepted: { type: nonNull(GraphQLInt) },
        submissions_rejected: { type: nonNull(GraphQLInt) },
        last_active: { type: GraphQLDateTime },
    },
});

export const EditorChangeType = new GraphQLObjectType({
    name: 'EditorChange',
    fields: {
        kind: { type: nonNull(GraphQLString) },
        collection: { type: nonNull(GraphQLString) },
        incident_id: { type: GraphQLInt },
        report_number: { type: GraphQLInt },
        submission_id: { type: GraphQLString },
        title: { type: GraphQLString },
        detail: { type: GraphQLString },
        at: { type: nonNull(GraphQLDateTime) },
    },
});

export const EditorMostEditedRecordType = new GraphQLObjectType({
    name: 'EditorMostEditedRecord',
    fields: {
        collection: { type: nonNull(GraphQLString) },
        incident_id: { type: GraphQLInt },
        report_number: { type: GraphQLInt },
        title: { type: GraphQLString },
        edits: { type: nonNull(GraphQLInt) },
        editors: { type: list(EditorUserRefType) },
        back_and_forth: {
            type: list(new GraphQLObjectType({
                name: 'EditorFieldCount',
                fields: {
                    field: { type: nonNull(GraphQLString) },
                    count: { type: nonNull(GraphQLInt) },
                },
            })),
        },
        last_edited: { type: GraphQLDateTime },
    },
});

export const EditorSubmitterStatsType = new GraphQLObjectType({
    name: 'EditorSubmitterStats',
    fields: {
        key_type: { type: nonNull(GraphQLString) },
        key: { type: nonNull(GraphQLString) },
        name: { type: GraphQLString },
        pending: { type: nonNull(GraphQLInt) },
        accepted: { type: nonNull(GraphQLInt) },
        rejected: { type: nonNull(GraphQLInt) },
        acceptance_rate: { type: GraphQLFloat },
        duplicate_rejections: { type: nonNull(GraphQLInt) },
        rejection_reasons: {
            type: list(new GraphQLObjectType({
                name: 'EditorReasonCount',
                fields: {
                    reason: { type: nonNull(GraphQLString) },
                    count: { type: nonNull(GraphQLInt) },
                },
            })),
        },
        mark: { type: GraphQLString },
        marked_by_name: { type: GraphQLString },
        marked_at: { type: GraphQLDateTime },
        can_mark: { type: nonNull(GraphQLBoolean) },
    },
});

const changedRecordFields = {
    title: { type: GraphQLString },
    saves: { type: nonNull(GraphQLInt) },
    created: { type: nonNull(GraphQLBoolean) },
    editors: { type: list(EditorUserRefType) },
    last_saved: { type: GraphQLDateTime },
};

export const EditorSiteChangesType = new GraphQLObjectType({
    name: 'EditorSiteChanges',
    fields: {
        since: { type: nonNull(GraphQLDateTime) },
        incidents: {
            type: list(new GraphQLObjectType({
                name: 'EditorChangedIncident',
                fields: { incident_id: { type: nonNull(GraphQLInt) }, ...changedRecordFields },
            })),
        },
        reports: {
            type: list(new GraphQLObjectType({
                name: 'EditorChangedReport',
                fields: { report_number: { type: nonNull(GraphQLInt) }, incident_ids: { type: list(GraphQLInt) }, ...changedRecordFields },
            })),
        },
        entities: {
            type: list(new GraphQLObjectType({
                name: 'EditorChangedEntity',
                fields: {
                    entity_id: { type: nonNull(GraphQLString) },
                    name: { type: GraphQLString },
                    created: { type: nonNull(GraphQLBoolean) },
                },
            })),
        },
        pages: { type: list(GraphQLString) },
    },
});

export const EditorSiteBuildStatusType = new GraphQLObjectType({
    name: 'EditorSiteBuildStatus',
    fields: {
        configured: { type: nonNull(GraphQLBoolean) },
        workflows: {
            type: list(new GraphQLObjectType({
                name: 'EditorWorkflowStatus',
                fields: {
                    environment: { type: nonNull(GraphQLString) },
                    branch: { type: nonNull(GraphQLString) },
                    in_progress: { type: nonNull(GraphQLBoolean) },
                    next_scheduled: { type: GraphQLDateTime },
                    error: { type: GraphQLString },
                    last_run: {
                        type: new GraphQLObjectType({
                            name: 'EditorWorkflowRun',
                            fields: {
                                status: { type: GraphQLString },
                                conclusion: { type: GraphQLString },
                                event: { type: GraphQLString },
                                started_at: { type: GraphQLDateTime },
                                updated_at: { type: GraphQLDateTime },
                                url: { type: GraphQLString },
                            },
                        }),
                    },
                },
            })),
        },
    },
});

export const EditorFlaggedContentType = new GraphQLObjectType({
    name: 'EditorFlaggedContent',
    fields: {
        reports: {
            type: list(new GraphQLObjectType({
                name: 'EditorFlaggedReport',
                fields: {
                    report_number: { type: nonNull(GraphQLInt) },
                    title: { type: GraphQLString },
                    url: { type: GraphQLString },
                    source_domain: { type: GraphQLString },
                    date_modified: { type: GraphQLDateTime },
                    incident_ids: { type: list(GraphQLInt) },
                },
            })),
        },
        similarity: {
            type: list(new GraphQLObjectType({
                name: 'EditorSimilarityFlag',
                fields: {
                    incident_id: { type: nonNull(GraphQLInt) },
                    title: { type: GraphQLString },
                    other_incident_id: { type: nonNull(GraphQLInt) },
                    other_title: { type: GraphQLString },
                },
            })),
        },
    },
});

const EditorReportMergeSideType = new GraphQLObjectType({
    name: 'EditorReportMergeSide',
    fields: {
        report_number: { type: nonNull(GraphQLInt) },
        title: { type: GraphQLString },
        text_length: { type: nonNull(GraphQLInt) },
        incident_ids: { type: list(GraphQLInt) },
        classifications: { type: list(GraphQLString) },
        translations: { type: list(GraphQLString) },
        fields: {
            type: list(new GraphQLObjectType({
                name: 'EditorReportFieldValue',
                fields: {
                    field: { type: nonNull(GraphQLString) },
                    value: { type: GraphQLString },
                },
            })),
        },
    },
});

export const EditorReportMergePreviewType = new GraphQLObjectType({
    name: 'EditorReportMergePreview',
    fields: {
        a: { type: EditorReportMergeSideType },
        b: { type: EditorReportMergeSideType },
        conflicts: { type: list(GraphQLString) },
        problems: { type: list(GraphQLString) },
    },
});

export const EditorGenerativeCoversType = new GraphQLObjectType({
    name: 'EditorGenerativeCovers',
    fields: {
        manifest_url: { type: nonNull(GraphQLString) },
        generated_at: { type: GraphQLString },
        error: { type: GraphQLString },
        covers: {
            type: list(new GraphQLObjectType({
                name: 'EditorGenerativeCover',
                fields: {
                    incident_id: { type: nonNull(GraphQLInt) },
                    title: { type: GraphQLString },
                    description: { type: GraphQLString },
                    date: { type: GraphQLString },
                    report_count: { type: nonNull(GraphQLInt) },
                    cover_url: { type: nonNull(GraphQLString) },
                    model: { type: GraphQLString },
                    created_at: { type: GraphQLString },
                    width: { type: GraphQLInt },
                    height: { type: GraphQLInt },
                    // needs_image, report_image, has_image, cover_in_use or missing_incident
                    status: { type: nonNull(GraphQLString) },
                    image_url: { type: GraphQLString },
                    cloudinary_id: { type: GraphQLString },
                },
            })),
        },
    },
});

export const EditorAuditLogType = new GraphQLObjectType({
    name: 'EditorAuditLog',
    fields: {
        total: { type: nonNull(GraphQLInt) },
        collections: { type: list(GraphQLString) },
        editors: {
            type: list(new GraphQLObjectType({
                name: 'EditorAuditEditor',
                fields: {
                    userId: { type: nonNull(GraphQLString) },
                    name: { type: GraphQLString },
                },
            })),
        },
        entries: {
            type: list(new GraphQLObjectType({
                name: 'EditorAuditEntry',
                fields: {
                    _id: { type: nonNull(GraphQLString) },
                    at: { type: nonNull(GraphQLString) },
                    batch: { type: nonNull(GraphQLString) },
                    mutation: { type: nonNull(GraphQLString) },
                    editor: { type: GraphQLString },
                    editor_name: { type: GraphQLString },
                    // website, api_token or script
                    source: { type: nonNull(GraphQLString) },
                    collection: { type: nonNull(GraphQLString) },
                    // insert, update, delete or bulk
                    operation: { type: nonNull(GraphQLString) },
                    id: { type: GraphQLString },
                    title: { type: GraphQLString },
                    count: { type: GraphQLInt },
                    filter: { type: GraphQLString },
                    failed: { type: nonNull(GraphQLBoolean) },
                    changes: {
                        type: list(new GraphQLObjectType({
                            name: 'EditorAuditChange',
                            fields: {
                                field: { type: nonNull(GraphQLString) },
                                // JSON, or null when the field was absent
                                before: { type: GraphQLString },
                                after: { type: GraphQLString },
                            },
                        })),
                    },
                },
            })),
        },
    },
});

export const EditorReviewInboxType = new GraphQLObjectType({
    name: 'EditorReviewInbox',
    fields: {
        counts: {
            type: list(new GraphQLObjectType({
                name: 'EditorReviewInboxCount',
                fields: {
                    kind: { type: nonNull(GraphQLString) },
                    count: { type: nonNull(GraphQLInt) },
                },
            })),
        },
        items: {
            type: list(new GraphQLObjectType({
                name: 'EditorReviewInboxItem',
                fields: {
                    // submission, flagged_report, similarity_flag, variant, news_article or classification
                    kind: { type: nonNull(GraphQLString) },
                    id: { type: nonNull(GraphQLString) },
                    title: { type: GraphQLString },
                    detail: { type: GraphQLString },
                    since: { type: GraphQLString },
                    link: { type: nonNull(GraphQLString) },
                },
            })),
        },
    },
});

const EditorTranslationCountsType = new GraphQLObjectType({
    name: 'EditorTranslationCounts',
    fields: {
        translated: { type: nonNull(GraphQLInt) },
        missing: { type: nonNull(GraphQLInt) },
        dirty: { type: nonNull(GraphQLInt) },
        chars: { type: nonNull(GraphQLFloat) },
    },
});

export const EditorTranslationStatusType = new GraphQLObjectType({
    name: 'EditorTranslationStatus',
    fields: {
        languages: {
            type: list(new GraphQLObjectType({
                name: 'EditorTranslationLanguage',
                fields: {
                    language: { type: nonNull(GraphQLString) },
                    reports: { type: nonNull(EditorTranslationCountsType) },
                    incidents: { type: EditorTranslationCountsType },
                },
            })),
        },
        pending_chars: {
            type: nonNull(new GraphQLObjectType({
                name: 'EditorTranslationPendingChars',
                fields: {
                    reports: { type: nonNull(GraphQLFloat) },
                    incidents: { type: nonNull(GraphQLFloat) },
                },
            })),
        },
        max_chars_per_run: { type: GraphQLFloat },
        runs: {
            type: list(new GraphQLObjectType({
                name: 'EditorTranslationRun',
                fields: {
                    kind: { type: nonNull(GraphQLString) },
                    started_at: { type: GraphQLString },
                    finished_at: { type: GraphQLString },
                    dry_run: { type: nonNull(GraphQLBoolean) },
                    date_start: { type: GraphQLString },
                    planned_chars: { type: nonNull(GraphQLFloat) },
                    chars_sent: { type: nonNull(GraphQLFloat) },
                    planned: {
                        type: list(new GraphQLObjectType({
                            name: 'EditorTranslationRunLanguage',
                            fields: {
                                language: { type: nonNull(GraphQLString) },
                                new: { type: nonNull(GraphQLInt) },
                                dirty: { type: nonNull(GraphQLInt) },
                                chars: { type: nonNull(GraphQLFloat) },
                            },
                        })),
                    },
                    failures: {
                        type: list(new GraphQLObjectType({
                            name: 'EditorTranslationFailure',
                            fields: {
                                id: { type: GraphQLInt },
                                language: { type: GraphQLString },
                                message: { type: GraphQLString },
                            },
                        })),
                    },
                    error: { type: GraphQLString },
                },
            })),
        },
    },
});

export const EditorTranslationQueueType = new GraphQLObjectType({
    name: 'EditorTranslationQueue',
    fields: {
        total: { type: nonNull(GraphQLInt) },
        items: {
            type: list(new GraphQLObjectType({
                name: 'EditorTranslationQueueItem',
                fields: {
                    id: { type: nonNull(GraphQLInt) },
                    title: { type: GraphQLString },
                    // missing or dirty
                    state: { type: nonNull(GraphQLString) },
                    chars: { type: nonNull(GraphQLFloat) },
                },
            })),
        },
    },
});

export const EditorRetranslationResultType = new GraphQLObjectType({
    name: 'EditorRetranslationResult',
    fields: {
        marked: { type: nonNull(GraphQLInt) },
        untranslated: { type: list(GraphQLInt) },
    },
});
