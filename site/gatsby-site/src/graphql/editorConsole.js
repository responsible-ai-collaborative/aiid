import { gql } from '../../server/generated';

/**
 * The editor console (/apps/editor). Editors only, server-side.
 * SEE: server/fields/editorConsole.ts
 */

export const EDITOR_INCOMPLETE_INCIDENTS = gql(`
  query EditorIncompleteIncidents(
    $gaps: [String!]
    $skip: Int
    $limit: Int
    $sort: String
    $desc: Boolean
  ) {
    editorIncompleteIncidents(gaps: $gaps, skip: $skip, limit: $limit, sort: $sort, desc: $desc) {
      total
      counts {
        gap
        count
      }
      incidents {
        incident_id
        title
        date
        report_count
        gaps
      }
    }
  }
`);

export const EDITOR_INCOMPLETE_REPORTS = gql(`
  query EditorIncompleteReports(
    $gaps: [String!]
    $skip: Int
    $limit: Int
    $sort: String
    $desc: Boolean
  ) {
    editorIncompleteReports(gaps: $gaps, skip: $skip, limit: $limit, sort: $sort, desc: $desc) {
      total
      counts {
        gap
        count
      }
      reports {
        report_number
        title
        url
        incident_ids
        gaps
      }
    }
  }
`);

export const EDITOR_INTEGRITY_CHECKS = gql(`
  query EditorIntegrityChecks {
    editorIntegrityChecks {
      check
      count
      repair_all
      items {
        key
        detail
        incident_id
        incident_ids
        report_number
        report_numbers
        entity_id
        suggested_incident_id
        actions
      }
    }
  }
`);

export const EDITOR_REPAIR_INTEGRITY_ISSUE = gql(`
  mutation EditorRepairIntegrityIssue($check: String!, $key: String!, $action: String) {
    editorRepairIntegrityIssue(check: $check, key: $key, action: $action) {
      ok
      repaired
      message
    }
  }
`);

export const EDITOR_DUPLICATE_CANDIDATES = gql(`
  query EditorDuplicateCandidates($kind: String!, $threshold: Float, $skip: Int, $limit: Int) {
    editorDuplicateCandidates(kind: $kind, threshold: $threshold, skip: $skip, limit: $limit) {
      total
      candidates {
        key
        kind
        reasons
        similarity
        a {
          incident_id
          report_number
          title
          date
          url
          incident_ids
          report_numbers
        }
        b {
          incident_id
          report_number
          title
          date
          url
          incident_ids
          report_numbers
        }
      }
    }
  }
`);

export const EDITOR_DISMISS_DUPLICATE_CANDIDATE = gql(`
  mutation EditorDismissDuplicateCandidate($kind: String!, $a: Int!, $b: Int!) {
    editorDismissDuplicateCandidate(kind: $kind, a: $a, b: $b) {
      ok
    }
  }
`);

export const EDITOR_MERGE_PREVIEW = gql(`
  query EditorMergePreview($duplicate_incident_id: Int!, $true_incident_id: Int!) {
    editorMergePreview(duplicate_incident_id: $duplicate_incident_id, true_incident_id: $true_incident_id) {
      duplicate {
        incident_id
        title
        report_numbers
      }
      target {
        incident_id
        title
        report_numbers
      }
      reports_to_add
      entities_to_add {
        field
        entity_ids
      }
      classifications_to_move
      classifications_kept
      subscriptions_to_move
      redirects_to_update
      problems
    }
  }
`);

export const EDITOR_MERGE_INCIDENTS = gql(`
  mutation EditorMergeIncidents($duplicate_incident_id: Int!, $true_incident_id: Int!, $combine_entities: Boolean) {
    editorMergeIncidents(
      duplicate_incident_id: $duplicate_incident_id
      true_incident_id: $true_incident_id
      combine_entities: $combine_entities
    ) {
      ok
      operation_id
      incident_id
    }
  }
`);

export const EDITOR_SPLIT_INCIDENT = gql(`
  mutation EditorSplitIncident($incident_id: Int!, $report_numbers: [Int!]!, $title: String!, $description: String, $date: String) {
    editorSplitIncident(
      incident_id: $incident_id
      report_numbers: $report_numbers
      title: $title
      description: $description
      date: $date
    ) {
      ok
      operation_id
      incident_id
    }
  }
`);

export const EDITOR_INCIDENT_OPERATIONS = gql(`
  query EditorIncidentOperations($limit: Int) {
    editorIncidentOperations(limit: $limit) {
      operation_id
      type
      status
      incident_id
      other_incident_id
      report_number
      other_report_number
      incident_ids
      report_numbers
      created_by_name
      created_at
      undone_at
      undo_blocked_by
    }
  }
`);

export const EDITOR_UNDO_INCIDENT_OPERATION = gql(`
  mutation EditorUndoIncidentOperation($operation_id: String!) {
    editorUndoIncidentOperation(operation_id: $operation_id) {
      ok
    }
  }
`);

export const EDITOR_INCIDENT_REPORTS = gql(`
  query EditorIncidentReports($filter: IncidentFilterType) {
    incident(filter: $filter) {
      incident_id
      title
      reports {
        report_number
        title
        date_published
        source_domain
      }
    }
  }
`);

export const EDITOR_ACTIVITY = gql(`
  query EditorActivity($from: DateTime!, $to: DateTime!) {
    editorActivity(from: $from, to: $to) {
      userId
      name
      roles
      incident_edits
      report_edits
      incidents_created
      submissions_accepted
      submissions_rejected
      last_active
    }
  }
`);

export const EDITOR_CHANGES = gql(`
  query EditorChanges($userId: String!, $from: DateTime!, $to: DateTime!, $limit: Int) {
    editorChanges(userId: $userId, from: $from, to: $to, limit: $limit) {
      kind
      collection
      incident_id
      report_number
      submission_id
      title
      detail
      at
    }
  }
`);

export const EDITOR_MOST_EDITED_RECORDS = gql(`
  query EditorMostEditedRecords($from: DateTime!, $to: DateTime!, $limit: Int) {
    editorMostEditedRecords(from: $from, to: $to, limit: $limit) {
      collection
      incident_id
      report_number
      title
      edits
      editors {
        userId
        name
      }
      back_and_forth {
        field
        count
      }
      last_edited
    }
  }
`);

export const EDITOR_SUBMITTER_QUALITY = gql(`
  query EditorSubmitterQuality($from: DateTime!, $to: DateTime!) {
    editorSubmitterQuality(from: $from, to: $to) {
      key_type
      key
      name
      pending
      accepted
      rejected
      acceptance_rate
      duplicate_rejections
      rejection_reasons {
        reason
        count
      }
      mark
      marked_by_name
      marked_at
      can_mark
    }
  }
`);

export const EDITOR_SET_SUBMITTER_MARK = gql(`
  mutation EditorSetSubmitterMark($key_type: String!, $key: String!, $mark: String) {
    editorSetSubmitterMark(key_type: $key_type, key: $key, mark: $mark) {
      ok
    }
  }
`);

export const EDITOR_REJECT_PENDING_SUBMISSIONS = gql(`
  mutation EditorRejectPendingSubmissions($key_type: String!, $key: String!, $reason: String!) {
    editorRejectPendingSubmissions(key_type: $key_type, key: $key, reason: $reason) {
      ok
      count
    }
  }
`);

export const EDITOR_SITE_CHANGES = gql(`
  query EditorSiteChanges($since: DateTime!) {
    editorSiteChanges(since: $since) {
      since
      incidents {
        incident_id
        title
        saves
        created
        editors {
          userId
          name
        }
        last_saved
      }
      reports {
        report_number
        incident_ids
        title
        saves
        created
        editors {
          userId
          name
        }
        last_saved
      }
      entities {
        entity_id
        name
        created
      }
      pages
    }
  }
`);

export const EDITOR_SITE_BUILD_STATUS = gql(`
  query EditorSiteBuildStatus {
    editorSiteBuildStatus {
      configured
      workflows {
        environment
        branch
        in_progress
        next_scheduled
        error
        last_run {
          status
          conclusion
          event
          started_at
          updated_at
          url
        }
      }
    }
  }
`);

export const EDITOR_TRIGGER_SITE_BUILD = gql(`
  mutation EditorTriggerSiteBuild($environment: String!) {
    editorTriggerSiteBuild(environment: $environment) {
      ok
      message
    }
  }
`);

export const EDITOR_FLAGGED_CONTENT = gql(`
  query EditorFlaggedContent {
    editorFlaggedContent {
      reports {
        report_number
        title
        url
        source_domain
        date_modified
        incident_ids
      }
      similarity {
        incident_id
        title
        other_incident_id
        other_title
      }
    }
  }
`);

export const EDITOR_CLEAR_REPORT_FLAG = gql(`
  mutation EditorClearReportFlag($report_number: Int!) {
    editorClearReportFlag(report_number: $report_number) {
      ok
      message
    }
  }
`);

export const EDITOR_RESOLVE_SIMILARITY_FLAG = gql(`
  mutation EditorResolveSimilarityFlag(
    $incident_id: Int!
    $other_incident_id: Int!
    $dissimilar: Boolean!
  ) {
    editorResolveSimilarityFlag(
      incident_id: $incident_id
      other_incident_id: $other_incident_id
      dissimilar: $dissimilar
    ) {
      ok
      message
    }
  }
`);

export const EDITOR_REPORT_MERGE_PREVIEW = gql(`
  query EditorReportMergePreview($report_number: Int!, $other_report_number: Int!) {
    editorReportMergePreview(report_number: $report_number, other_report_number: $other_report_number) {
      a {
        report_number
        title
        text_length
        incident_ids
        classifications
        translations
        fields {
          field
          value
        }
      }
      b {
        report_number
        title
        text_length
        incident_ids
        classifications
        translations
        fields {
          field
          value
        }
      }
      conflicts
      problems
    }
  }
`);

export const EDITOR_MERGE_REPORTS = gql(`
  mutation EditorMergeReports(
    $keep_report_number: Int!
    $discard_report_number: Int!
    $take_from_discarded: [String!]!
  ) {
    editorMergeReports(
      keep_report_number: $keep_report_number
      discard_report_number: $discard_report_number
      take_from_discarded: $take_from_discarded
    ) {
      ok
      message
      operation_id
      count
    }
  }
`);

export const EDITOR_GENERATIVE_COVERS = gql(`
  query EditorGenerativeCovers($fresh: Boolean) {
    editorGenerativeCovers(fresh: $fresh) {
      manifest_url
      generated_at
      error
      covers {
        incident_id
        title
        description
        date
        report_count
        cover_url
        model
        created_at
        width
        height
        status
        image_url
        cloudinary_id
      }
    }
  }
`);

export const EDITOR_USE_GENERATIVE_COVER = gql(`
  mutation EditorUseGenerativeCover($incident_id: Int!) {
    editorUseGenerativeCover(incident_id: $incident_id) {
      ok
      message
      incident_id
    }
  }
`);

export const EDITOR_REMOVE_GENERATIVE_COVER = gql(`
  mutation EditorRemoveGenerativeCover($incident_id: Int!) {
    editorRemoveGenerativeCover(incident_id: $incident_id) {
      ok
      message
      incident_id
    }
  }
`);

export const EDITOR_REVIEW_INBOX = gql(`
  query EditorReviewInbox {
    editorReviewInbox {
      counts {
        kind
        count
      }
      items {
        kind
        id
        title
        detail
        since
        link
      }
    }
  }
`);

export const EDITOR_AUDIT_LOG = gql(`
  query EditorAuditLog(
    $collection: String
    $operation: String
    $editor: String
    $id: String
    $mutation: String
    $batch: String
    $from: DateTime
    $to: DateTime
    $skip: Int
    $limit: Int
  ) {
    editorAuditLog(
      collection: $collection
      operation: $operation
      editor: $editor
      id: $id
      mutation: $mutation
      batch: $batch
      from: $from
      to: $to
      skip: $skip
      limit: $limit
    ) {
      total
      collections
      editors {
        userId
        name
      }
      entries {
        _id
        at
        batch
        mutation
        editor
        editor_name
        source
        collection
        operation
        id
        title
        count
        filter
        failed
        changes {
          field
          before
          after
        }
      }
    }
  }
`);

export const EDITOR_TRANSLATION_STATUS = gql(`
  query EditorTranslationStatus {
    editorTranslationStatus {
      languages {
        language
        reports {
          translated
          missing
          dirty
          chars
        }
        incidents {
          translated
          missing
          dirty
          chars
        }
      }
      pending_chars {
        reports
        incidents
      }
      max_chars_per_run
      runs {
        kind
        started_at
        finished_at
        dry_run
        date_start
        planned_chars
        chars_sent
        planned {
          language
          new
          dirty
          chars
        }
        failures {
          id
          language
          message
        }
        error
      }
    }
  }
`);

export const EDITOR_TRANSLATION_QUEUE = gql(`
  query EditorTranslationQueue($kind: String!, $language: String!, $skip: Int, $limit: Int) {
    editorTranslationQueue(kind: $kind, language: $language, skip: $skip, limit: $limit) {
      total
      items {
        id
        title
        state
        chars
      }
    }
  }
`);

export const EDITOR_QUEUE_RETRANSLATION = gql(`
  mutation EditorQueueRetranslation($kind: String!, $ids: [Int!]!, $languages: [String!]!) {
    editorQueueRetranslation(kind: $kind, ids: $ids, languages: $languages) {
      marked
      untranslated
    }
  }
`);
