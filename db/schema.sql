-- KMK Academic Analytics Site (KAS) — schema v2
-- Session-based data; every dataset is uploaded per session.

-- ───────────── Reference (uploadable under "Rujukan") ─────────────
create table if not exists grade_scale (
  grade    text primary key,              -- PSPM grade: A, A-, B+ ... F
  ng       numeric(4,2) not null,
  point    int not null,
  is_pass  boolean not null default true
);
create table if not exists spm_grade_map (
  spm_grade  text primary key,            -- A+, A, A-, B+, B, C+, C, D, E, G
  pspm_grade text not null references grade_scale(grade)
);
create table if not exists achievement_band (
  min_score numeric(5,2) primary key,     -- lower bound of NG PSPM − NG TOV
  code      text not null,
  label     text not null
);
create table if not exists jabatan (code text primary key);
create table if not exists unit (
  code    text primary key,
  jabatan text not null references jabatan(code)
);
create table if not exists subject (
  code    text primary key,               -- 2-letter family: SB, DM ...
  unit    text references unit(code),
  counted boolean not null default true   -- in PNGS / analysed
);
create table if not exists paper (
  code    text primary key,               -- SB015 (2nd-last digit = term, last = credit)
  subject text not null references subject(code),
  term    int not null,
  credit  int not null
);
create table if not exists programme (code text primary key);          -- SDS, SES
create table if not exists jurusan (code text primary key);
create table if not exists aliran (
  code      text primary key,             -- M001
  jurusan   text not null references jurusan(code),
  programme text not null references programme(code),
  stage     text not null,                -- '1|2' or '3|4'
  label     text generated always as (programme || '-' || stage) stored
);
-- Which SPM subject gives the TOV for each KMK subject
create table if not exists tov_map (
  subject     text primary key references subject(code),
  spm_subject text not null
);

-- ───────────── Sessions ─────────────
create table if not exists academic_session (
  code       text primary key,            -- 2026/2027
  is_current boolean not null default false
);

-- ───────────── People ─────────────
create table if not exists student (
  matric text primary key,
  name   text not null,
  gender text                             -- L / P (from IC or BIN/BINTI); IC itself is never stored
);
create table if not exists staff (
  id                  serial primary key,
  code                text not null unique,      -- login code, e.g. AFJ
  name                text not null unique,
  unit                text references unit(code),
  role                text not null default 'lecturer'
                      check (role in ('admin','management','ketua_jabatan','ketua_unit','lecturer','akses_pelajar')),
  password_hash       text,
  password_is_initial boolean not null default true,
  active              boolean not null default true
);

-- ───────────── Per-session activity ─────────────
create table if not exists class (
  session text not null references academic_session(code) on delete cascade,
  code    text not null,
  primary key (session, code)
);
create table if not exists enrolment (
  session text not null references academic_session(code) on delete cascade,
  term    int  not null check (term in (1,2)),
  matric  text not null references student(matric) on delete cascade,
  aliran  text not null references aliran(code),
  class   text not null,
  primary key (session, term, matric)
);
create table if not exists teaching (
  session  text not null references academic_session(code) on delete cascade,
  term     int  not null check (term in (1,2)),
  class    text not null,
  subject  text not null references subject(code),
  staff_id int  not null references staff(id) on delete cascade,
  primary key (session, term, class, subject, staff_id)
);
-- SPM grades belong to the student (not to a session)
create table if not exists spm_result (
  matric      text not null references student(matric) on delete cascade,
  spm_subject text not null,
  grade       text not null,
  primary key (matric, spm_subject)
);
create table if not exists result (
  session text not null references academic_session(code) on delete cascade,
  exam    text not null check (exam in ('PSPM1','PSPM2')),
  matric  text not null references student(matric) on delete cascade,
  subject text not null references subject(code),
  paper   text references paper(code),
  grade   text not null,
  primary key (session, exam, matric, subject)
);
create table if not exists student_term (
  session  text not null references academic_session(code) on delete cascade,
  term     int  not null check (term in (1,2)),
  matric   text not null references student(matric) on delete cascade,
  pngs     numeric(4,2),
  pngk     numeric(4,2),
  catatan1 text,
  catatan2 text,
  primary key (session, term, matric)
);
create table if not exists benchmark (
  session      text not null references academic_session(code) on delete cascade,
  term         int  not null,
  aliran_label text not null,             -- SDS-1|2, SES-1|2, SES-3|4
  subject      text not null references subject(code),
  ng_bmkpm     numeric(4,2) not null,
  primary key (session, term, aliran_label, subject)
);
create table if not exists import_log (
  id        serial primary key,
  at        timestamptz not null default now(),
  session   text,
  dataset   text not null,
  file_name text,
  by_user   text,
  rows      int,
  summary   jsonb
);

-- Diagnostic tests (Diagnostik 1, 2 & 3 each semester), marks in % from lecturers
-- Official STPM/Matrikulasi mark-to-grade scale: lowest mark for each grade
create table if not exists diag_scale (
  grade    text primary key references grade_scale(grade),
  min_mark numeric(5,2) not null
);
create table if not exists diagnostic (
  session    text not null references academic_session(code) on delete cascade,
  term       smallint not null check (term in (1, 2)),
  test       smallint not null check (test in (1, 2, 3)),
  matric     text not null references student(matric) on delete cascade,
  subject    text not null references subject(code),
  mark       numeric(5,2) not null check (mark between 0 and 100),
  by_user    text,
  updated_at timestamptz not null default now(),
  primary key (session, term, test, matric, subject)
);

-- Kelas page: record of class changes within a semester (see db/migrations/2026-12-15-class-log.sql)
create table if not exists class_log (
  id         bigserial primary key,
  session    text not null references academic_session(code) on delete cascade on update cascade,
  term       int  not null check (term in (1,2)),
  kind       text not null check (kind in ('pelajar','pensyarah')),
  matric     text,
  class      text not null,
  subject    text,
  old_value  text,
  new_value  text,
  changed_at timestamptz not null default now(),
  source     text
);
create index if not exists class_log_session on class_log (session, changed_at desc);

create or replace function log_enrolment_class() returns trigger language plpgsql as $$
begin
  if new.class is distinct from old.class and new.session = old.session and new.term = old.term and new.matric = old.matric then
    insert into class_log (session, term, kind, matric, class, old_value, new_value, source)
    values (new.session, new.term, 'pelajar', new.matric, new.class, old.class, new.class,
            nullif(current_setting('kas.source', true), ''));
  end if;
  return new;
end $$;
drop trigger if exists enrolment_class_log on enrolment;
create trigger enrolment_class_log after update of class on enrolment
  for each row execute function log_enrolment_class();

create index if not exists diagnostic_sts on diagnostic (session, term, subject);
-- Diagnostik 3 (added Dec 2026): widen the test check on existing databases
alter table diagnostic drop constraint if exists diagnostic_test_check;
alter table diagnostic add constraint diagnostic_test_check check (test in (1, 2, 3));

-- ───────────── Views ─────────────
-- TOV (starting grade) per session, semester, student and subject.
--   Semester I / III: Jurusan Sains (Hayat, Fizikal, Teknologi) use SPM for Fizik, Kimia, Biologi and Add Maths subjects
--                     (SP/DP, SK/DK, SB/DB, SM/DM via tov_map). Jurusan Perakaunan and Sains Komputer (all subjects, incl. AM/SM),
--                     and SC/DC in every jurusan, use the Diagnostik 1 grade of Semester I / III.
--   Semester II / IV: the PSPM I / III grade of the same subject.
-- A student-subject with no row here has no TOV ("tiada TOV").
drop view if exists v_tov cascade;
create view v_tov as
select e.session, 1 as term, e.matric, tm.subject, g.pspm_grade as grade, 'SPM'::text as source,
       initcap(sr.spm_subject) || ' ' || sr.grade as basis
from enrolment e
join aliran a        on a.code = e.aliran
join spm_result sr   on sr.matric = e.matric
join tov_map tm      on tm.spm_subject = sr.spm_subject
join spm_grade_map g on g.spm_grade = sr.grade
where e.term = 1 and a.jurusan not in ('PERAKAUNAN', 'SAINS KOMPUTER') and tm.subject not in ('SC', 'DC')
union all
select d.session, 1, d.matric, d.subject, dg.grade, 'Diagnostik 1', trim(to_char(d.mark, 'FM990.##'), '.') || '%'
from diagnostic d
join enrolment e on e.session = d.session and e.term = 1 and e.matric = d.matric
join aliran a    on a.code = e.aliran
cross join lateral (select x.grade from diag_scale x where d.mark >= x.min_mark order by x.min_mark desc limit 1) dg
where d.term = 1 and d.test = 1 and (a.jurusan in ('PERAKAUNAN', 'SAINS KOMPUTER') or d.subject in ('SC', 'DC'))
union all
select r.session, 2, r.matric, r.subject, r.grade, 'PSPM 1', 'PSPM I/III ' || r.grade
from result r
join grade_scale g on g.grade = r.grade
where r.exam = 'PSPM1';

-- Live definition; v_result itself is a materialized copy refreshed after each import (fast pages)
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

drop materialized view if exists v_result cascade;
create materialized view v_result as select * from v_result_live;
create unique index if not exists v_result_pk on v_result (session, exam, matric, subject);
create index if not exists v_result_stsub on v_result (session, term, subject, aliran_label);
create index if not exists v_result_class on v_result (session, term, class, subject);
create index if not exists v_result_matric on v_result (session, matric);

-- Lecturer results with value added ("beza") vs the mean of the same subject + programme + term; refreshed with v_result
create materialized view v_lecturer as
select v.*, tc.staff_id, m.ms as subject_mean, v.score - m.ms as beza
from v_result v
join teaching tc on tc.session = v.session and tc.term = v.term and tc.class = v.class and tc.subject = v.subject
join (select session, term, subject, aliran_label, avg(score) ms from v_result group by 1, 2, 3, 4) m
  on m.session = v.session and m.term = v.term and m.subject = v.subject and m.aliran_label = v.aliran_label;
create index if not exists v_lecturer_staff on v_lecturer (session, term, staff_id);
create index if not exists v_lecturer_sub on v_lecturer (session, term, subject);

create or replace view v_lecturer_result as
select v.*, st.id as staff_id, st.code as staff_code, st.name as staff_name, st.unit as staff_unit
from v_result v
join teaching tc on tc.session = v.session and tc.term = v.term
                and tc.class = v.class and tc.subject = v.subject
join staff st on st.id = tc.staff_id;

create index if not exists result_matric_idx on result (matric);
create index if not exists enrolment_class_idx on enrolment (session, term, class);
create index if not exists teaching_class_idx on teaching (session, term, class, subject);


-- ───────── Diagnostic tests (Diagnostik 1 & 2 each semester), marks in % from lecturers ─────────


-- One row per diagnostic mark, with grade/NG from the scale, class/programme of that semester, TOV and ETR.
-- Stored (materialized) for speed; refreshed after every diagnostic upload and every other data upload.
do $$ begin
  if exists (select 1 from pg_matviews where matviewname = 'v_diag') then drop materialized view v_diag; end if;
  if exists (select 1 from pg_views where viewname = 'v_diag') then drop view v_diag; end if;
end $$;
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

-- Committee membership (JK XPRO, JK Kecemerlangan): gives a lecturer access to the committee's page.
alter table staff add column if not exists committees text[] not null default '{}';
-- Post held by a Pengurusan account: 'Pengarah' or 'Timbalan Pengarah' (sijil are signed by the Timbalan Pengarah)
alter table staff add column if not exists jawatan text;
-- Title printed after the signer's name on the sijil, e.g. "P.K.T" prints as "(NAMA, P.K.T)"
alter table staff add column if not exists gelaran text;
-- Akses Pelajar: student results and profiles only (HEP, Peperiksaan, KJPP), no lecturer data
alter table staff drop constraint if exists staff_role_check;
alter table staff add constraint staff_role_check check (role in ('admin','management','ketua_jabatan','ketua_unit','lecturer','akses_pelajar'));

-- GLAM programme participants (Kecemerlangan page, GLAM tab): one row per student and subject they joined GLAM for.
-- Uploaded under Data → Peserta GLAM; see db/migrations/2026-12-24-glam.sql.
create table if not exists glam_participant (
  session text not null references academic_session(code) on delete cascade on update cascade,
  term    int  not null check (term in (1,2)),
  subject text not null references subject(code),
  matric  text not null references student(matric) on delete cascade on update cascade,
  primary key (session, term, subject, matric)
);

-- ───────────── Usage log (admin "Penggunaan" page; rows older than 12 months are removed) ─────────────
create table if not exists access_log (
  id        bigserial primary key,
  at        timestamptz not null default now(),
  staff_id  int not null references staff(id) on delete cascade,
  kind      text not null check (kind in ('login','view','download','upload')),
  page      text not null,          -- page name, e.g. "Unit", "Profil pensyarah", "Senarai pelajar (Excel)"
  path      text,                   -- address with filters, e.g. /unit?sub=SP
  role      text,                   -- role the page was viewed in (Ketua Unit may view as Pensyarah)
  device    text                    -- telefon / tablet / komputer
);
create index if not exists access_log_at on access_log (at);
create index if not exists access_log_staff on access_log (staff_id, at);

-- Every student x subject of a semester with TOV (from PSPM or diagnostic rows); used by Unit and TOV pages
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
