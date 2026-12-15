-- Rename the demo session "2026/2027 (demo)" to "(demo)" and make the real 2026/2027 the current (default) session.
-- Every row keeps its data; only the session name changes. Safe to run twice: it does nothing once renamed.
-- academic_session's foreign keys have no ON UPDATE CASCADE, so the new session row is added first,
-- every table is moved to it, and then the old row is removed.
begin;
do $$
declare
  old_code constant text := '2026/2027 (demo)';
  new_code constant text := '(demo)';
begin
  if not exists (select 1 from academic_session where code = old_code) then
    raise notice 'No session %, nothing to rename.', old_code;
  else
    if exists (select 1 from academic_session where code = new_code) then
      raise exception 'Session % already exists; not merging into it.', new_code;
    end if;
    insert into academic_session (code, is_current) values (new_code, false);
    update class        set session = new_code where session = old_code;
    update enrolment    set session = new_code where session = old_code;
    update teaching     set session = new_code where session = old_code;
    update result       set session = new_code where session = old_code;
    update student_term set session = new_code where session = old_code;
    update benchmark    set session = new_code where session = old_code;
    update diagnostic   set session = new_code where session = old_code;
    update import_log   set session = new_code where session = old_code;
    delete from academic_session where code = old_code;
  end if;
  -- The demo session is never the default.
  if exists (select 1 from academic_session where code = '2026/2027') then
    update academic_session set is_current = (code = '2026/2027');
  else
    update academic_session set is_current = false where code like '%(demo)';
  end if;
end $$;
refresh materialized view v_result;
refresh materialized view v_lecturer;
refresh materialized view v_diag;
refresh materialized view v_roster;
commit;
