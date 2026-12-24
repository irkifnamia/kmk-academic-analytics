import { requireUser } from "@/lib/session";
import { q } from "@/lib/db";
import { PageHeader, Card } from "@/components/ui";
import Security from "@/components/Security";
import GuideVideo from "@/components/GuideVideo";

export const dynamic = "force-dynamic";
export const metadata = { title: "Panduan" };

const SECTIONS = [
  ["asas", "Gred dan NG"],
  ["tov", "TOV dan Sasaran"],
  ["lonjakan", "Lonjakan dan band"],
  ["beza", "Beza lonjakan"],
  ["kekal", "Kekal A"],
  ["prestasi", "Prestasi min dan lonjakan"],
  ["kad", "Kad dan peratus"],
  ["diagnostik", "Diagnostik"],
  ["unit", "Halaman unit"], ["jk", "XPRO dan Kecemerlangan"],
  ["sistem", "Sistem dan semester"],
  ["tanya", "Tanya data"],
  ["paparan", "Siapa nampak apa"],
  ["keselamatan", "Keselamatan dan privasi"],
  ["muatnaik", "Muat naik data"],
] as const;

function Formula({ children }: { children: React.ReactNode }) {
  return <p className="my-3 rounded-lg bg-paper px-4 py-3 font-medium text-navy-900">{children}</p>;
}
function Eg({ children }: { children: React.ReactNode }) {
  return (
    <div className="mt-3 rounded-lg border border-navy-100 px-4 py-3 text-sm">
      <p className="mb-1 font-semibold text-navy-700">Contoh</p>
      {children}
    </div>
  );
}
function Term({ t, children }: { t: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 border-t border-navy-50 py-2.5 first:border-t-0 sm:grid-cols-[9rem_1fr] sm:gap-4">
      <dt className="font-semibold text-navy-900">{t}</dt>
      <dd className="text-ink">{children}</dd>
    </div>
  );
}
function Sec({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <div id={id} className="scroll-mt-20">
      <Card title={title}><div className="max-w-3xl space-y-2 text-sm leading-relaxed">{children}</div></Card>
    </div>
  );
}

const VIDEOS = {
  pensyarah: { id: "ZKyZUFFBvRs", title: "Panduan Pensyarah", poster: "/guide/pensyarah.jpg", who: "Pensyarah, Ketua Unit, JK XPRO, JK Kecemerlangan, JK Sijil",
    chapters: [
      { at: 14, label: "Pensyarah: Ringkasan, TOV, PSPM, Unit, Prestasi saya, Kelas, Pelajar, Diagnostik dan telefon" },
      { at: 290, label: "Ketua Unit" },
      { at: 350, label: "JK XPRO" },
      { at: 423, label: "JK Kecemerlangan" },
      { at: 461, label: "JK Sijil" },
    ] },
  pengurusan: { id: "IvJ3H8gKJK4", title: "Panduan Pengurusan", poster: "/guide/pengurusan.jpg", who: "Pengarah, Timbalan Pengarah, Ketua Jabatan",
    chapters: [
      { at: 14, label: "Pengarah dan Timbalan Pengarah: log masuk" },
      { at: 26, label: "Gambaran kolej: Ringkasan, TOV, PSPM dan Trend" },
      { at: 138, label: "Pensyarah dan unit" },
      { at: 240, label: "Diagnostik, Kelas dan Pelajar" },
      { at: 334, label: "Anugerah XPRO, Kecemerlangan dan Sijil" },
      { at: 391, label: "Ketua Jabatan" },
    ] },
  diagnostik: { id: "sQkRiFzBThc", title: "Panduan Diagnostik", poster: "/guide/diagnostik.jpg", who: "Pensyarah, Ketua Unit, JK Kecemerlangan",
    chapters: [
      { at: 5, label: "Log masuk dan buka Muat naik diagnostik" },
      { at: 34, label: "Pilih semester dan ujian (D1, D2, D3)" },
      { at: 44, label: "Muat turun templat berisi nama pelajar" },
      { at: 54, label: "Isi markah dalam Excel dan simpan" },
      { at: 113, label: "Muat naik, Pratonton, Sahkan & simpan" },
      { at: 143, label: "Semak status markah" },
      { at: 172, label: "Tambah atau betulkan markah (muat naik semula)" },
      { at: 203, label: "Fail gabungan D1 + D2 + D3, Ketua Unit dan JK Kecemerlangan" },
    ] },
};

export default async function GuidePage() {
  const user = await requireUser();
  // Every user sees all three videos; each lists its sections so viewers can jump to their own role
  const videos = [VIDEOS.pensyarah, VIDEOS.pengurusan, VIDEOS.diagnostik];
  const [grades, bands, diag, tov] = await Promise.all([
    q<{ grade: string; ng: string; is_pass: boolean }>(`select grade, ng, is_pass from grade_scale order by point desc`),
    q<{ min_score: string; code: string; label: string }>(`select min_score, code, label from achievement_band order by min_score desc`),
    q<{ grade: string; min_mark: number; max_mark: number }>(
      `select grade, min_mark, coalesce(lag(min_mark) over (order by min_mark desc) - 1, 100) max_mark from diag_scale order by min_mark desc`),
    q<{ spm_subject: string; subjects: string }>(
      `select spm_subject, string_agg(subject, ', ' order by subject) subjects from tov_map where subject in ('SB','SK','SM','SP','DB','DK','DM','DP') group by spm_subject order by spm_subject`),
  ]);
  const ng = (g: string) => Number(grades.find((x) => x.grade === g)?.ng ?? 0).toFixed(2);

  return (
    <div>
      <PageHeader title="Panduan" />

      <div id="video" className="no-print mb-6 scroll-mt-20">
        <Card title="Video panduan" hint="Tiga video dengan sari kata: Panduan Pensyarah (9 minit), Panduan Pengurusan (7½ minit) dan Panduan Diagnostik (4 minit, cara muat naik markah dan semak status markah). Tekan masa di bawah video untuk terus ke bahagian anda. Data dalam video ialah data contoh.">
          <div className={videos.length > 1 ? "grid gap-6 md:grid-cols-2" : "max-w-3xl"}>
            {videos.map((v) => <GuideVideo key={v.id} {...v} />)}
          </div>
        </Card>
      </div>

      {/* The terms and calculations start here, under the videos */}
      <p className="mb-4 text-sm text-muted">Maksud istilah dan cara setiap nombor di laman ini dikira.</p>

      <div className="lg:grid lg:grid-cols-[13rem_1fr] lg:gap-6">
        <nav aria-label="Kandungan" className="no-print mb-4 lg:mb-0">
          <div className="card-tight flex gap-2 overflow-x-auto lg:sticky lg:top-6 lg:flex-col lg:gap-0.5 lg:overflow-visible">
            {SECTIONS.map(([id, label]) => (
              <a key={id} href={`#${id}`} className="shrink-0 rounded-lg px-3 py-1.5 text-sm text-navy-700 hover:bg-paper">{label}</a>
            ))}
          </div>
        </nav>

        <div className="space-y-4">
          <Sec id="asas" title="Gred dan NG">
            <p>Setiap gred PSPM ditukar kepada <b>NG (nilai gred)</b>. Semua min, lonjakan dan perbandingan di laman ini dikira daripada NG, bukan daripada huruf gred.</p>
            <div className="my-3 overflow-x-auto">
              <table className="tbl text-sm">
                <thead><tr><th className="text-left">Gred</th>{grades.map((g) => <th key={g.grade}>{g.grade}</th>)}</tr></thead>
                <tbody><tr><td className="text-left font-medium">NG</td>{grades.map((g) => <td key={g.grade} className={g.is_pass ? "" : "text-kred-600"}>{Number(g.ng).toFixed(2)}</td>)}</tr></tbody>
              </table>
            </div>
            <p className="hint">Merah: gred di bawah C (tidak lulus).</p>
            <dl className="mt-2">
              <Term t="Min NG">Purata NG sekumpulan keputusan (kelas, subjek, program atau KMK). Contoh: A, B+ dan C → ({ng("A")} + {ng("B+")} + {ng("C")}) ÷ 3 = {((+ng("A") + +ng("B+") + +ng("C")) / 3).toFixed(2)}.</Term>
              <Term t="Min KMK">Min NG semua pelajar KMK bagi subjek dan program yang sama, dalam semester yang sama.</Term>
              <Term t="Min BMKPM">Min NG peringkat kebangsaan bagi subjek dan program itu, seperti yang dikeluarkan oleh BMKPM (dimuat naik oleh admin). Dalam carta Min NG KMK vs Min NG BMKPM di Ringkasan, nama subjek berwarna hijau jika min KMK sama atau melepasi min BMKPM, dan merah jika di bawahnya.</Term>
              <Term t="PNGS">Purata nilai gred semester, seperti dalam keputusan rasmi PSPM.</Term>
              <Term t="PNGK">Purata nilai gred kumulatif, seperti dalam keputusan rasmi PSPM. Kedudukan pelajar disusun ikut PNGK dalam program yang sama.</Term>
              <Term t="Interpretasi">Gred tertinggi yang NG-nya tidak melebihi min. Contoh: min 3.50 → B+ (3.33), kerana A− (3.67) lebih tinggi daripada 3.50.</Term>
            </dl>
          </Sec>

          <Sec id="tov" title="TOV dan Sasaran">
            <p>Halaman <b>TOV</b> menunjukkan TOV setiap semester mengikut subjek, sumber (SPM, Diagnostik 1, PSPM I / III), jurusan, sistem dan aliran, dan boleh digunakan sebelum PSPM keluar.</p>
            <dl>
              <Term t="TOV">Gred permulaan pelajar bagi sesuatu subjek dalam sesuatu semester. Sumbernya bergantung pada semester dan jurusan.</Term>
            </dl>
            <div className="my-3 overflow-x-auto">
              <table className="tbl text-sm">
                <thead><tr><th className="text-left">Semester</th><th className="text-left">Jurusan</th><th className="text-left">Subjek</th><th className="text-left">Sumber TOV</th></tr></thead>
                <tbody>
                  <tr><td className="text-left" rowSpan={3}>I / III</td><td className="text-left">Sains Hayat, Sains Fizikal, Sains Teknologi (SDS, SES 1|2, SES 3|4)</td>
                    <td className="text-left">Fizik (SP, DP), Kimia (SK, DK), Biologi (SB, DB), Matematik (SM, DM)</td><td className="text-left font-medium">Gred SPM subjek berkaitan</td></tr>
                  <tr><td className="text-left">Sains Fizikal, Sains Teknologi</td><td className="text-left">Sains Komputer (SC, DC)</td><td className="text-left font-medium">Gred Diagnostik 1</td></tr>
                  <tr><td className="text-left">Perakaunan, Sains Komputer</td><td className="text-left">Semua subjek, termasuk AM dan SM</td><td className="text-left font-medium">Gred Diagnostik 1</td></tr>
                  <tr><td className="text-left">II / IV</td><td className="text-left">Semua</td><td className="text-left">Semua subjek</td><td className="text-left font-medium">Gred PSPM I / III subjek yang sama</td></tr>
                </tbody>
              </table>
            </div>
            <p className="mt-3 font-medium text-navy-900">Subjek SPM bagi TOV Sains (Semester I / III)</p>
            <div className="overflow-x-auto">
              <table className="tbl text-sm">
                <thead><tr><th className="text-left">Subjek SPM</th><th className="text-left">Kod subjek KMK</th></tr></thead>
                <tbody>{tov.map((t) => <tr key={t.spm_subject}><td className="text-left">{t.spm_subject}</td><td className="text-left">{t.subjects}</td></tr>)}</tbody>
              </table>
            </div>
            <p className="hint mt-1">Gred SPM ditukar ke skala PSPM. Gred Diagnostik 1 diperoleh daripada markah mengikut skala dalam bahagian Diagnostik.</p>
            <dl className="mt-3">
              <Term t="Tiada TOV">Pelajar yang tiada gred dari sumber di atas (contohnya tiada gred SPM, tiada markah Diagnostik 1, atau tidak menduduki PSPM I / III) ditanda <b>Tiada TOV</b>. Subjek itu tiada sasaran dan lonjakan, dan tidak dikira dalam peratus Capai sasaran. Pada slip pensyarah, pelajar tiada TOV tidak dikira dalam jadual TOV dan SASARAN, dan nota di bawah jadual menyatakan bilangannya serta sumber TOV yang belum ada. Jika tiada seorang pun pelajar ada TOV (contohnya keputusan SPM belum dimuat naik), slip perancangan subjek itu tidak dijana; mesej menerangkan sebabnya.</Term>
              <Term t="Status TOV dan Status PSPM">Halaman TOV dan PSPM ada butang <b>Analisis</b> dan <b>Status</b>. Status menunjukkan, bagi semester dipilih, kelas × subjek yang semua pelajarnya sudah ada TOV (atau gred PSPM): <b>Lengkap</b>, <b>Separa</b> atau <b>Belum</b>, dengan tab Kelas, Pensyarah, Subjek, Unit dan senarai pelajar yang belum ada. Bagi TOV, lajur Sumber menunjukkan dari mana TOV datang (SPM, Diagnostik 1 atau PSPM I / III); jika tiada, sumber yang dijangka (contohnya "Dijangka: Diagnostik 1" bermaksud markah D1 pelajar itu belum dimuat naik). Status PSPM Sem II / IV boleh dibuka sebelum keputusannya keluar. Skop sama seperti Status markah Diagnostik, kecuali JK Kecemerlangan melihat ikut peranan asal di sini. Halaman TOV dibuka pada TOV Sem I / III; pilih TOV Sem II / IV di penapis untuk semester kedua.</Term>
              <Term t="Sasaran">Gred sasaran pelajar: TOV semester itu naik satu gred (maksimum A). Contoh: TOV B → sasaran B+.</Term>
              <Term t="Capai sasaran">Pelajar yang gred PSPM sama atau lebih tinggi daripada sasaran. Hanya untuk PSPM; diagnostik tiada sasaran atau lonjakan. Dipaparkan sebagai peratus pelajar yang mempunyai TOV.</Term>
            </dl>
            <Eg>Pelajar Sains Hayat, subjek SK. Semester I: SPM Kimia A− → TOV A−, sasaran A. PSPM I mendapat B+. Semester II: TOV = B+ (PSPM I), sasaran A−.</Eg>
            <Eg>Pelajar Perakaunan, subjek AM. Semester I: Diagnostik 1 = 68% → B → TOV B, sasaran B+.</Eg>
          </Sec>

          <Sec id="lonjakan" title="Lonjakan dan band">
            <dl>
              <Term t="Lonjakan pelajar">Perubahan NG seorang pelajar dalam satu subjek, dari TOV ke PSPM.</Term>
            </dl>
            <Formula>Lonjakan = NG PSPM − NG TOV</Formula>
            <dl>
              <Term t="Lonjakan min">Purata lonjakan semua pelajar dalam kumpulan itu (kelas, subjek, pensyarah atau KMK). Positif bermaksud pelajar secara purata melepasi gred permulaan mereka.</Term>
              <Term t="Band">Kategori bagi lonjakan pelajar atau lonjakan min, mengikut jadual di bawah.</Term>
            </dl>
            <div className="my-3 overflow-x-auto">
              <table className="tbl text-sm">
                <thead><tr><th className="text-left">Band</th><th className="text-left">Label</th><th>Lonjakan</th></tr></thead>
                <tbody>{bands.map((b, i) => (
                  <tr key={b.code}>
                    <td className="text-left font-medium">{b.code}</td><td className="text-left">{b.label}</td>
                    <td>{Number(b.min_score) <= -9 ? `bawah ${Number(bands[i - 1]?.min_score ?? 0).toFixed(2)}` : `${Number(b.min_score).toFixed(2)} ke atas`}</td>
                  </tr>))}</tbody>
              </table>
            </div>
            <Eg>TOV B ({ng("B")}), PSPM A− ({ng("A-")}). Lonjakan = {ng("A-")} − {ng("B")} = {(+ng("A-") - +ng("B")).toFixed(2)} → band {bands.find((b) => +ng("A-") - +ng("B") >= Number(b.min_score))?.code}.</Eg>
            <p className="hint">Rujukan: jadual band (REF 8), DATASET MAD. Penukaran gred SPM ke PSPM: helaian GRED-NG-POINT dalam fail yang sama.</p>
          </Sec>

          <Sec id="beza" title="Beza lonjakan">
            <p>Beza lonjakan membandingkan lonjakan sesebuah kelas dengan lonjakan seluruh KMK bagi subjek dan program yang sama. Ia digunakan dalam profil pensyarah dan slip pensyarah.</p>
            <Formula>Beza lonjakan = lonjakan min kelas − lonjakan min KMK (subjek + program yang sama)</Formula>
            <Eg>Kelas M1S3 Matematik: lonjakan min +0.40. Lonjakan min KMK Matematik SDS: +0.25. Beza lonjakan = +0.15: pelajar kelas ini meningkat 0.15 NG lebih banyak berbanding purata KMK.</Eg>
            <p className="hint">Beza lonjakan mengambil kira tahap permulaan pelajar, jadi kelas yang bermula rendah tetapi meningkat banyak tetap mendapat beza lonjakan positif.</p>
          </Sec>

          <Sec id="kekal" title="Kekal A">
            <p>Pelajar yang bermula dengan TOV A sudah berada di gred tertinggi, jadi lonjakan terbaik mereka ialah 0. Kelas atau pensyarah dengan ramai pelajar TOV A akan kelihatan mempunyai lonjakan rendah walaupun semua pelajar itu kekal A. <b>Kekal A</b> menilai tugas sebenar bagi pelajar ini: mengekalkan A mereka.</p>
            <Formula>% Kekal A = bilangan pelajar TOV A yang mendapat A dalam PSPM ÷ bilangan pelajar TOV A × 100</Formula>
            <dl className="space-y-2">
              <Term t="Peratus dan bilangan">Peratus dipaparkan bagi setiap kelas atau pensyarah yang mempunyai sekurang-kurangnya seorang pelajar TOV A, bersama bilangannya (contohnya 50% 1/2). Kelas tanpa pelajar TOV A ditandakan &quot;tiada TOV A&quot;. Bagi kumpulan kecil, rujuk bilangan juga kerana 1 daripada 1 sudah menjadi 100%.</Term>
              <Term t="Podium Kekal A">Di halaman Unit, pensyarah dengan % Kekal A tertinggi (semua pensyarah yang mempunyai pelajar TOV A). Ramai pensyarah sering seri pada 100%, jadi nama dipaparkan dalam grid dengan bilangan pensyarah di atas kad. Setiap tempat (1, 2, 3) boleh dibuka atau ditutup: semua tempat bermula dalam keadaan tertutup; tekan baris tempat itu untuk melihat atau menyembunyikan nama.</Term>
              <Term t="Carta lonjakan dan Kekal A">Setiap titik ialah seorang pensyarah. Garis putus ialah min KMK. Kanan atas: lonjakan dan Kekal A tinggi. Kiri atas: lonjakan rendah tetapi berjaya mengekalkan A, biasanya kelas dengan ramai pelajar TOV A.</Term>
            </dl>
            <Eg>Kelas dengan 30 pelajar, 24 daripadanya TOV A. 22 daripada 24 mendapat A dalam PSPM. Kekal A = 22/24 = 92%, walaupun lonjakan min kelas hanya +0.05.</Eg>
          </Sec>

          <Sec id="prestasi" title="Prestasi min dan prestasi lonjakan">
            <dl>
              <Term t="Prestasi min">Min NG PSPM kelas dibandingkan dengan dua penanda aras.</Term>
            </dl>
            <Formula>vs min KMK = min NG kelas − min NG KMK<br />vs min BMKPM = min NG kelas − min BMKPM</Formula>
            <dl>
              <Term t="Prestasi lonjakan">Lonjakan min kelas (atau semua kelas pensyarah) dibandingkan dengan lonjakan min KMK bagi subjek dan program yang sama.</Term>
              <Term t="Tab Unit / Subjek / Pensyarah">Di halaman Pensyarah, kedua-dua carta ini boleh dilihat mengikut unit, subjek atau pensyarah dengan menekan tab di atasnya. Tab Unit hanya ada jika lebih daripada satu unit dalam paparan (Ketua Jabatan, Admin, Pengurusan). Bagi unit dan subjek, bandingan KMK hampir sifar kerana semua pelajar subjek itu diambil kira; bandingan BMKPM lebih bermakna. Senarai panjang boleh ditatal dalam kad; PDF mencetak ketiga-tiga paparan.</Term>
              <Term t="Cara guna penapis">Senarai pilihan (contohnya Sistem, Jurusan, Unit, Subjek) boleh dipilih satu atau lebih. Tandakan pilihan, kemudian tekan <b>Guna</b> atau di luar senarai; halaman dikemas kini terus. Di senarai pelajar halaman Unit, tekan <b>Siap</b> dan kemudian <b>Tapis</b>. Menandakan semua pilihan sama dengan tiada penapis.</Term>
              <Term t="Penapis subjek (Pensyarah)">Pilih satu atau beberapa subjek di bahagian atas halaman Pensyarah. Semua angka, carta dan jadual dikira semula bagi subjek itu sahaja, termasuk Kekal A KMK. Boleh digabung dengan penapis unit.</Term>
              <Term t="Program, sistem dan jurusan">Program ialah SDS atau SES. Sistem memecahkan SES kepada SES 1|2 dan SES 3|4. Jurusan ialah Sains Hayat, Sains Fizikal, Sains Teknologi, Sains Komputer dan Perakaunan. Penapis ini ada di halaman Diagnostik, Trend dan Kecemerlangan; memilih program menghadkan pilihan sistem kepada sistem program itu.</Term>
            </dl>
            <Eg>Min NG kelas 3.20, min KMK 3.05, min BMKPM 3.10 → +0.15 berbanding KMK, +0.10 berbanding BMKPM.</Eg>
            <dl className="mt-2">
              <Term t="Keseluruhan">Bila beberapa kelas digabung, min dikira daripada semua pelajar sekali gus, jadi kelas yang lebih ramai pelajar memberi kesan lebih besar.</Term>
              <Term t="Warna">Hijau: lebih baik. Merah: lebih rendah. Kelabu: perbezaan ±0.05 atau kurang, dikira setara.</Term>
            </dl>
          </Sec>

          <Sec id="kad" title="Kad dan peratus">
            <dl>
              <Term t="Lihat pelajar">Di halaman TOV dan PSPM, tekan nombor pada kad (atau pautan <b>Lihat pelajar →</b>) untuk senarai pelajar di sebalik nombor itu, dengan penapis halaman (sistem, jurusan, unit) dikekalkan. TOV: Pelajar, TOV gred A, A dan A-, B- ke bawah, Tiada TOV. PSPM: Gred A, A dan A-, Lulus (pautan <b>tidak lulus</b> untuk gred C- ke bawah), Capai sasaran (pautan <b>tidak capai</b>), Kekal A (pautan <b>tidak kekal</b>), PNGS 4.00, PNGS 3.50 ke atas, serta bilangan dalam Analisis PNGS (juga di tab PNGS halaman Kecemerlangan, dengan penapis program, sistem, jabatan, unit, jurusan dan kelas halaman itu). Tekan bahagian bar dalam carta Taburan gred atau Band lonjakan (tab Subjek di halaman PSPM) untuk pelajar subjek itu dengan gred atau band tersebut. Senarai TOV memaparkan semua pelajar × subjek semester itu walaupun PSPM belum keluar. </Term>
              <Term t="Tab PNGS dan Subjek">Paparan Analisis di halaman PSPM dibahagi kepada dua tab. <b>PNGS</b> (tab pertama): kad PNGS 4.00 dan PNGS 3.50 ke atas, Analisis PNGS, Taburan PNGS dan jadual Mengikut aliran. <b>Subjek</b>: kad Min NG, Gred A, A dan A-, Lulus, Capai sasaran, Lonjakan min dan Kekal A, Taburan gred mengikut subjek, Prestasi subjek dan Band lonjakan mengikut subjek. Penapis di atas (sesi, semester, sistem, jurusan, unit) digunakan pada kedua-dua tab, dan tab yang dipilih kekal selepas menapis. Cetakan memaparkan tab yang sedang dibuka.</Term>
              <Term t="PNGS 4.00 dan PNGS 3.50 ke atas">Dua kad di tab PNGS halaman PSPM dan halaman Kecemerlangan, di sebelah Analisis PNGS: bilangan pelajar dengan PNGS 4.00, dan dengan PNGS 3.50 atau lebih (termasuk 4.00), serta peratusnya daripada semua pelajar yang ada PNGS. Ikut penapis halaman (PSPM: semester, sistem, jurusan, unit; Kecemerlangan: penapis halaman itu). Tekan nombor untuk senarai pelajar.</Term>
              <Term t="Analisis PNGS">Kad di tab PNGS halaman PSPM dan halaman Kecemerlangan (sama di kedua-dua halaman) untuk memilih julat PNGS sendiri. Seret dua pemegang pada gelangsar (0.00 hingga 4.00), pilih julat cepat (4.00, 3.50–4.00, 3.00–3.49, 2.00–2.99, &lt; 2.00, Semua), atau taip nilai <b>dari</b> dan <b>hingga</b>. Kedua-dua hujung dikira: 3.50–4.00 termasuk pelajar PNGS 3.50 dan 4.00; pilih 4.00 hingga 4.00 untuk PNGS 4.00 sahaja. Kad menunjukkan bilangan pelajar dalam julat, peratusnya daripada semua pelajar yang ada PNGS, min PNGS dalam julat, jalur taburan PNGS (setiap bar 0.05; biru = dalam julat) dan jadual mengikut aliran. Tekan bilangan (atau <b>Lihat pelajar →</b>) untuk senarai pelajar dalam julat itu. Angka sahaja tanpa nama, sama bagi semua pengguna seperti carta lain di halaman PSPM; senarai pelajar mengikut akses anda. PNGS ialah Sem I / III atau Sem II / IV mengikut semester dipilih; jika PNGS Sem II / IV belum ada, PNGS Sem I / III digunakan. Penapis unit mengekalkan pelajar yang mengambil sekurang-kurangnya satu subjek unit itu. Di halaman Kecemerlangan, angka dikira daripada pelajar yang sama dengan tab Gabungan gred (pelajar yang ada gred PSPM keempat-empat subjek, ikut penapis halaman).</Term>
              <Term t="Bil. pelajar">Bilangan pelajar yang mempunyai gred PSPM bagi pilihan semasa. Di profil pensyarah, bilangan kelas di bawahnya mengira setiap kelas sekali bagi setiap subjek, walaupun kelas itu ada pelajar SDS dan SES (kelas campuran), jadi Keseluruhan tidak mengira kelas yang sama dua kali.</Term>
              <Term t="% A, % A−">Peratus pelajar yang mendapat gred tepat A, atau tepat A−.</Term>
              <Term t="% C+ dan ke atas">Peratus pelajar dengan gred C+ atau lebih tinggi.</Term>
              <Term t="Lulus (C ke atas)">Peratus pelajar dengan gred C atau lebih tinggi. Digunakan untuk diagnostik dan perbandingan dengan PSPM.</Term>
              <Term t="Taburan gred">Bilangan pelajar bagi setiap gred. Klik pada bar untuk melihat senarai pelajar (jika anda dibenarkan melihat nama).</Term>
            </dl>
          </Sec>

          <Sec id="diagnostik" title="Diagnostik">
            <p>Setiap semester ada sehingga tiga ujian: Diagnostik 1 (D1), Diagnostik 2 (D2) dan Diagnostik 3 (D3, iaitu Ultimate Spark). Lajur dan garis D3 hanya muncul selepas markah D3 dimuat naik. Pensyarah memasukkan markah dalam peratus; laman ini menukarnya kepada gred dan NG mengikut skala rasmi STPM / Matrikulasi.</p>
            <div className="my-3 overflow-x-auto">
              <table className="tbl text-sm">
                <thead><tr><th className="text-left">Markah</th>{diag.map((d) => <th key={d.grade}>{d.grade}</th>)}</tr></thead>
                <tbody>
                  <tr><td className="text-left font-medium">Julat</td>{diag.map((d) => <td key={d.grade} className="whitespace-nowrap">{d.min_mark}–{d.max_mark}</td>)}</tr>
                  <tr><td className="text-left font-medium">NG</td>{diag.map((d) => <td key={d.grade}>{ng(d.grade)}</td>)}</tr>
                </tbody>
              </table>
            </div>
            <dl>
              <Term t="Min markah">Purata markah peratus pelajar.</Term>
              <Term t="Lulus">Markah 50 ke atas (gred C ke atas).</Term>
              <Term t="D1 → D2 → D3 → PSPM">Halaman Diagnostik, Trend, Unit, Kecemerlangan, profil pelajar dan profil pensyarah (Perjalanan gred) meletakkan D1, D2, D3 (jika ada) dan PSPM bersebelahan untuk melihat perjalanan pelajar dalam satu semester.</Term>
              <Term t="Analisis markah dan Status markah">Halaman Diagnostik ada dua paparan. <b>Analisis markah</b>: min markah, gred, taburan dan perbandingan dengan PSPM. <b>Status markah</b>: pilih semester dan D1, D2 atau D3 untuk melihat markah yang sudah dimasukkan. Status markah dibuka pada <b>Sem II / IV</b>, semester semasa; pilih Sem I / III untuk melihat semester lepas. Setiap kelas × subjek ditanda <b>Lengkap</b> (semua pelajar ada markah), <b>Separa</b> (sebahagian) atau <b>Belum</b> (tiada markah). Tab Kelas, Pensyarah, Subjek dan Unit menunjukkan bilangan markah dimasukkan; tab Pelajar tiada markah menyenaraikan pelajar yang belum ada markah. Tekan kelas untuk senarai pelajar dengan markah, gred, atau Kosong. Pensyarah melihat kelas sendiri, Ketua Unit unitnya, Ketua Jabatan unit dalam jabatannya; JK Kecemerlangan melihat semua kelas dan semua subjek supaya boleh memantau kemasukan markah seluruh kolej; Akses Pelajar tidak melihat nama pensyarah. Bagi admin, Ketua Unit dan pensyarah, butang <b>Muat naik diagnostik</b> di paparan Status markah membuka halaman muat naik, dan halaman muat naik itu juga ada <b>Semak status markah</b> yang sama.</Term>
            </dl>
            <Eg>Markah 72% → B+ (NG {ng("B+")}). Diagnostik tidak dinilai dengan sasaran atau lonjakan; kedua-duanya hanya diukur dari TOV ke PSPM.</Eg>
          </Sec>

          <Sec id="unit" title="Halaman unit">
            <dl>
              <Term t="Tujuan">Analisis prestasi subjek sebuah unit (contoh unit Matematik: AM, DM, SM) mengikut kelas, jurusan, sistem dan pelajar. Nama pensyarah dipaparkan di podium; dalam kedudukan pensyarah, pensyarah hanya melihat namanya sendiri.</Term>
              <Term t="Akses">Semua ahli unit (pensyarah dan Ketua Unit): unit sendiri. Ketua Jabatan: unit dalam jabatannya. Admin dan Pengurusan: semua unit. Senarai dan keputusan pelajar di halaman Unit terbuka kepada semua.</Term>
              <Term t="Kad">Nombor besar ialah PSPM (— jika PSPM belum keluar). Baris kecil di bawah min NG menunjukkan D1, D2 dan D3 (jika ada). Capai sasaran dan lonjakan hanya untuk PSPM kerana kedua-duanya diukur dari TOV ke PSPM; diagnostik tidak mempunyai sasaran atau lonjakan.</Term>
              <Term t="Podium">Tiga tempat teratas pensyarah unit bagi min NG PSPM, lonjakan PSPM dan Kekal A, semua kelas pensyarah digabung, dibundarkan kepada 2 titik perpuluhan (Kekal A: 1 titik perpuluhan). Nilai seri berkongsi tempat. Bilangan pensyarah di podium dipaparkan di penjuru atas kad. Jika sesuatu tempat dikongsi lebih daripada 2 pensyarah, podium dipaparkan sebagai senarai tempat (1, 2, 3) dengan nama dalam grid, 3 sebaris di telefon dan lebih di skrin lebar, supaya kad tidak terlalu panjang. Setiap tempat boleh dibuka atau ditutup dengan menekan barisnya (peratus dan bilangan pensyarah sentiasa kelihatan); semua tempat bermula dalam keadaan tertutup. Ini satu-satunya bahagian halaman unit yang memaparkan nama pensyarah, sebagai penghargaan.</Term>
              <Term t="Pergerakan min NG">Min NG TOV → Diagnostik 1 → Diagnostik 2 → Diagnostik 3 (jika ada) → PSPM bagi semester yang dipilih: satu garis bagi semua pelajar dan satu garis bagi setiap subjek dan sistem.</Term>
              <Term t="Kedudukan pensyarah">Dua jadual (PSPM, TOV) dengan ukuran yang sama seperti kedudukan kelas, satu baris bagi setiap pensyarah × subjek, semua kelas pensyarah digabung. Di halaman Unit, carta Lonjakan dan Kekal A pensyarah dipaparkan di atas jadual kedudukan. Pensyarah hanya melihat namanya sendiri; yang lain dipaparkan sebagai P1, P2 … Ketua Unit, Ketua Jabatan, Admin dan Pengurusan melihat nama.</Term>
              <Term t="Dari TOV ke PSPM">Bilangan pelajar mengikut gred TOV (baris, di kiri) dan gred PSPM (lajur, di atas). Jumlah TOV di hujung kanan; Jumlah PSPM di baris bawah. Bingkai kuning = capai sasaran. Tekan nombor untuk senarai pelajar itu.</Term>
              <Term t="Carta min NG">Min NG TOV dan min NG PSPM bagi setiap jurusan (kumpulan bar) dan sistem (warna). Bar kelabu = semua sistem. Kedua-dua carta menggunakan paksi yang sama.</Term>
              <Term t="Kedudukan kelas">Dua jadual: PSPM (min NG, lonjakan, % A dan A-, % B- ke bawah) dan TOV (min NG TOV, % A dan A-, % B- ke bawah). Tiada kedudukan bagi Diagnostik. Kedudukan dikira dalam setiap subjek; nilai seri berkongsi kedudukan. Di halaman Unit, keempat-empat jadual kedudukan (kelas dan pensyarah bagi TOV dan PSPM) berada dalam satu kad bertab: tekan tab untuk menukar jadual. PDF mencetak keempat-empat jadual.</Term>
              <Term t="Senarai pelajar">Satu baris bagi setiap pelajar × subjek semester itu. Status sasaran, lonjakan dan band ikut PSPM (— jika PSPM belum keluar). Tapis ikut kelas, gred TOV, gred PSPM, status sasaran, band, gabungan gred TOV, gabungan gred PSPM, PNGS, PNGK dan julat markah D1 / D2 / D3 (boleh pilih lebih daripada satu bagi setiap penapis, kemudian tekan Tapis), kemudian muat turun Excel, CSV atau PDF untuk memasukkan pelajar ke program.</Term>
            </dl>
          </Sec>

          <Sec id="jk" title="XPRO, Sijil dan Kecemerlangan">
            <dl>
              <Term t="Min NG pensyarah">Min NG PSPM semua pelajar yang diajar oleh pensyarah dalam satu subjek dan sistem (semua kelas digabung).</Term>
              <Term t="Lonjakan pensyarah">Lonjakan min semua pelajar pensyarah dalam satu subjek dan sistem, dibundarkan kepada 2 titik perpuluhan, kemudian diberi band seperti biasa.</Term>
              <Term t="Emas">Sem I / III dan II / IV. Min NG pensyarah lebih tinggi daripada min BMKPM bagi subjek dan sistem yang sama.</Term>
              <Term t="Opal">Sem I / III dan II / IV. Lonjakan cemerlang: lonjakan pensyarah +0.33 ke atas (band A atau A*).</Term>
              <Term t="Amethyst">Sem II / IV sahaja. Mencapai lonjakan: lonjakan pensyarah 0.00 hingga bawah +0.33 (band B). Band A atau A* menerima Opal, bukan Amethyst.</Term>
              <Term t="Sapphire">Sem I / III dan II / IV. Dinilai berasingan bagi setiap jurusan (Sains Hayat, Sains Fizikal, Sains Teknologi, Sains Komputer, Perakaunan) dalam setiap subjek dan sistem: <b>kelompok min tertinggi</b>, iaitu 5 pensyarah dengan min NG tertinggi bagi SDS dan SES 3|4, atau 3 pensyarah bagi SES 1|2, dikira daripada pelajar jurusan itu dan dibundarkan kepada 2 titik perpuluhan. Dikira mengikut bilangan pensyarah, bukan bilangan nilai min: kedudukan seri berkongsi nombor dan melangkau nombor seterusnya (1, 1, 3 …), dan pensyarah yang seri dengan tempat ke-5 (atau ke-3) turut menerima. Contoh SDS: 4.00, 4.00, 4.00, 3.90, 3.90, 3.90, 3.90 → ketujuh-tujuh menerima; 3.80, 3.70, 3.55, 3.40, 3.20, 3.10 → lima pertama sahaja. Contoh SES 1|2: 4.00, 3.90, 3.40, 3.40, 3.40, 3.40 → keenam-enam menerima. Contoh: SK SDS mempunyai tiga kategori Sapphire, iaitu Hayat, Fizikal dan Teknologi. Di halaman XPRO, kad Sapphire disusun dalam tab mengikut program dan jurusan (contoh SDS · Hayat, SES · Perakaunan); bilangan dalam kurungan ialah bilangan kad subjek × sistem. PDF mencetak semua tab.</Term>
              <Term t="Lencana">Penerima anugerah memaparkan lencana pada profil pensyarah bagi PSPM yang dipilih.</Term>
              <Term t="Gabungan gred">Gred empat subjek pelajar, dikira mengikut bilangan setiap gred. Disusun dari 4A, 3A 1A−, 3A 1B+ hingga 4F.</Term>
              <Term t="Gabungan gred (Unit)">Lajur di senarai pelajar Unit, dinilai berdasarkan TOV dan berdasarkan PSPM: 4A (keempat-empat subjek A), 3A (tepat 3 subjek A dan 1 subjek bukan A, dipaparkan sebagai gabungannya dengan sorotan kuning, contoh 3A 1B+), atau gabungan gred itu sendiri bagi pelajar lain (contoh 2A 2A−). Kosong (—) jika gred keempat-empat subjek belum lengkap. 4A, 3A, PNGS dan PNGK dipaparkan bagi setiap baris yang boleh dilihat; gabungan penuh hanya jika anda boleh melihat keempat-empat subjek pelajar itu (jika tidak, bukan 4A atau 3A dipaparkan sebagai —). Sama dalam cetakan, Excel dan CSV.</Term>
              <Term t="Penapis gabungan gred TOV / PSPM">Dua penapis berasingan di senarai pelajar Unit, satu berdasarkan gred TOV dan satu berdasarkan gred PSPM. Setiap satu ada 4A, Semua 3A dan setiap gabungan penuh yang wujud semester itu (contoh 3A 1B+, 2A 1A− 1B), disusun dari yang terbaik. Boleh pilih beberapa sekali gus, contoh 4A dan 3A. Jika kedua-dua penapis dipilih, pelajar mesti memenuhi kedua-duanya. 4A dan 3A menapis semua pelajar yang anda nampak; gabungan penuh hanya memadankan pelajar yang anda boleh melihat keempat-empat subjeknya, supaya gred subjek lain tidak terdedah.</Term>
              <Term t="Near miss">Pelajar dengan tepat 3 subjek A dan 1 subjek bukan A. Dalam tab Near miss (Senarai pelajar, halaman Kecemerlangan), pilih <b>Asas</b>: <b>TOV</b> (sebelum PSPM), <b>D1</b>, <b>D2</b>, <b>D3</b> (Diagnostik semester yang dipilih, gred daripada markah seperti di halaman Diagnostik) atau <b>PSPM</b>. Pelajar dikira hanya jika keempat-empat subjeknya ada gred bagi asas itu; jika markah diagnostik belum lengkap, pelajar itu belum muncul. Bagi asas D1, D2 atau D3, jadual menambah lajur gred dan markah diagnostik subjek yang bukan A (antara TOV dan PSPM), dan muat turun CSV, Excel serta PDF mengikut asas yang dipilih. Kad Near miss TOV dan Near miss PSPM di atas tidak berubah.</Term>
              <Term t="Tab Gabungan gred, PNGS dan GLAM (Kecemerlangan)">Halaman Kecemerlangan dibahagi kepada tiga tab. <b>Gabungan gred</b> (tab pertama): kad Pelajar, 4A, Near miss TOV dan Near miss PSPM, kad Gabungan gred, Bilangan A setiap pelajar dan Senarai pelajar. <b>PNGS</b>: sama seperti tab PNGS halaman PSPM, iaitu kad PNGS 4.00 dan PNGS 3.50 ke atas, Analisis PNGS, Taburan PNGS dan jadual Mengikut aliran, dikira bagi pelajar yang sama dengan tab Gabungan gred. <b>GLAM</b>: keberkesanan program GLAM (lihat Tab GLAM). Penapis di atas (sesi, semester, program, sistem, jabatan, unit, jurusan, kelas) digunakan pada ketiga-tiga tab, dan tab yang dipilih kekal selepas menapis. Tekan bilangan untuk senarai pelajar dengan penapis yang sama.</Term>
              <Term t="Tab GLAM (Kecemerlangan)">Menunjukkan sejauh mana program GLAM membantu pesertanya. <b>Pelajar</b> mengira setiap pelajar sekali; satu <b>penyertaan</b> ialah seorang pelajar dalam satu subjek GLAM (pelajar yang menyertai GLAM bagi tiga subjek ialah seorang pelajar dan tiga penyertaan). Peratus, lonjakan, matriks dan jadual dikira ikut penyertaan kerana setiap subjek ada pergerakan TOV → PSPM sendiri. Peserta dibandingkan dengan <b>bukan GLAM</b>, iaitu pelajar lain yang mengambil subjek yang sama dalam pilihan penapis yang sama; subjek tanpa peserta GLAM tidak dikira. Pilih satu subjek di baris <b>Subjek</b>, atau Semua subjek. Kad: <b>Pelajar GLAM</b> (bilangan pelajar; baris kecil menunjukkan penyertaan, serta pelajar dan penyertaan bukan GLAM), Naik gred TOV → PSPM (% penyertaan yang gred PSPMnya lebih baik daripada TOV), Min lonjakan (NG PSPM − NG TOV), <b>Beza lonjakan (TOV setara)</b>, Capai sasaran, Gred A, Kekal A (TOV A yang kekal A) dan Min PNGS pelajar GLAM berbanding pelajar bukan GLAM (PNGS dikira ikut pelajar). Peserta GLAM biasanya bermula dengan TOV lebih rendah, jadi Beza lonjakan (TOV setara) membandingkan peserta dengan pelajar bukan GLAM dalam subjek yang sama dan gred TOV yang sama sahaja, kemudian mengambil purata mengikut bilangan peserta; subjek atau gred TOV tanpa pelajar bukan GLAM (contohnya jika semua pelajar subjek itu menyertai GLAM) tidak dikira, dan kad menunjukkan berapa penyertaan dibandingkan. Positif bermaksud peserta GLAM melonjak lebih tinggi daripada rakan setara. <b>Pergerakan gred TOV → PSPM</b>: dua jadual matriks (Peserta GLAM dan Bukan GLAM), baris = gred TOV, lajur = gred PSPM, setiap petak dengan bilangan dan % baris TOV itu; biru = naik, kelabu = sama, merah = turun. Carta <b>Naik, sama, turun</b> dan <b>Perjalanan gred</b> (min NG di TOV, D1, D2, D3 dan PSPM). Jadual <b>Mengikut TOV</b>, <b>Mengikut subjek</b> (klik subjek untuk menapis) dan <b>Mengikut sistem</b>. <b>Senarai peserta GLAM</b>: satu baris bagi setiap penyertaan, jadi pelajar yang menyertai beberapa subjek muncul beberapa kali (kad menunjukkan bilangan baris dan pelajar), dengan TOV, sasaran, D1, D2, D3, PSPM, lonjakan dan TOV → PSPM; tapis Naik, Sama atau Turun, dan muat turun CSV atau Excel. Hanya pelajar dengan gred PSPM keempat-empat subjek dikira (sama seperti tab Gabungan gred). Senarai peserta dimuat naik oleh admin di Data → Peserta GLAM bagi setiap sesi dan semester; jika tiada senarai bagi semester dipilih, tab ini memaklumkannya.</Term>
              <Term t="Senarai pelajar (Kecemerlangan)">Satu kad dengan dua tab: <b>Semua pelajar</b> dan <b>Near miss</b> (asas TOV, D1, D2, D3 atau PSPM). Semua pelajar memaparkan empat subjek setiap pelajar (satu baris setiap subjek) dengan TOV, sasaran, D1, D2, D3 (jika ada), PSPM, lonjakan dan band, serta gabungan gred TOV dan PSPM (3A diserlah kuning), PNGS dan PNGK. Tapis ikut program (SDS, SES), sistem, jabatan, unit, jurusan dan kelas di bahagian atas halaman, atau klik gabungan dalam kad Gabungan gred. 100 pelajar pertama dipaparkan; muat turun CSV, Excel atau PDF untuk senarai penuh.</Term>
              <Term t="Akses JK">
                <p>Admin melantik JK XPRO (ikut unit), Ketua JK XPRO, JK Sijil dan JK Kecemerlangan di halaman Pengguna. Setiap JK boleh ada lebih daripada seorang.</p>
                <p className="mt-1"><b>XPRO:</b> JK XPRO dan Ketua Unit melihat subjek unit sendiri, Ketua Jabatan melihat unit dalam jabatannya, dan Ketua JK XPRO, Admin dan Pengurusan melihat semua.</p>
                <p className="mt-1"><b>Sijil:</b> hanya JK Sijil, Admin dan Pengurusan boleh melihat dan memuat turun sijil dan senarai penerima, bagi semua unit.</p>
                <p className="mt-1"><b>Kecemerlangan:</b> JK Kecemerlangan, Ketua Unit, Ketua Jabatan, Admin dan Pengurusan melihat semua pelajar dan semua subjek. JK Kecemerlangan juga melihat markah Diagnostik dan Status markah semua kelas dan semua subjek.</p>
              </Term>
              <Term t="Semakan: semua pensyarah">Jadual di bawah halaman XPRO: setiap baris ialah pensyarah × subjek × sistem dengan angka yang menentukan setiap anugerah. Jadual dibuka tersusun ikut <b>nama penuh pensyarah</b> (A hingga Z), kemudian subjek dan sistem. Tekan tajuk lajur untuk susun: <b>Pensyarah</b> (nama, kemudian subjek), <b>Subjek</b> (subjek dan sistem, kemudian nama) atau lajur angka; tekan sekali lagi untuk terbalikkan susunan (▲ / ▼). Tekan baris untuk melihat kelas yang membentuk angka itu. Muat turun Excel tersusun ikut nama pensyarah.</Term>
              <Term t="Slip pensyarah">Halaman XPRO boleh memuat turun slip pencapaian atau slip perancangan semua pensyarah bagi subjek dalam skop, satu slip setiap muka surat, untuk diedarkan. <b>Slip perancangan</b> hanya memerlukan senarai pensyarah × kelas dan TOV, jadi boleh dijana sebelum keputusan PSPM keluar (Sem II / IV boleh dipilih sebaik sahaja senarai kelasnya dimuat naik). Slip pencapaian memerlukan keputusan PSPM.</Term>
              <Term t="Slip: jadual interpretasi">Di bawah jadual TOV, SASARAN dan PENCAPAIAN, slip pencapaian dan slip perancangan (di profil pensyarah dan versi cetak) memaparkan min PNG dan interpretasi dalam tiga jadual: <b>MIN SES</b> (pelajar SES 1|2 dan SES 3|4 sahaja), <b>MIN SDS</b> (pelajar SDS sahaja) dan <b>MIN KESELURUHAN</b> (semua pelajar subjek itu, SDS dan SES digabung), masing-masing dengan bilangan pelajarnya. Lonjakan dan gred lonjakan (slip pencapaian) dikira berasingan bagi setiap jadual. Jika subjek itu hanya ada satu sistem (contohnya pensyarah mengajar SDS sahaja, atau slip ditapis ikut sistem), hanya jadual MIN KESELURUHAN dipaparkan kerana nilainya sama.</Term>
              <Term t="Prestasi saya: matriks gred">Di Matriks gred TOV vs PSPM, tekan nombor dalam petak untuk menapis Keputusan pelajar di bawah kepada pelajar dengan TOV dan gred PSPM itu. Tekan nombor yang sama atau <b>Papar semua</b> untuk kembali kepada semua pelajar. Nombor dalam matriks semester yang lain membuka semester itu dengan tapisan yang sama. Tapisan tidak mengubah Download profil.</Term>
              <Term t="Prestasi saya: pilih sesi">Di halaman Prestasi saya (dan profil pensyarah), pilih sesi dalam senarai di atas butang semester untuk melihat prestasi dan memuat turun slip bagi sesi lain.</Term>
            </dl>
            <Eg>SM SDS, jurusan Hayat: min NG pensyarah bagi pelajar Hayat 3.98, 3.96, 3.96, 3.93, 3.90, 3.90, 3.88. Kedudukan: 1, 2, 2, 3, 4, 4, 5. Ketujuh-tujuh pensyarah menerima Sapphire (Hayat).</Eg>
          </Sec>

          <Sec id="sistem" title="Sistem dan semester">
            <dl>
              <Term t="SDS">Sistem Dua Semester: Semester I dan II dalam satu sesi.</Term>
              <Term t="SES">Sistem Empat Semester: pelajar tahun pertama mengambil Semester I dan II (SES 1|2), pelajar tahun kedua mengambil Semester III dan IV (SES 3|4).</Term>
              <Term t="PSPM 1 / PSPM 2">Peperiksaan hujung semester pertama (Sem I / III) dan kedua (Sem II / IV) dalam sesi.</Term>
              <Term t="Keseluruhan">Gabungan SDS dan SES. Pada slip, ditulis &ldquo;Sistem Dua &amp; Empat Semester&rdquo;.</Term>
              <Term t="Menu telefon">Di telefon, bar bawah memaparkan Ringkasan, TOV, Diagnostik, PSPM dan Saya (Pensyarah bagi Pengurusan dan Ketua; Pelajar bagi Akses Pelajar). Halaman lain di bawah <b>Lagi</b>, bermula dengan Panduan, Unit, Kelas dan Pelajar.</Term>
              <Term t="Halaman Kelas">Semua pengguna boleh membuka halaman <b>Kelas</b>. <b>Cari kelas</b>: taip kelas, nama atau no. matrik pelajar, kod atau nama pensyarah, atau kod subjek untuk melihat kelas Sem I / III dan Sem II / IV bersebelahan. Tekan kelas untuk senarai pelajar dan pensyarah setiap subjeknya; tanda <b>bertukar</b> menunjukkan kelas atau pensyarah Sem II berbeza daripada Sem I. Senarai kelas dan hasil carian boleh ditapis ikut <b>Subjek</b> (kelas yang mengambil subjek itu), <b>Sistem</b>, <b>Jurusan</b> dan <b>Semester</b> (Sem I / III, Sem II / IV, atau Semua semester bersebelahan); setiap penapis boleh pilih satu, beberapa atau semua. Senarai kelas juga ada lajur Jurusan.</Term>
              <Term t="Halaman Pensyarah">Analisis pensyarah (Pengurusan, Ketua Jabatan, Ketua Unit dan Admin) boleh ditapis ikut unit, subjek, <b>sistem</b> dan <b>jurusan</b>. Bila sistem atau jurusan dipilih, setiap pensyarah dikira dengan pelajarnya dalam sistem dan jurusan itu sahaja, dan bandingan KMK (min NG, BMKPM, lonjakan, Kekal A) ikut pilihan yang sama. Penapis hanya dipaparkan jika ada lebih daripada satu pilihan bagi pensyarah dalam skop anda.</Term>
              <Term t="Prestasi kelas">Tab <b>Prestasi kelas</b> di halaman Kelas menyusun semua kelas mengikut prestasi merentas <b>semua subjek</b> (berbeza dengan halaman Unit yang menilai satu subjek). Terdapat empat jadual: <b>SDS 1|2</b>, <b>SES 3|4</b>, <b>SDS 1|2 &amp; SES 3|4</b> dan <b>SES 1|2</b>. Setiap kelas disenaraikan dalam jadual bagi setiap sistem pelajarnya, dikira dengan pelajar sistem itu sahaja. Kelas campuran (contohnya K1T1: 7 pelajar SDS 1|2 dan 15 pelajar SES 3|4) muncul dalam tiga jadual: SDS 1|2 (7 pelajar SDS sahaja), SES 3|4 (15 pelajar SES sahaja) dan SDS 1|2 &amp; SES 3|4 (semua 22 pelajar, dibandingkan dengan kelas campuran lain). Jadual tanpa kelas tidak dipaparkan. Nilai seri berkongsi kedudukan. Susunan asal ialah <b>Min PNGS</b>; pilih ukuran lain di <b>Susun ikut</b>: % PNGS ≥ 3.50, % PNGS 4.00, % lulus semua subjek, % capai sasaran (pelajar × subjek), Min NG, Lonjakan, % semua A, Min markah D1 / D2 / D3 atau Min NG TOV. Sebelum PSPM keluar, kedudukan menggunakan Diagnostik terkini, kemudian TOV. Bar biru: sama atau melepasi purata KMK kumpulan itu; merah: di bawah; garis kuning: purata KMK. Subjek W, HQ dan DE tidak dikira. Penapis di atas: <b>Subjek</b>, <b>Sistem</b>, <b>Jurusan</b> dan <b>Semester</b> (Sem I / III atau Sem II / IV). Pilih subjek untuk menilai kelas dalam subjek itu sahaja (PNGS merangkumi semua subjek, jadi ukuran PNGS tidak dipaparkan dan susunan asal menjadi Min NG); pilih jurusan untuk mengira kelas dengan pelajar jurusan itu sahaja. Bila subjek atau jurusan dipilih, kedudukan dan garis purata dikira dalam pilihan itu (<b>Purata pilihan</b>). Pensyarah boleh memilih subjek unitnya dan subjek yang diajarnya; Pengurusan, Ketua Jabatan, Ketua Unit dan Admin semua subjek; Akses Pelajar tiada penapis subjek, kerana prestasi kelas bagi satu subjek menunjukkan prestasi pensyarahnya. Muat turun <b>Excel</b> (satu helaian setiap kumpulan) atau <b>PDF</b> (landskap). Semua pengguna boleh melihat dan memuat turun kedudukan ini.</Term>
              <Term t="Prestasi sebuah kelas">Tekan kelas untuk kad <b>Prestasi kelas</b>: kedudukan seluruh kelas dalam jadualnya bagi Sem I / III dan Sem II / IV (kelas campuran: juga kedudukan dalam jadual setiap sistem), Min PNGS, % capai sasaran dan % lulus semua berbanding purata KMK, serta carta <b>Perjalanan kelas</b> (Min NG TOV → D1 → D2 → D3 → PSPM, dengan garis min sasaran). <b>Profil subjek</b> membandingkan min NG kelas bagi setiap subjek dengan min KMK bagi subjek dan sistem yang sama (hijau: sama atau melepasi; merah: di bawah), dengan % capai sasaran, lonjakan dan pensyarah. Profil subjek hanya dipaparkan kepada Pengurusan, Ketua Jabatan, Ketua Unit, Admin dan pensyarah yang mengajar kelas itu, kerana ia mendedahkan prestasi pensyarah. <b>Pelajar perlu perhatian</b> menyenaraikan pelajar kelas itu yang belum capai sasaran dalam dua subjek atau lebih.</Term>
              <Term t="Perubahan kelas">Tab <b>Perubahan kelas</b> di halaman Kelas: pelajar yang bertukar kelas antara Sem I dan Sem II, kelas × subjek yang bertukar pensyarah antara semester, dan <b>pindaan dalam semester</b> (kelas pelajar atau pensyarah kelas yang diubah selepas senarai asal dimuat naik), dengan tarikh dan sumber. Keputusan setiap semester dikira mengikut kelas pelajar dalam semester itu. Untuk pelajar yang bertukar kelas selepas Sem I, isi lajur <b>KELAS (SEM II)</b> dalam fail Pelajar.</Term>
            </dl>
          </Sec>

          <Sec id="tanya" title="Tanya data">
            <dl>
              <Term t="Tujuan">Tanya soalan tentang data dalam bahasa Melayu, contohnya &ldquo;Peratus lulus setiap subjek PSPM 1 sesi ini&rdquo;. AI menulis pertanyaan pangkalan data, KAAS menjalankannya dan memaparkan jadual serta carta (bar, garis atau pai, dipilih oleh AI). Buka <b>Lihat pertanyaan yang dijalankan</b> untuk melihat SQL yang digunakan.</Term>
              <Term t="Siapa nampak apa">Sama seperti halaman lain: keputusan pelajar terbuka kepada semua pengguna, data pensyarah ikut peranan anda (pensyarah: diri sendiri, Ketua Unit: unitnya, Ketua Jabatan: jabatannya, Admin dan Pengurusan: semua, Akses Pelajar: tiada). Pertanyaan hanya boleh membaca data, tidak boleh mengubah atau memadam apa-apa.</Term>
              <Term t="Privasi">Hanya soalan anda dan senarai lajur dihantar kepada AI (Claude, Anthropic), bersama senarai kod subjek, unit dan sesi. Nama pelajar, no. matrik dan keputusan tidak dihantar. Jangan taip nama atau no. matrik dalam soalan; soalan yang mengandunginya ditolak.</Term>
              <Term t="Muat turun">Setiap jawapan boleh dimuat turun sebagai <b>Excel</b> (sehingga 20,000 baris) atau dicetak sebagai PDF. Muat turun tidak menggunakan AI.</Term>
              <Term t="Laporan">Tekan <b>Tulis laporan</b> untuk laporan ringkas dalam bahasa Melayu (ringkasan, dapatan dan cadangan). AI hanya melihat jumlah dan peratus, jadi laporan hanya ditawarkan bagi jawapan berbentuk jumlah (paling banyak 200 baris), bukan senarai nama. Simpan sebagai <b>Word</b> (.doc) atau <b>PDF</b>. Semak angka dalam laporan dengan jadual sebelum digunakan.</Term>
              <Term t="Had">Setiap pengguna boleh bertanya dan menulis laporan sehingga had harian (asal 50 sehari, waktu Malaysia). Jawapan dipaparkan sehingga 1,000 baris. AI boleh tersilap: semak jawapan penting dengan halaman berkaitan.</Term>
            </dl>
          </Sec>

          <Sec id="paparan" title="Siapa nampak apa">
            <dl>
              <Term t="Admin, Pengurusan">Semua data. Admin juga boleh &ldquo;Lihat sebagai&rdquo; pengguna lain: tekan ikon mata di halaman Pengguna.</Term>
              <Term t="Ketua Jabatan">Semua keputusan dan profil pelajar, termasuk di halaman Kecemerlangan. Keputusan dan profil pensyarah: pensyarah dalam jabatannya sahaja.</Term>
              <Term t="Pengarah dan Timbalan Pengarah">Akaun Pengurusan dengan jawatan. Admin memilih Pengarah atau Timbalan Pengarah dalam Peranan di halaman Pengguna; setiap jawatan dipegang seorang sahaja. Apabila jawatan bertukar, pilih jawatan itu bagi orang baharu dan sijil akan ditandatangani atas namanya. Gelaran (cth. P.K.T) diisi dalam kotak Gelaran di baris orang itu; nama dicetak dalam huruf besar dan kurungan, dengan gelaran lebih kecil selepasnya, cth. (NAMA PENUH, P.K.T).</Term>
              <Term t="Akses Pelajar">Untuk HEP, Peperiksaan, KJPP dan Kaunseling: melihat semua keputusan, data dan profil pelajar (Ringkasan, TOV, PSPM, Pelajar, Diagnostik, Trend). Tiada akses kepada data, profil, keputusan atau kedudukan pensyarah. Nama pensyarah yang mengajar setiap subjek tetap dipaparkan dalam profil pelajar dan halaman Kelas.</Term>
              <Term t="JK Sijil">Halaman Sijil: sijil dan senarai penerima anugerah XPRO bagi semua unit. Halaman lain ikut peranan asal.</Term>
              <Term t="Penapis Sijil">Sistem, subjek dan jurusan memilih anugerah yang dicetak: setiap sijil hanya menyenaraikan anugerah pensyarah dalam pilihan itu, dan pensyarah tanpa anugerah dalam pilihan itu tidak mendapat sijil. Jurusan hanya berkaitan Sapphire, jadi memilih jurusan memaparkan sijil Sapphire sahaja. Tanpa penapis, setiap sijil menyenaraikan semua anugerah pensyarah itu. Sijil ditandatangani oleh Timbalan Pengarah; namanya diambil daripada pengguna berjawatan Timbalan Pengarah di halaman Pengguna. Senarai penerima mengikut penapis yang sama.</Term>
              <Term t="Pilih pensyarah (Sijil)">Cari pensyarah dengan kod atau nama penuh, klik satu atau beberapa kod, kemudian tekan Papar. Hanya sijil pensyarah yang dipilih dipaparkan dan dimuat turun. Letak tetikus pada kod untuk melihat nama penuh. Tekan Semua atau Kosongkan untuk kembali ke semua pensyarah.</Term>
              <Term t="JK Kecemerlangan">Semua pelajar dan keputusan semua subjek di semua halaman, kerana jawatankuasa ini merancang program untuk seluruh kolej. Ini termasuk markah Diagnostik dan Status markah semua kelas dan semua subjek, untuk memantau kemasukan markah. Profil pensyarah ikut peranan asal.</Term>
              <Term t="Ketua Unit">Semua keputusan dan profil pelajar, termasuk di halaman Kecemerlangan. Keputusan dan profil pensyarah: pensyarah dalam unitnya sahaja.</Term>
              <Term t="Pensyarah">Keputusan pelajar: semua pelajar bagi semua subjek (TOV, Diagnostik, PSPM, PNGS dan PNGK), di semua halaman termasuk Senarai pelajar, Profil pelajar, Unit dan Diagnostik, serta muat turun. Data pensyarah kekal peribadi: anda hanya melihat prestasi, profil, slip dan kedudukan anda sendiri.</Term>
              <Term t="Perjalanan gred">Carta dalam profil pelajar. <b>Semua subjek</b>: satu garis setiap subjek, TOV ke PSPM sahaja. Tekan satu subjek untuk melihat perjalanannya dengan Diagnostik: TOV, D1, D2, D3 dan PSPM bagi setiap semester, dalam nilai gred (gred Diagnostik ditukar kepada NG). Garis putus-putus kuning ialah sasaran setiap semester; garis menegak memisahkan Sem I dan Sem II. Sentuh titik untuk gred dan markah. Sebelum PSPM keluar, carta subjek sudah memaparkan TOV dan Diagnostik. <b>Download profil</b> sentiasa mengandungi carta semua subjek dan carta setiap subjek dengan Diagnostik (dua sebaris), walau apa pun pilihan di skrin.</Term>
              <Term t="Perjalanan gred (profil pensyarah)">Kad di profil pensyarah dan Prestasi saya, selepas kad Kelas. Dua set: <b>Semester I</b> dan <b>Semester II</b> (III / IV bagi SES 3|4), sentiasa kedua-duanya walau apa pun PSPM semester dipilih di atas; penapis sistem (SDS, SES) dan sesi diikut. Setiap set ada carta <b>semua kelas</b> (satu garis setiap kelas × subjek × sistem, jika lebih daripada satu kelas) dan carta setiap kelas: min NG kelas bagi TOV, D1, D2, D3 (jika ada markah D3 semester itu) dan PSPM, dengan garis putus-putus kuning bagi min sasaran kelas. Setiap titik ialah purata NG pelajar kelas yang ada gred bagi langkah itu (gred Diagnostik ditukar kepada NG); sentuh titik untuk melihat berapa pelajar dikira. Angka setiap langkah juga dicetak di bawah carta; — bermaksud belum ada markah atau gred, dan garis melangkau langkah itu. Kelas dari senarai pensyarah × kelas, jadi carta keluar sebelum PSPM. Kad ini dipaparkan di skrin sahaja; <b>Download profil</b> tidak mencetaknya.</Term>
              <Term t="Profil pelajar: kelas dan pensyarah">Semua pengguna boleh membuka profil mana-mana pelajar untuk melihat keputusan semua subjek, serta kelas dan pensyarah setiap subjek bagi Sem I dan Sem II, walaupun keputusan PSPM belum keluar. Di halaman Pelajar, Sem II / IV boleh dipilih sebaik senarai kelas Sem II dimuat naik (kelas pelajar bagi semester itu); halaman dibuka pada Sem II / IV hanya selepas keputusannya ada.</Term>
              <Term t="Privasi pensyarah">Yang dirahsiakan ialah prestasi dan kedudukan pensyarah: halaman Pensyarah, profil dan slip pensyarah lain, kedudukan dan podium pensyarah. Pensyarah hanya melihat data sendiri, Ketua Unit unitnya, Ketua Jabatan unit dalam jabatannya, dan Pengurusan semua. Keputusan pelajar terbuka kepada semua pengguna.</Term>
            </dl>
          </Sec>

          <Sec id="keselamatan" title="Keselamatan dan privasi">
            <Security />
          </Sec>

          <Sec id="muatnaik" title="Muat naik data">
            <dl>
              <Term t="PSPM, SPM, BMKPM, mengajar">Dimuat naik oleh admin sahaja, di halaman Data.</Term>
              <Term t="Sesi semasa dan sesi (demo)">Setiap halaman dibuka pada sesi semasa (kini 2026/2027). Sesi <b>(demo)</b> ialah data contoh untuk rujukan admin sahaja: pengguna lain tidak nampak sesi ini dalam senarai sesi, dan pautan ke sesi itu dibuka pada sesi semasa. Sesi demo tidak menerima muat naik dan tidak boleh dijadikan sesi semasa.</Term>
              <Term t="Tab halaman Data">Admin: tab <b>Status dataset</b> menunjukkan apa yang sudah ada bagi sesi dipilih. Setiap dataset (Pelajar, Keputusan SPM, Pensyarah, Pensyarah × kelas, PSPM, Diagnostik, Min BMKPM, Peserta GLAM, Rujukan) ada tabnya sendiri; tanda ✓ pada tab bermaksud data sudah ada. Fail keputusan PSPM daripada BMKPM boleh dimuat naik seperti yang diterima. Subjek W, HQ dan DE tidak dikira dalam PNGS dan tidak dianalisis; PNGS dan PNGK yang disimpan ialah nilai rasmi dalam fail. <b>Peserta GLAM</b>: lajur SEM, NO MATRIK, KOD SUBJEK (contoh DM015 atau DM), NAMA dan KELAS; jika NO MATRIK kosong, pelajar dipadankan ikut nama (dan kelas jika ada nama sama). Muat naik menggantikan senarai bagi subjek dan semester yang ada dalam fail sahaja; subjek lain kekal.</Term>
              <Term t="Diagnostik">Ketua Unit: semua kelas dan subjek unitnya. Pensyarah: kelas dan subjek yang diajar sahaja. Baris di luar skop ditolak semasa pratonton.</Term>
              <Term t="Fail gabungan D1 + D2 + D3">Pilih <b>D1 + D2 + D3</b> di kad Diagnostik (halaman Muat naik diagnostik, atau halaman Data bagi admin) untuk memuat naik satu fail dengan lajur NO MATRIK, SUBJEK, DIAGNOSTIK 1, DIAGNOSTIK 2 dan DIAGNOSTIK 3 (atau ULTIMATE SPARK). Ketiga-tiga markah disimpan serentak. Fail kemajuan yang besar (banyak helaian) boleh dimuat naik terus kerana helaian markah dibaca dalam pelayar. Perkataan seperti TH, MC, KELUAR, PINDAH dan ralat formula (#N/A) tidak disimpan; bilangannya dipaparkan dalam pratonton. Muat naik semula mengemas kini markah.</Term>
              <Term t="Langkah">Kad Diagnostik dibuka pada <b>Sem II / IV</b>, semester semasa, supaya markah Sem I / III tidak diganti secara tidak sengaja. Pilih Sem I / III hanya untuk membetulkan markah semester lepas. Pilih semester dan D1 / D2 / D3 → muat turun templat (pilihan) → pilih fail .xlsx atau .csv → Pratonton → <b>Sahkan &amp; simpan</b>. Data hanya disimpan selepas butang Sahkan &amp; simpan ditekan. Video <b>Panduan Diagnostik</b> di atas menunjukkan setiap langkah, termasuk mengisi markah dalam Excel.</Term>
              <Term t="Semak status markah">Di bawah kad Diagnostik (halaman Muat naik diagnostik, dan tab Diagnostik halaman Data bagi admin) ada <b>Semak status markah</b>, sama seperti Diagnostik → Status markah: pilih Sem I / III atau Sem II / IV dan D1, D2 atau D3, serta penapis Program, Sistem, Jurusan dan Subjek. Setiap kelas × subjek ditanda <b>Lengkap</b>, <b>Separa</b> atau <b>Belum</b>, dengan tab Kelas, Pensyarah, Subjek, Unit dan Pelajar tiada markah; tekan kelas untuk senarai pelajar. Dibuka pada Sem II / IV dan ujian terkini yang ada markah. Skop sama seperti Status markah di halaman Diagnostik: pensyarah melihat kelas sendiri, Ketua Unit unitnya, JK Kecemerlangan semua kelas. Selepas Sahkan &amp; simpan, status dikemas kini terus.</Term>
              <Term t="Tindih">Markah baharu menggantikan markah lama bagi pelajar dan subjek yang ada dalam fail. Pelajar yang tiada dalam fail tidak terjejas.</Term>
            </dl>
          </Sec>
        </div>
      </div>
    </div>
  );
}
