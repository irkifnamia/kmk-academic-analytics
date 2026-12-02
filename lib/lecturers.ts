import "server-only";

/**
 * Per-lecturer results with "beza" = the result's score minus the mean score of the same
 * subject + programme (SDS-1|2 / SES-1|2 / SES-3|4) in that term. Averaging beza per lecturer
 * gives value added relative to colleagues teaching comparable students, which is fairer than raw NG.
 * Parameters: $1 session, $2 term (0 = both terms).
 */
export const LECTURER_RESULTS_CTE = `
  m as (
    select term, subject, aliran_label, avg(score) ms
    from v_result where session = $1 and ($2::int = 0 or term = $2::int) group by term, subject, aliran_label
  ),
  lr as (
    select v.*, tc.staff_id, m.ms subject_mean, v.score - m.ms as beza
    from v_result v
    join teaching tc on tc.session = v.session and tc.term = v.term and tc.class = v.class and tc.subject = v.subject
    join m on m.term = v.term and m.subject = v.subject and m.aliran_label = v.aliran_label
    where v.session = $1 and ($2::int = 0 or v.term = $2::int)
  )`;
