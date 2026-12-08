import "server-only";

/**
 * Per-lecturer results with "beza" = the result's score minus the mean score of the same
 * subject + programme (SDS-1|2 / SES-1|2 / SES-3|4) in that term. Pre-computed in the
 * v_lecturer materialized view (refreshed after each upload).
 * Parameters: $1 session, $2 term (0 = both terms).
 */
export const LECTURER_RESULTS_CTE = `
  lr as (select * from v_lecturer where session = $1 and ($2::int = 0 or term = $2::int))`;

/** SQL to bring the stored analytics up to date after data changes. */
export const REFRESH_SQL = [`refresh materialized view v_result`, `refresh materialized view v_lecturer`, `refresh materialized view v_diag`, `refresh materialized view v_roster`];
