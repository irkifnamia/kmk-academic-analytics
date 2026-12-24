-- GLAM programme participants (Kecemerlangan page, GLAM tab). Safe to run more than once.
-- One row per student and subject they joined GLAM for, per session and semester. The list itself is uploaded
-- (Data → Peserta GLAM) and is never kept in this repository.
create table if not exists glam_participant (
  session text not null references academic_session(code) on delete cascade on update cascade,
  term    int  not null check (term in (1,2)),
  subject text not null references subject(code),
  matric  text not null references student(matric) on delete cascade on update cascade,
  primary key (session, term, subject, matric)
);
