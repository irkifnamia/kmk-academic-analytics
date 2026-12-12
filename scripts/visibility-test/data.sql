insert into student values ('S1','ALI','L'),('S2','BAKAR','L'),('S3','CHONG','L'),('S4','DEVI','P'),('S5','ELLY','P'),('S6','FARAH','P');
insert into staff (id, code, name, unit, role) values
 (1,'ADM','ADMIN','MATEMATIK','admin'),
 (2,'SMA','LECT SM A','MATEMATIK','lecturer'),
 (3,'DMB','LECT DM B','MATEMATIK','lecturer'),
 (4,'SKA','LECT SK A','KIMIA','lecturer'),
 (5,'KUM','KU MATH','MATEMATIK','ketua_unit'),
 (6,'KUK','KU KIMIA','KIMIA','ketua_unit'),
 (7,'KJM','KJ MATH','MATEMATIK','ketua_jabatan'),
 (8,'MGT','PENGARAH',null,'management'),
 (9,'NON','NO CLASS','FIZIK','lecturer'),
 (10,'JKX','JK KECEMERLANGAN','MATEMATIK','lecturer');
update staff set committees = '{kecemerlangan}' where id = 10;
select setval('staff_id_seq', 20);
insert into class values ('2026/2027','A'),('2026/2027','B');
insert into enrolment select '2026/2027', t, m, 'M002', c from (values ('S1','A'),('S2','A'),('S3','A'),('S4','B'),('S5','B'),('S6','B')) x(m,c), generate_series(1,2) t;
-- class A: SM SK SP SB; class B: DM SK SP SB
insert into teaching select '2026/2027', t, cls, sub, st from (values ('A','SM',2),('B','DM',3),('A','SK',4),('B','SB',6),('A','SP',9),('B','SK',4)) x(cls,sub,st), generate_series(1,2) t;
-- KUK (KU Kimia) teaches SB class B -> own students S4-S6 (all subjects)
insert into result (session, exam, matric, subject, grade) select '2026/2027', e, m, s, g from (values
 ('S1','SM','A'),('S1','SK','A'),('S1','SP','A'),('S1','SB','A'),
 ('S2','SM','A'),('S2','SK','A'),('S2','SP','B+'),('S2','SB','A'),
 ('S3','SM','B'),('S3','SK','A'),('S3','SP','C'),('S3','SB','A-'),
 ('S4','DM','A'),('S4','SK','A'),('S4','SP','A'),('S4','SB','A'),
 ('S5','DM','A-'),('S5','SK','A'),('S5','SP','A'),('S5','SB','A'),
 ('S6','DM','C'),('S6','SK','B'),('S6','SP','A'),('S6','SB','D')) x(m,s,g), (values ('PSPM1'),('PSPM2')) y(e);
insert into spm_result select matric, sp, 'A+' from student, (values ('MATEMATIK TAMBAHAN'),('KIMIA'),('FIZIK'),('BIOLOGI')) x(sp) where matric in ('S1','S4');
insert into spm_result select m, sp, g from (values ('S2','MATEMATIK TAMBAHAN','A'),('S2','KIMIA','A'),('S2','FIZIK','A'),('S2','BIOLOGI','B'),
 ('S3','MATEMATIK TAMBAHAN','C'),('S3','KIMIA','A'),('S3','FIZIK','B'),('S3','BIOLOGI','A'),
 ('S5','MATEMATIK TAMBAHAN','A'),('S5','KIMIA','A'),('S5','FIZIK','A-'),('S5','BIOLOGI','A'),
 ('S6','MATEMATIK TAMBAHAN','B')) x(m,sp,g);
insert into student_term select '2026/2027', t, matric, 3.5 + 0.1*row_number() over (), 3.4 + 0.1*row_number() over () from student, generate_series(1,2) t;
insert into diagnostic (session, term, test, matric, subject, mark) values ('2026/2027',1,1,'S4','DM',82),('2026/2027',1,1,'S1','SM',90),('2026/2027',1,1,'S4','SK',70);
refresh materialized view v_result; refresh materialized view v_lecturer; refresh materialized view v_diag; refresh materialized view v_roster;
