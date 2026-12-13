-- Diagnostik 3: allow test 3, then give the demo session dummy D3 marks (D2 mark ± a few points) so D3 shows in the demo.
alter table diagnostic drop constraint if exists diagnostic_test_check;
alter table diagnostic add constraint diagnostic_test_check check (test in (1, 2, 3));
insert into diagnostic (session, term, test, matric, subject, mark, by_user, updated_at)
select d.session, d.term, 3, d.matric, d.subject,
       greatest(0, least(100, round(d.mark + 2 + (random() + random() + random() - 1.5) * 12))), d.by_user, now()
from diagnostic d where d.session = '2026/2027 (demo)' and d.test = 2
on conflict (session, term, test, matric, subject) do nothing;
-- Demo only: leave some Sem II / IV D3 classes empty or half-filled so the Status markah view has something to show
delete from diagnostic d using enrolment e
where d.session = '2026/2027 (demo)' and d.term = 2 and d.test = 3
  and e.session = d.session and e.term = d.term and e.matric = d.matric
  and (abs(hashtext(e.class || d.subject)) % 8 = 0
       or (abs(hashtext(e.class || d.subject)) % 8 = 1 and abs(hashtext(d.matric)) % 2 = 0));
refresh materialized view v_diag;
refresh materialized view v_roster;
