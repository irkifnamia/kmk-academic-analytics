-- Give the demo students their own matric numbers: "MS26..." becomes "D-MS26...".
-- Run after 2026-12-12-demo-session.sql. Student names, gender and SPM grades are stored once per matric number,
-- shared by every session. Without this step, uploading the real 2026/2027 students would replace the details of any
-- demo student with the same matric number, and the demo session would then show real names beside demo results.
-- Only students who appear in demo sessions and in no real session are changed. Safe to run twice.
begin;
create temporary table demo_student on commit drop as
  select s.matric from student s
  where s.matric not like 'D-%'
    and exists (select 1 from enrolment e where e.matric = s.matric and e.session like '% (demo)')
    and not exists (select 1 from enrolment e where e.matric = s.matric and e.session not like '% (demo)')
    and not exists (select 1 from result r where r.matric = s.matric and r.session not like '% (demo)');
insert into student (matric, name, gender) select 'D-' || s.matric, s.name, s.gender from student s join demo_student d using (matric);
update enrolment    set matric = 'D-' || matric where matric in (select matric from demo_student);
update result       set matric = 'D-' || matric where matric in (select matric from demo_student);
update student_term set matric = 'D-' || matric where matric in (select matric from demo_student);
update diagnostic   set matric = 'D-' || matric where matric in (select matric from demo_student);
update spm_result   set matric = 'D-' || matric where matric in (select matric from demo_student);
delete from student where matric in (select matric from demo_student);
refresh materialized view v_result;
refresh materialized view v_lecturer;
refresh materialized view v_diag;
refresh materialized view v_roster;
commit;
