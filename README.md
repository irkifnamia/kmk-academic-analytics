# KMK Academic Analytics Site

Staff-only hub for student, lecturer and exam performance analysis at Kolej Matrikulasi Kedah.

**Stack:** Next.js 16 (Vercel) · Postgres (Neon) · GitHub

## Environment variables
| Key | Purpose |
|---|---|
| `DATABASE_URL` | Neon pooled connection string |
| `ACCESS_CODE` | Shared staff access code (gate) |
| `SESSION_SECRET` | Random string for signing cookies |

## Data flow
1. **Dataset induk** (`DATASET_MAD_xxxx.xlsx`): REF 1 profiles, sheet A TOV, REF 3 classes, REF 4 lecturer × class, REF 5 BMKPM benchmarks.
2. **Keputusan PSPM** (`result_pspm_*.xlsx`, BMKPM export): one sheet per aliran.

Upload both in *Import data* (admin). Re-uploading updates, never duplicates.

## Business rules
- PNGS = credit-weighted NG of counted subjects; credit = last digit of paper code. W papers and DE are excluded.
- TOV = SPM grade mapped via GRED-NG-POINT. ETR = one grade above TOV.
- Achievement score = NG PSPM − NG TOV → band A* (≥0.67), A (≥0.33), B (≥0), C (≥−0.33), D.
- Lecturer means: *asing* = own split group (e.g. H5T4(A)), *bersama* = combined base class.

Schema: `db/schema.sql`, reference data: `db/seed.sql`.
