# KMK Academic Analytics Site

Staff-only hub for student, lecturer and exam performance analysis at Kolej Matrikulasi Kedah.

**Stack:** Next.js 16 (Vercel) · Postgres (Neon) · GitHub

## Environment variables
| Key | Purpose |
|---|---|
| `DATABASE_URL` | Neon pooled connection string |
| `SESSION_SECRET` | Random string for signing login cookies |

## Login
Staff log in with a code (3-letter name initials, e.g. `AFJ`) and password. The first password is their IC number; changing it is optional (Kata laluan page). Passwords are stored as scrypt hashes.

Roles: **Admin** (everything + data), **Pengurusan** (Pengarah/TP: everything), **Ketua Jabatan** (units in own jabatan), **Ketua Unit** (own unit), **Pensyarah** (own classes; others anonymised).

Individual results (lib/students.ts `resultScope`, enforced in SQL on every page and download): a Pensyarah sees the subjects they teach for all students and every subject of students in classes they teach; Ketua Unit, Ketua Jabatan, Pengurusan, Admin and JK Kecemerlangan members see every student and every subject, including on Kecemerlangan (lib/session.ts `boardUnits` gives KU and KJ every unit there). Lecturers by name (lib/session.ts `staffScope`): KU their own unit, KJ their own jabatan. Role tests: `scripts/visibility-test/run.sh` (made-up data, scratch database only).

Pengguna page (admin): columns Kod, Nama, Kata laluan, Peranan & unit (next to JK), JK, Status, Paparan; the eye icon in Paparan is "Lihat sebagai" (view as).

Committees (admin → Pengguna, JK column): JK XPRO (unit), Ketua JK XPRO, JK Kecemerlangan, JK Sijil. XPRO certificates and the official recipient list live at `/sijil` and `/sijil/senarai` (old `/xpro/sijil`, `/xpro/senarai` redirect there): Admin, Pengurusan and JK Sijil only (lib/session.ts `canSijil`), every unit. The XPRO page has no sijil or recipient-list buttons or card for any role; those are only on `/sijil`. `/sijil` is laid out like XPRO: filters for PSPM semester, sistem, subjek and jurusan (multi-select), then the Download sijil and Senarai penerima buttons in the XPRO button style. The filters choose whose certificates show; a lecturer's certificates still list all of that lecturer's awards for the semester, and the recipient list takes the same filters. JK XPRO, KU and KJ keep the XPRO page and slips. Each certificate is A4 with a navy frame and gold rules; its background art (navy and gold ribbons top-left and bottom-right, fine gold line waves top-right and bottom-left) is the SVG in `components/CertDecor.tsx`. Under the name the certificate reads "pensyarah bagi subjek", then one bold line with the unit name and subject code, the exam and the session ("Matematik (SM) · PSPM II/IV · Sesi 2026/2027", or PSPM I/III; the longest, "Pengurusan Perniagaan (AP)", fits on one line at 13pt), then "telah menerima anugerah berikut"; the space saved goes to the Pengarah's signature (at least 22mm above the signature line); each lecturer gets up to two certificates: one for Emas / Opal / Amethyst (lines read award · reason · sistem with semester, e.g. "Emas · Melebihi Min BMKPM · SDS Semester 2"; reasons Emas "Melebihi Min BMKPM", Opal "Lonjakan Cemerlang", Amethyst "Mencapai Lonjakan") and one for Sapphire, with one full line per jurusan, each with its own medal ("Sapphire · Lima Min Tertinggi Dalam Jurusan · Jurusan Sains Hayat · SES Semester 4"). A lecturer with only one kind gets only that certificate. Each kind is numbered in its own series. "Download semua sijil" prints each lecturer's two certificates one after the other (Emas / Opal / Amethyst first), by name; the count line shows certificates, lecturers and the split by kind. The award list is always 11pt and may run up to 172mm wide (5mm past the text column each side), so the longest Sapphire line stays on one line; a longer line continues on a second line under the text, not the medal. Sistem labels: PSPM I/III prints "SDS Semester 1", "SES Semester 1" (SES 1|2) and "SES Semester 3" (SES 3|4); PSPM II/IV prints Semester 2, 2 and 4. An identical line prints once. Filters and the recipient list keep the short sistem names. If a lecturer's awards span more than one subject, all subjects are listed (joined with "dan") and each award line names its subject too. Spacing tightens in two steps (6+ and 9+ award lines) so the signature stays inside the frame.

Filters: sistem, subject, jurusan, unit, jabatan, class, programme, grade and gabungan filters take several choices (components/MultiSelect.tsx; one URL param, comma-separated, empty = all; SQL via lib/multi.ts `anyOf`). Session and semester stay single. The session picker always shows, even when there is only one session. The Unit page has two gabungan filters, TOV (`gt`) and PSPM (`gp`): 4A, 3A near miss, and each full combination (e.g. 3A 1B+). A full combination only matches students whose four subjects the viewer may see (`full_view` in lib/unit.ts), so the filter can't reveal hidden grades. Trend (`/trends`, queries in lib/trend.ts) filters by session, unit (`u`), subject (`sub`, choices limited to the chosen units), sistem (`sis`) and jurusan (`jur`); every chart follows them. Subject figures (NG, capai sasaran, diagnostik) count only the chosen subjects; PNGS is per student, so unit / subject keep students who sit one of those subjects that semester, as on the PSPM page. Trend figures are college-wide with no names, the same for every role, like the PSPM page; the subject links go to the student list with its own scope. Role tests: scripts/visibility-test/run.sh.

First admin: `npx tsx scripts/admin-sql.mts CODE "FULL NAME" IC` prints the SQL to run once.

## Data (per session, admin → Data)
Pick or create a session, then upload each dataset. No TOV means no target: the target is one grade above the TOV and is left empty when there is no TOV (migration db/migrations/2026-12-14-no-tov-no-target.sql). Slips leave students without TOV out of the TOV and SASARAN tables with a note, and a slip perancangan where nobody has a TOV is not drawn (a notice names the missing source, e.g. SPM). Session codes are `YYYY/YYYY`; a code ending " (demo)" (e.g. `2026/2027 (demo)`) is demo data kept for reference (lib/sessionName.ts). Demo sessions refuse uploads (api/import, api/diagnostic), sort after real sessions (`SESSION_ORDER`), are compared only with other demo sessions on Trend, get "-demo" in download filenames, and their sijil numbers end in "D". Creating the real `2026/2027` makes a separate, empty session. The one-off migrations in db/migrations rename the old demo session (`2026-12-12-demo-session.sql`) and optionally move demo students to "D-" matric numbers (`2026-12-12-demo-matric.sql`) so a real upload with the same matric numbers cannot overwrite demo names, gender or SPM grades. Every dataset has a downloadable template; KMK's own exports (student list, lecturer-class list) and BMKPM result files are accepted as-is.

Diagnostik: up to three tests per semester (D1, D2, D3; `diagnostic.test` 1–3). D3 columns, lines and filters appear only once D3 marks exist for that view. There is no Diagnostik ranking (Kedudukan) any more; the Unit page ranks classes and lecturers on TOV and PSPM only. The Diagnostik page has two views: Analisis markah, and Status markah (`?v=status&d=1..3`, app/diagnostic/Status.tsx), which lists every class × subject that has a lecturer (teaching × enrolment, the same list as the upload template) as Lengkap / Separa / Belum, grouped by class, lecturer, subject and unit, plus the students still without a mark. Scope: lecturer = own classes, Ketua Unit = unit, Ketua Jabatan = jabatan, Akses Pelajar sees no lecturer names. Migration: db/migrations/2026-12-14-diagnostik-3.sql (also adds dummy D3 to the demo session). D3 is KMK's Ultimate Spark. The same tracker (components/GradeStatus.tsx, kind diag / tov / pspm) is the Status view of the TOV page (`/tov?v=status`, has a row in v_tov; shows the expected source when missing) and the PSPM page (`/exam?v=status`, has a row in result; Sem II / IV opens before its PSPM is out). Combined upload: choosing "D1 + D2 + D3" (test 0) reads one file with a column per test (DIAGNOSTIK 1/2/3 or ULTIMATE SPARK) and saves all three; a workbook over 3 MB is cut down in the browser first (lib/xlsxLite.ts reads only the marks sheet with the browser's DecompressionStream, then only the matric, subject and mark columns are sent as CSV), which keeps big progress files under Vercel's request size limit. Text in a mark cell (TH, MC, KELUAR, PINDAH, #N/A) is counted in the preview and not saved.

| Dataset | Scope | Notes |
|---|---|---|
| Pelajar | session | aliran derived from system + class letter if missing; MS25.. students in H/F/K = SES Sem III |
| Keputusan SPM | student | gives TOV through the Rujukan TOV map |
| Pensyarah | all | creates logins; re-upload never resets passwords |
| Pensyarah × kelas | session | W/DE/HQ ignored; "copy Sem 1 → Sem 2" button |
| PSPM Sem I & III / II & IV | session | BMKPM workbook as received |
| BMKPM national means | session | for KMK vs BMKPM |
| Rujukan | all | subjects, units, jabatan, TOV map, aliran |

## Business rules
- PNGS = credit-weighted NG of counted subjects; credit = last digit of paper code. W papers and DE excluded.
- TOV = SPM grade (mapped subject) → PSPM scale via `spm_grade_map`. ETR = one grade above TOV.
- Achievement score = NG PSPM − NG TOV → band A* (≥0.67), A (≥0.33), B (≥0), C (≥−0.33), D.

Schema: `db/schema.sql`, reference data: `db/seed.sql`.
