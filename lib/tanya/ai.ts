import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { q } from "../db";
import { seesDemo, ROLE_LABEL, type User } from "../session";
import { NOT_DEMO, SESSION_ORDER } from "../sessionName";
import { SISTEM } from "../awards";
import { tablesDoc } from "./tables";
import { TanyaError, type Answer } from "./run";

/**
 * Tanya data: the two AI calls. Only the question, the table and column layout, and code lists (sessions, subjects,
 * units, sistem, jurusan) go to the AI for a query; a report (laporan) also sends the answer's totals and percentages,
 * never names or matric numbers (checked in app/api/tanya/laporan). KAAS runs every query itself.
 */

export const MODEL = () => process.env.ANTHROPIC_MODEL?.trim() || "claude-sonnet-5-5";
export const aiReady = () => !!process.env.ANTHROPIC_API_KEY?.trim();
export const NO_KEY = "Tanya data belum diaktifkan: kunci API Claude (ANTHROPIC_API_KEY) belum ditetapkan di Vercel. Hubungi admin KAAS.";

/** Models that may hand a refused request to another model on Anthropic's side (server-side fallback). */
const WITH_FALLBACK = /^claude-(sonnet-5-5|opus-5-5|opus-5|fable-5-1|fable-5-2)$/;
/** Models that take an effort level. */
const WITH_EFFORT = /^claude-(fable|mythos|opus-4-[5-9]|opus-5|sonnet-5|sonnet-4-6|haiku-5)/;

type Schema = Record<string, unknown>;

async function callJson<T>(system: string, user: string, schema: Schema, effort: "low" | "medium", maxTokens: number): Promise<T> {
  const key = process.env.ANTHROPIC_API_KEY?.trim();
  if (!key) throw new TanyaError(NO_KEY, 503);
  const client = new Anthropic({ apiKey: key, timeout: 55_000, maxRetries: 1 });
  const model = MODEL();
  try {
    const msg = await client.beta.messages.create({
      model, max_tokens: maxTokens,
      system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: user }],
      output_config: { ...(WITH_EFFORT.test(model) ? { effort } : {}), format: { type: "json_schema", schema } },
      ...(WITH_FALLBACK.test(model) ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
    });
    if (msg.stop_reason === "refusal") throw new TanyaError("AI tidak dapat menjawab soalan ini. Cuba tulis semula soalan dengan cara lain.");
    if (msg.stop_reason === "max_tokens") throw new TanyaError("Jawapan AI terlalu panjang. Cuba soalan yang lebih kecil.");
    const text = msg.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
    return JSON.parse(text) as T;
  } catch (e) {
    if (e instanceof TanyaError) throw e;
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError)
      throw new TanyaError("Kunci API Claude tidak sah atau tiada kebenaran. Hubungi admin KAAS.", 503);
    if (e instanceof Anthropic.RateLimitError) throw new TanyaError("Terlalu banyak permintaan kepada AI sekarang. Cuba lagi sebentar.", 429);
    if (e instanceof Anthropic.NotFoundError) throw new TanyaError(`Model AI "${model}" tidak dijumpai. Hubungi admin KAAS (ANTHROPIC_MODEL).`, 503);
    if (e instanceof Anthropic.APIConnectionTimeoutError) throw new TanyaError("AI mengambil masa terlalu lama. Cuba lagi.", 504);
    if (e instanceof Anthropic.APIError) { console.error("[tanya] AI error", e.status, e.message); throw new TanyaError("AI tidak dapat dihubungi sekarang. Cuba lagi sebentar.", 502); }
    if (e instanceof SyntaxError) throw new TanyaError("Jawapan AI tidak dapat dibaca. Cuba lagi.", 502);
    throw e;
  }
}

/** Code lists the AI needs to write correct filters. No student or lecturer data. */
async function refs(u: User): Promise<string> {
  const demo = await seesDemo();
  const [sessions, subjects, jurusan] = await Promise.all([
    q<{ code: string; is_current: boolean }>(`select code, is_current from academic_session ${demo ? "" : `where ${NOT_DEMO}`} order by ${SESSION_ORDER}`),
    q<{ code: string; unit: string | null; jabatan: string | null }>(`select s.code, s.unit, u.jabatan from subject s left join unit u on u.code = s.unit where s.counted order by s.code`),
    q<{ code: string }>(`select code from jurusan order by code`),
  ]);
  const cur = sessions.find((s) => s.is_current)?.code ?? sessions.find((s) => !s.code.includes("(demo)"))?.code ?? sessions[0]?.code;
  const me = [`role: ${ROLE_LABEL[u.role]}`, u.unit && `unit: ${u.unit}`, u.jabatan && `jabatan: ${u.jabatan}`,
    u.role !== "akses_pelajar" && `own lecturer code (kod_pensyarah) for questions about "saya"/"kelas saya": ${u.code}`].filter(Boolean).join("; ");
  return [
    `Today: ${new Date().toISOString().slice(0, 10)}`,
    `Sessions (newest first): ${sessions.map((s) => s.code).join(", ")}. Current session: ${cur ?? "none"}. Use the current session when the question names none.`,
    `Subjects (subjek -> unit / jabatan): ${subjects.map((s) => `${s.code}->${s.unit ?? "-"}/${s.jabatan ?? "-"}`).join(", ")}`,
    `Sistem labels: ${Object.entries(SISTEM).map(([k, v]) => `${k} (called "${v}")`).join(", ")}`,
    `Jurusan: ${jurusan.map((j) => j.code).join(", ")}`,
    `The person asking: ${me}`,
  ].join("\n");
}

const QUERY_SYSTEM = (doc: string) => `You turn questions from staff of Kolej Matrikulasi Kedah (KMK) into one PostgreSQL SELECT query over the tables below. The staff write in Malay (sometimes English). KAAS runs your query itself and shows the answer as a table and a chart.

Tables (already limited to what this person may see; use only these, never schema names or system tables):
${doc}

Terms: Sem I/III = semester 1, Sem II/IV = semester 2. PSPM1 is the semester 1 exam, PSPM2 the semester 2 exam. NG = nilai gred (grade value), "purata NG"/"min NG" = avg(ng). "Lulus" = pass (lulus = true). "Gred A" usually means A, sometimes "A dan A-" when the question says so. TOV = starting grade, ETR/sasaran = target grade; "capai sasaran" = ng >= ng_sasaran. Lonjakan = ng - ng_tov. BMKPM = national benchmark (penanda_aras.ng_bmkpm). Kelas codes are short like S1, M12.

Rules for the query:
- One SELECT (or WITH ... SELECT). No semicolon, no comments, no double quotes, no $ signs, no backslashes.
- Only these functions: count sum avg min max round coalesce nullif greatest least abs ceil floor trunc stddev variance percentile_cont percentile_disc mode rank dense_rank row_number ntile lag lead first_value last_value cume_dist percent_rank upper lower initcap length substring substr left right trim concat concat_ws replace split_part string_agg array_agg to_char to_number bool_and bool_or extract date_part power sqrt mod sign position strpos lpad rpad, plus CAST and CASE. Cast with ::numeric before round(x, 2).
- Name every output column with a plain lowercase Malay alias using underscores, e.g. bil_pelajar, peratus_lulus, purata_ng. Percentages as 0-100 rounded to 1 decimal place.
- Prefer totals, averages and percentages grouped by something (kelas, subjek, unit, sistem, sesi) over long lists. Only list individual students or lecturers when the question asks for a list. Keep lists under 1000 rows and order them sensibly.
- A lecturer's results: join pengajaran to keputusan on sesi, semester, kelas and subjek.
- Filter text columns with exact codes from the lists you are given.

If the question cannot be answered from these tables, or asks to change data, set boleh to false and explain why in sebab (Malay, one or two sentences), with sql empty.
Otherwise set boleh true, sebab empty, write the query in sql, a short Malay title in tajuk, and in penjelasan one or two Malay sentences saying what the answer counts (including any assumption you made, e.g. which session).
Chart (carta): jenis bar for comparing groups, line for change over sessions or semesters, pie only for parts of one whole with at most 8 slices, tiada when a chart would not help (e.g. a list of names). x = the output column for categories; y = one or more numeric output columns to plot.`;

const QUERY_SCHEMA: Schema = {
  type: "object", additionalProperties: false,
  required: ["boleh", "sebab", "sql", "tajuk", "penjelasan", "carta"],
  properties: {
    boleh: { type: "boolean" }, sebab: { type: "string" }, sql: { type: "string" }, tajuk: { type: "string" }, penjelasan: { type: "string" },
    carta: {
      type: "object", additionalProperties: false, required: ["jenis", "x", "y"],
      properties: { jenis: { type: "string", enum: ["bar", "line", "pie", "tiada"] }, x: { type: "string" }, y: { type: "array", items: { type: "string" } } },
    },
  },
};
export type Plan = { boleh: boolean; sebab: string; sql: string; tajuk: string; penjelasan: string; carta: { jenis: "bar" | "line" | "pie" | "tiada"; x: string; y: string[] } };

/** Ask the AI for a query. On a second try, `retry` holds the earlier query and why KAAS could not run it. */
export async function planQuery(u: User, question: string, retry?: { sql: string; error: string }): Promise<Plan> {
  const parts = [await refs(u), `Question: ${question}`];
  if (retry) parts.push(`Your earlier query could not be run.\nQuery:\n${retry.sql}\nProblem: ${retry.error}\nWrite a corrected query.`);
  return callJson<Plan>(QUERY_SYSTEM(tablesDoc(u)), parts.join("\n\n"), QUERY_SCHEMA, "medium", 8000);
}

const REPORT_SYSTEM = `You write short reports in Malay (Bahasa Melayu, formal but plain) for staff of Kolej Matrikulasi Kedah (KMK), from a table of totals and percentages that KAAS worked out. Use only the figures in the table: never invent numbers, never guess causes as facts. Quote the key figures exactly as given (you may round to 1 or 2 decimal places). If the table is too thin for a finding, say so.
Terms: NG = nilai gred (0.00-4.00), PSPM1/PSPM2 = semester 1/2 exam, TOV = starting grade, sasaran = target grade, BMKPM = national benchmark, lonjakan = NG minus NG TOV.
Return: tajuk (report title), ringkasan (2-3 sentences), dapatan (3-6 findings, one sentence each, each with its figures), cadangan (2-4 practical suggestions for lecturers or the unit, worded as suggestions), nota (one sentence on what the figures cover, e.g. session and semester, or empty).`;

const REPORT_SCHEMA: Schema = {
  type: "object", additionalProperties: false, required: ["tajuk", "ringkasan", "dapatan", "cadangan", "nota"],
  properties: {
    tajuk: { type: "string" }, ringkasan: { type: "string" },
    dapatan: { type: "array", items: { type: "string" } }, cadangan: { type: "array", items: { type: "string" } }, nota: { type: "string" },
  },
};
export type Report = { tajuk: string; ringkasan: string; dapatan: string[]; cadangan: string[]; nota: string };

/** Ask the AI for a report on an answer that holds totals only (checked by the caller). */
export async function writeReport(question: string, title: string, a: Answer): Promise<Report> {
  const cell = (v: unknown) => (v === null ? "" : typeof v === "boolean" ? (v ? "ya" : "tidak") : String(v).replace(/[\t\n]/g, " "));
  const table = [a.columns.join("\t"), ...a.rows.map((r) => r.map(cell).join("\t"))].join("\n");
  return callJson<Report>(REPORT_SYSTEM, `Question asked: ${question}\nAnswer title: ${title}\n\nTable (tab-separated):\n${table}`, REPORT_SCHEMA, "low", 6000);
}
