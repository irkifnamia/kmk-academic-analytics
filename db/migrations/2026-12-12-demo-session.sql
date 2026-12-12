-- Rename the demo data session "2026/2027" to "2026/2027 (demo)".
-- The data loaded for 2026/2027 so far is demo data. It is kept as a reference under its own session name,
-- so the real 2026/2027 data can later be uploaded as a separate session ("2026/2027") without touching it.
-- Every row keeps its data; only the session name changes. Safe to run twice: it does nothing once renamed.
-- academic_session's foreign keys have no ON UPDATE CASCADE, so the new session row is added first,
-- every table is moved to it, and then the old row is removed.
begin;
do $$
declare
  old_code constant text := '2026/2027';
  new_code constant text := '2026/2027 (demo)';
begin
  if not exists (select 1 from academic_session where code = old_code) then
    raise notice 'No session %, nothing to rename.', old_code;
    return;
  end if;
  if exists (select 1 from academic_session where code = new_code) then
    raise exception 'Session % already exists; not merging into it.', new_code;
  end if;
  insert into academic_session (code, is_current) select new_code, is_current from academic_session where code = old_code;
  update class        set session = new_code where session = old_code;
  update enrolment    set session = new_code where session = old_code;
  update teaching     set session = new_code where session = old_code;
  update result       set session = new_code where session = old_code;
  update student_term set session = new_code where session = old_code;
  update benchmark    set session = new_code where session = old_code;
  update diagnostic   set session = new_code where session = old_code;
  update import_log   set session = new_code where session = old_code;
  delete from academic_session where code = old_code;
end $$;
refresh materialized view v_result;
refresh materialized view v_lecturer;
refresh materialized view v_diag;
refresh materialized view v_roster;
commit;
