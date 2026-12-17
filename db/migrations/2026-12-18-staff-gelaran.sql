-- Title printed after the signer's name on the sijil (Pengguna page, Gelaran box for Pengarah / Timbalan Pengarah).
-- Safe to run more than once.
alter table staff add column if not exists gelaran text;
update staff set gelaran = 'P.K.T' where jawatan = 'Timbalan Pengarah' and gelaran is null;
