-- KMK Academic Analytics Site (KAS) — database schema
-- Postgres 16+ (Neon)

-- ───────────── Reference / lookup ─────────────
create table if not exists grade_scale (
  grade      text primary key,          -- PSPM grade: A, A-, B+ ... F
  ng         numeric(4,2) not null,     -- nilai gred
  point      int not null,              -- 0..10
  is_pass    boolean not null default true
);

create table if not exists spm_grade_map (
  spm_grade  text primary key,          -- A+, A, A-, B+, B, C+, C, D, E, G, F
  pspm_grade text not null references grade_scale(grade)
);

create table if not exists achievement_band (
  min_score  numeric(5,2) primary key,  -- lower bound of (NG actual - NG TOV)
  code       text not null,             -- A*, A, B, C, D
  label      text not null              -- CEMERLANG 2 ...
);

create table if not exists jabatan (
  code text primary key                 -- SAINS, MATEMATIK, SASTERA IKHTISAS
);

create table if not exists unit (
  code     text primary key,            -- BIOLOGI, KIMIA, MATEMATIK ...
  jabatan  text not null references jabatan(code)
);

-- Subject family = 2-letter prefix (SB, DB, SM ...). Analysis is by family.
create table if not exists subject (
  code     text primary key,            -- SB
  unit     text references unit(code),
  counted  boolean not null default true  -- false for W* and DE (not in PNGS)
);

-- A specific paper (SB015, SB025 ...). Last digit = credit hours.
create table if not exists paper (
  code        text primary key,         -- SB015
  subject     text not null references subject(code),
  term        int not null,             -- 1 or 2 (second-last digit)
  credit      int not null
);

create table if not exists programme (
  code text primary key                 -- SDS, SES
);

create table if not exists jurusan (
  code text primary key                 -- SAINS HAYAT, SAINS FIZIKAL ...
);

create table if not exists aliran (
  code       text primary key,          -- M001
  jurusan    text not null references jurusan(code),
  programme  text not null references programme(code),
  stage      text not null,             -- '1|2' or '3|4'
  label      text generated always as (programme || '-' || stage) stored
);

-- ───────────── Sessions, classes, people ─────────────
create table if not exists academic_session (
  code   text primary key,              -- 2025/2026
  label  text
);

create table if not exists class (
  session    text not null references academic_session(code),
  code       text not null,             -- H5T4 or H5T4(A)
  base_code  text generated always as (regexp_replace(code, '\(.*\)$', '')) stored,
  jurusan    text references jurusan(code),
  primary key (session, code)
);

create table if not exists student (
  matric     text primary key,          -- MS2518125177
  name       text not null,
  gender     text,                      -- L / P
  bumi       text,                      -- B / N
  aliran     text references aliran(code),
  session    text references academic_session(code)   -- session of latest record
);

create table if not exists lecturer (
  id    serial primary key,
  name  text not null unique,
  unit  text references unit(code)
);

-- Student's class per term (term 1 = Sem I/III, term 2 = Sem II/IV)
create table if not exists enrolment (
  session  text not null references academic_session(code),
  term     int  not null check (term in (1,2)),
  matric   text not null references student(matric) on delete cascade,
  aliran   text not null references aliran(code),
  class    text not null,
  primary key (session, term, matric)
);

-- Who teaches which subject to which class in a term
create table if not exists teaching (
  session   text not null references academic_session(code),
  term      int  not null check (term in (1,2)),
  class     text not null,
  subject   text not null references subject(code),
  lecturer  int  not null references lecturer(id),
  primary key (session, term, class, subject, lecturer)
);

-- ───────────── Results ─────────────
-- exam: TOV (SPM-mapped entry grade), PSPM1, PSPM2
create table if not exists result (
  session  text not null references academic_session(code),
  exam     text not null check (exam in ('TOV','PSPM1','PSPM2')),
  matric   text not null references student(matric) on delete cascade,
  subject  text not null references subject(code),
  paper    text references paper(code),
  grade    text not null,               -- PSPM grade, or MUET-style for DE/WE
  primary key (session, exam, matric, subject)
);

-- Official per-term summary from the BMKPM result file
create table if not exists student_term (
  session   text not null references academic_session(code),
  term      int  not null check (term in (1,2)),
  matric    text not null references student(matric) on delete cascade,
  pngs      numeric(4,2),
  pngk      numeric(4,2),
  catatan1  text,
  catatan2  text,
  primary key (session, term, matric)
);

-- KMK vs BMKPM (national) mean grade value per subject
create table if not exists benchmark (
  session    text not null references academic_session(code),
  term       int  not null,
  aliran_label text not null,           -- SDS-1|2, SES-1|2, SES-3|4
  subject    text not null references subject(code),
  ng_kmk     numeric(4,2),
  ng_bmkpm   numeric(4,2),
  primary key (session, term, aliran_label, subject)
);

-- ───────────── App ─────────────
create table if not exists app_user (
  id          serial primary key,
  name        text not null unique,
  role        text not null check (role in ('admin','management','unit_head','lecturer')),
  unit        text references unit(code),
  lecturer_id int references lecturer(id),
  active      boolean not null default true
);

create table if not exists import_log (
  id          serial primary key,
  at          timestamptz not null default now(),
  by_user     text,
  kind        text not null,            -- pspm_result | master_dataset
  file_name   text,
  summary     jsonb
);

-- ───────────── Analysis views ─────────────
-- One row per student × subject × PSPM exam, with class, TOV, ETR, score and band.
create or replace view v_result as
select
  r.session,
  r.exam,
  case r.exam when 'PSPM1' then 1 when 'PSPM2' then 2 end as term,
  r.matric, s.name as student_name, s.gender, s.bumi,
  e.aliran, a.programme, a.stage, a.label as aliran_label, a.jurusan,
  e.class, c.base_code as class_base,
  r.subject, sub.unit, u.jabatan,
  r.paper, r.grade, g.ng, g.point,
  t.grade  as tov_grade, gt.ng as tov_ng, gt.point as tov_point,
  ge.grade as etr_grade, ge.ng as etr_ng,
  case when g.ng is not null and gt.ng is not null then g.ng - gt.ng end as score,
  (select b.code from achievement_band b
     where g.ng is not null and gt.ng is not null and b.min_score <= g.ng - gt.ng
     order by b.min_score desc limit 1) as band
from result r
join student s on s.matric = r.matric
join enrolment e on e.session = r.session and e.matric = r.matric
                and e.term = case r.exam when 'PSPM1' then 1 when 'PSPM2' then 2 end
join aliran a on a.code = e.aliran
left join class c on c.session = e.session and c.code = e.class
join subject sub on sub.code = r.subject and sub.counted
left join unit u on u.code = sub.unit
left join grade_scale g on g.grade = r.grade
left join result t on t.session = r.session and t.exam = 'TOV'
                  and t.matric = r.matric and t.subject = r.subject
left join grade_scale gt on gt.grade = t.grade
left join grade_scale ge on ge.point = least(gt.point + 1, 10)
where r.exam in ('PSPM1','PSPM2');

-- Lecturer view: each result joined to the lecturer(s) teaching that class+subject.
-- "asing" = the class as recorded (split group, e.g. H5T4(A));
-- "bersama" = all results of the base class (H5T4) for any lecturer who teaches any split of it.
create or replace view v_lecturer_result as
select v.*, l.id as lecturer_id, l.name as lecturer_name, 'asing'::text as mode
from v_result v
join teaching tc on tc.session = v.session and tc.term = v.term
                and tc.class = v.class and tc.subject = v.subject
join lecturer l on l.id = tc.lecturer
union all
select v.*, l.id, l.name, 'bersama'
from v_result v
join (select distinct tc.session, tc.term, c.base_code, tc.subject, tc.lecturer
        from teaching tc
        join class c on c.session = tc.session and c.code = tc.class) tb
  on tb.session = v.session and tb.term = v.term
 and tb.base_code = v.class_base and tb.subject = v.subject
join lecturer l on l.id = tb.lecturer;

create index if not exists result_matric_idx on result (matric);
create index if not exists enrolment_class_idx on enrolment (session, term, class);
create index if not exists teaching_class_idx on teaching (session, term, class, subject);
