-- Kelas page: a record of class changes.
--   pelajar:   a student's class changed within the same semester (upload or correction). Logged by a trigger on enrolment.
--   pensyarah: the lecturer(s) of a class × subject changed within the same semester. Logged by the Mengajar upload
--              (it replaces a semester's teaching list, so it compares before and after; see lib/classLog.ts).
-- Changes between Sem I and Sem II need no record: they are read straight from enrolment and teaching.
-- Safe to run twice.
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
