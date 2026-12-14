import { gql } from '../../server/generated';

export const DELETE_SUBMISSION = gql(`
  mutation DeleteSubmission($_id: ObjectId!) {
    deleteOneSubmission(filter: { _id: { EQ: $_id } }) {
      _id
    }
  }
`);

export const REJECT_SUBMISSION = gql(`
  mutation RejectSubmission($input: RejectSubmissionInput!) {
    rejectSubmission(input: $input) {
      _id
      status
      rejection_reason
      rejected_at
      rejected_by
    }
  }
`);

export const RESTORE_SUBMISSION = gql(`
  mutation RestoreSubmission($input: RestoreSubmissionInput!) {
    restoreSubmission(input: $input) {
      _id
      status
      rejection_reason
      rejected_at
      rejected_by
    }
  }
`);

export const FIND_SUBMISSIONS = gql(`
  query FindSubmissions {
    submissions {
      _id
      submitter_mark
      cloudinary_id
      date_downloaded
      date_modified
      date_published
      date_submitted
      description
      image_url
      incident_date
      incident_ids
      incident_editors {
        first_name
        last_name
        userId
      }
      incident_title
      language
      source_domain
      text
      title
      authors
      submitters
      url
      editor_notes
      tags
      nlp_similar_incidents {
        similarity
        incident_id
      }
      editor_similar_incidents
      editor_dissimilar_incidents
      plain_text
      developers {
        entity_id
        name
      }
      deployers {
        entity_id
        name
      }
      harmed_parties {
        entity_id
        name
      }
      status
      rejection_reason
      rejected_at
      rejected_by
      user {
        userId
      }
      quiet
      implicated_systems {
        entity_id
        name
      }
      snippet_max_characters
    }
  }
`);

export const FIND_SUBMISSION = gql(`
  query FindSubmission($filter: SubmissionFilterType!) {
    submission(filter: $filter) {
      _id
      cloudinary_id
      date_downloaded
      date_modified
      date_published
      date_submitted
      description
      image_url
      incident_date
      incident_ids
      incident_editors {
        first_name
        last_name
        userId
      }
      incident_title
      language
      source_domain
      text
      title
      authors
      submitters
      url
      editor_notes
      tags
      developers {
        entity_id
        name
      }
      deployers {
        entity_id
        name
      }
      harmed_parties {
        entity_id
        name
      }
      nlp_similar_incidents {
        similarity
        incident_id
      }
      editor_similar_incidents
      editor_dissimilar_incidents
      status
      rejection_reason
      rejected_at
      rejected_by
      quiet
      implicated_systems {
        entity_id
        name
      }
      snippet_max_characters
    }
  }
`);

export const UPDATE_SUBMISSION = gql(`
  mutation UpdateSubmission($filter: SubmissionFilterType!, $update: SubmissionUpdateType!) {
    updateOneSubmission(filter: $filter, update: $update) {
      _id
      cloudinary_id
      date_downloaded
      date_modified
      date_published
      date_submitted
      description
      image_url
      incident_date
      incident_ids
      incident_editors {
        first_name
        last_name
        userId
      }
      incident_title
      language
      source_domain
      text
      title
      authors
      submitters
      url
      editor_notes
      tags
      developers {
        entity_id
        name
      }
      deployers {
        entity_id
        name
      }
      harmed_parties {
        entity_id
        name
      }
      nlp_similar_incidents {
        similarity
        incident_id
      }
      editor_similar_incidents
      editor_dissimilar_incidents
      status
      rejection_reason
      rejected_at
      rejected_by
      implicated_systems {
        entity_id
        name
      }
      snippet_max_characters
    }
  }
`);

export const INSERT_SUBMISSION = gql(`
  mutation InsertSubmission($data: SubmissionInsertType!) {
    insertOneSubmission(data: $data) {
      _id
    }
  }
`);

export const PROMOTE_SUBMISSION = gql(`
  mutation PromoteSubmission($input: PromoteSubmissionToReportInput!) {
    promoteSubmissionToReport(input: $input) {
      incident_ids
      report_number
    }
  }
`);
