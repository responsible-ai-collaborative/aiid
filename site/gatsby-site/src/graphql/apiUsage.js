import { gql } from '../../server/generated';

/**
 * Per-account API usage counters. Admin-only server-side.
 * SEE: server/apiUsage.ts, server/fields/apiUsage.ts
 */

/** Day-by-day counts, for looking at one account's traffic over time. */
/** Totals per account, which is what the admin users table displays. */
export const FIND_API_USAGE_SUMMARIES = gql(`
  query FindApiUsageSummaries($userId: String, $from: String, $to: String) {
    apiUsageSummaries(userId: $userId, from: $from, to: $to) {
      userId
      count
      errorCount
      deniedCount
      activeDays
      firstRequestAt
      lastRequestAt
    }
  }
`);
