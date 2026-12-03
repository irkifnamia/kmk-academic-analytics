-- Reference data (from DATASET_MAD: GRED-NG-POINT, REF 2, REF 3, REF 6, REF 8)
insert into grade_scale (grade, ng, point, is_pass) values
 ('A',4.00,10,true),('A-',3.67,9,true),('B+',3.33,8,true),('B',3.00,7,true),
 ('B-',2.67,6,true),('C+',2.33,5,true),('C',2.00,4,true),('C-',1.67,3,false),
 ('D+',1.33,2,false),('D',1.00,1,false),('F',0.00,0,false)
on conflict (grade) do update set ng=excluded.ng, point=excluded.point, is_pass=excluded.is_pass;

insert into spm_grade_map values
 ('A+','A'),('A','A'),('A-','A-'),('B+','B+'),('B','B'),('C+','B-'),
 ('C','C+'),('D','C'),('E','C-'),('G','F'),('F','F')
on conflict (spm_grade) do update set pspm_grade=excluded.pspm_grade;

insert into achievement_band values
 (-99,'D','SEDERHANA'),(-0.33,'C','BAIK'),(0,'B','SANGAT BAIK'),
 (0.33,'A','CEMERLANG 2'),(0.67,'A*','CEMERLANG 1')
on conflict (min_score) do update set code=excluded.code, label=excluded.label;

insert into jabatan values ('SAINS'),('MATEMATIK'),('SASTERA IKHTISAS') on conflict do nothing;

insert into unit values
 ('BIOLOGI','SAINS'),('FIZIK','SAINS'),('KIMIA','SAINS'),
 ('MATEMATIK','MATEMATIK'),('SAINS KOMPUTER','MATEMATIK'),
 ('EKONOMI','SASTERA IKHTISAS'),('PENGURUSAN PERNIAGAAN','SASTERA IKHTISAS'),
 ('PERAKAUNAN','SASTERA IKHTISAS')
on conflict (code) do update set jabatan=excluded.jabatan;

insert into subject (code, unit, counted) values
 ('SB','BIOLOGI',true),('DB','BIOLOGI',true),
 ('SP','FIZIK',true),('DP','FIZIK',true),
 ('SK','KIMIA',true),('DK','KIMIA',true),
 ('SM','MATEMATIK',true),('AM','MATEMATIK',true),('DM','MATEMATIK',true),
 ('SC','SAINS KOMPUTER',true),('DC','SAINS KOMPUTER',true),
 ('CP','SAINS KOMPUTER',true),('CD','SAINS KOMPUTER',true),('CT','SAINS KOMPUTER',true),
 ('AE','EKONOMI',true),('AP','PENGURUSAN PERNIAGAAN',true),('AA','PERAKAUNAN',true),
 ('DE',null,false)
on conflict (code) do update set unit=excluded.unit, counted=excluded.counted;

insert into programme values ('SDS'),('SES') on conflict do nothing;

insert into jurusan values
 ('SAINS HAYAT'),('SAINS FIZIKAL'),('SAINS TEKNOLOGI'),('SAINS KOMPUTER'),('PERAKAUNAN')
on conflict do nothing;

insert into aliran (code, jurusan, programme, stage) values
 ('M001','SAINS HAYAT','SDS','1|2'),('M002','SAINS FIZIKAL','SDS','1|2'),
 ('M014','SAINS TEKNOLOGI','SDS','1|2'),('M010','SAINS KOMPUTER','SDS','1|2'),
 ('M003','PERAKAUNAN','SDS','1|2'),
 ('M021','SAINS HAYAT','SES','1|2'),('M022','SAINS FIZIKAL','SES','1|2'),
 ('M024','SAINS TEKNOLOGI','SES','1|2'),
 ('M031','SAINS HAYAT','SES','3|4'),('M032','SAINS FIZIKAL','SES','3|4'),
 ('M034','SAINS TEKNOLOGI','SES','3|4')
on conflict (code) do update set jurusan=excluded.jurusan, programme=excluded.programme, stage=excluded.stage;


insert into tov_map (subject, spm_subject) values
 ('SB','BIOLOGI'),('DB','BIOLOGI'),('SK','KIMIA'),('DK','KIMIA'),('SP','FIZIK'),('DP','FIZIK'),
 ('SM','MATEMATIK TAMBAHAN'),('DM','MATEMATIK TAMBAHAN'),('SC','MATEMATIK TAMBAHAN'),('DC','MATEMATIK TAMBAHAN'),
 ('CD','MATEMATIK TAMBAHAN'),('CP','MATEMATIK TAMBAHAN'),('CT','MATEMATIK TAMBAHAN'),
 ('AM','MATEMATIK'),('AA','PRINSIP PERAKAUNAN'),('AE','EKONOMI'),('AP','PERNIAGAAN')
on conflict (subject) do update set spm_subject = excluded.spm_subject;

insert into academic_session (code, is_current) values ('2026/2027', true) on conflict do nothing;

-- Official mark-to-grade scale (Format Keputusan STPM / Matrikulasi)
insert into diag_scale values
 ('A',80),('A-',75),('B+',70),('B',65),('B-',60),('C+',55),('C',50),('C-',45),('D+',40),('D',35),('F',0)
on conflict (grade) do update set min_mark = excluded.min_mark;
