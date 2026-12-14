-- No TOV → no target (SASARAN). least(gt.point + 1, 10) returned 10 (grade A) when the TOV was missing,
-- because least() ignores NULL. Fixes v_result_live (and so v_result), v_diag and v_roster. No data is changed.
begin;
create or replace view v_result_live as
select
  r.session, r.exam,
  case r.exam when 'PSPM1' then 1 else 2 end as term,
  r.matric, s.name as student_name, s.gender,
  e.aliran, a.programme, a.stage, a.label as aliran_label, a.jurusan,
  e.class, r.subject, sub.unit, u.jabatan, r.paper, r.grade, g.ng, g.point,
  t.grade as tov_grade, gt.ng as tov_ng,
  ge.grade as etr_grade, ge.ng as etr_ng,
  g.ng - gt.ng as score,
  (select b.code from achievement_band b
    where g.ng is not null and gt.ng is not null and b.min_score <= g.ng - gt.ng
    order by b.min_score desc limit 1) as band
from result r
join student s   on s.matric = r.matric
join enrolment e on e.session = r.session and e.matric = r.matric
                and e.term = case r.exam when 'PSPM1' then 1 else 2 end
join aliran a    on a.code = e.aliran
join subject sub on sub.code = r.subject and sub.counted
left join unit u on u.code = sub.unit
left join grade_scale g  on g.grade = r.grade
left join v_tov t        on t.session = r.session and t.term = case r.exam when 'PSPM1' then 1 else 2 end
                        and t.matric = r.matric and t.subject = r.subject
left join grade_scale gt on gt.grade = t.grade
-- no TOV → no target (least() ignores NULL, so the guard is needed)
left join grade_scale ge on ge.point = least(gt.point + 1, 10) and gt.point is not null;
-- refresh the PSPM views first: v_roster is built from v_result
refresh materialized view v_result;
refresh materialized view v_lecturer;
drop materialized view if exists v_roster;
drop materialized view if exists v_diag;
create materialized view v_diag as
select d.session, d.term, d.test, d.matric, s.name as student_name, s.gender, e.class, e.aliran,
       a.programme, a.label as aliran_label, d.subject, sub.unit, d.mark,
       dg.grade, g.ng, g.is_pass,
       t.grade as tov_grade, gt.ng as tov_ng, ge.grade as etr_grade, ge.ng as etr_ng
from diagnostic d
join student s   on s.matric = d.matric
join enrolment e on e.session = d.session and e.matric = d.matric and e.term = d.term
join aliran a    on a.code = e.aliran
join subject sub on sub.code = d.subject and sub.counted
cross join lateral (select x.grade from diag_scale x where d.mark >= x.min_mark order by x.min_mark desc limit 1) dg
join grade_scale g       on g.grade = dg.grade
left join v_tov t        on t.session = d.session and t.term = d.term and t.matric = d.matric and t.subject = d.subject
left join grade_scale gt on gt.grade = t.grade
-- no TOV → no target (least() ignores NULL, so the guard is needed)
left join grade_scale ge on ge.point = least(gt.point + 1, 10) and gt.point is not null;
create unique index if not exists v_diag_pk on v_diag (session, term, test, matric, subject);
create index if not exists v_diag_sts on v_diag (session, term, subject, aliran_label);
create materialized view if not exists v_roster as
select distinct on (session, term, matric, subject)
       session, term, matric, student_name, subject, unit, class, aliran_label, jurusan, tov_grade, tov_ng, etr_grade, etr_ng
  from (select session, term, matric, student_name, subject, unit, class, aliran_label, jurusan, tov_grade, tov_ng, etr_grade, etr_ng from v_result
        union all
        select session, term, matric, student_name, subject, unit, class, aliran_label, jurusan, tov_grade, tov_ng, etr_grade, etr_ng
          from (select d.*, a.jurusan from v_diag d join aliran a on a.code = d.aliran) x) r
 order by session, term, matric, subject;
create unique index if not exists v_roster_pk on v_roster (session, term, matric, subject);
create index if not exists v_roster_unit on v_roster (session, term, unit, subject);
commit;
