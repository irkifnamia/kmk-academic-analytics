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
  pensyarah: { id: "4SS4B2nhTWw", title: "Panduan Pensyarah", poster: "/guide/pensyarah.jpg", who: "Pensyarah, Ketua Unit, JK XPRO, JK Kecemerlangan" },
  pengurusan: { id: "MGsUwmWE4cU", title: "Panduan Pengurusan", poster: "/guide/pengurusan.jpg", who: "Pengarah, Timbalan Pengarah, Ketua Jabatan" },
};

export default async function GuidePage() {
  const user = await requireUser();
  const role = user.homeRole ?? user.role;
  const videos = role === "admin" ? [VIDEOS.pensyarah, VIDEOS.pengurusan]
    : role === "management" || role === "ketua_jabatan" ? [VIDEOS.pengurusan] : [VIDEOS.pensyarah];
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
      <PageHeader title="Panduan" sub="Maksud istilah dan cara setiap nombor di laman ini dikira." />

      <div id="video" className="no-print mb-6 scroll-mt-20">
        <Card title="Video panduan" hint="Tonton cara menggunakan laman ini, kira-kira 6 minit, dengan sari kata. Data dalam video ialah data contoh.">
          <div className={videos.length > 1 ? "grid gap-6 md:grid-cols-2" : "max-w-3xl"}>
            {videos.map((v) => <GuideVideo key={v.id} {...v} />)}
          </div>
        </Card>
      </div>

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
              <Term t="Min BMKPM">Min NG peringkat kebangsaan bagi subjek dan program itu, seperti yang dikeluarkan oleh BMKPM (dimuat naik oleh admin).</Term>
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
              <Term t="Tiada TOV">Pelajar yang tiada gred dari sumber di atas (contohnya tiada gred SPM, tiada markah Diagnostik 1, atau tidak menduduki PSPM I / III) ditanda <b>Tiada TOV</b>. Subjek itu tiada sasaran dan lonjakan, dan tidak dikira dalam peratus Capai sasaran.</Term>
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
              <Term t="Bilangan sahaja">Peratus hanya dipaparkan apabila terdapat sekurang-kurangnya 5 pelajar TOV A. Jika kurang, hanya bilangan dipaparkan (contohnya 3/4), supaya 1 daripada 1 tidak kelihatan seperti 100%.</Term>
              <Term t="Podium Kekal A">Di halaman Unit, pensyarah dengan % Kekal A tertinggi (sekurang-kurangnya 5 pelajar TOV A).</Term>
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
            </dl>
            <Eg>Min NG kelas 3.20, min KMK 3.05, min BMKPM 3.10 → +0.15 berbanding KMK, +0.10 berbanding BMKPM.</Eg>
            <dl className="mt-2">
              <Term t="Keseluruhan">Bila beberapa kelas digabung, min dikira daripada semua pelajar sekali gus, jadi kelas yang lebih ramai pelajar memberi kesan lebih besar.</Term>
              <Term t="Warna">Hijau: lebih baik. Merah: lebih rendah. Kelabu: perbezaan ±0.05 atau kurang, dikira setara.</Term>
            </dl>
          </Sec>

          <Sec id="kad" title="Kad dan peratus">
            <dl>
              <Term t="Bil. pelajar">Bilangan pelajar yang mempunyai gred PSPM bagi pilihan semasa.</Term>
              <Term t="% A, % A−">Peratus pelajar yang mendapat gred tepat A, atau tepat A−.</Term>
              <Term t="% C+ dan ke atas">Peratus pelajar dengan gred C+ atau lebih tinggi.</Term>
              <Term t="Lulus (C ke atas)">Peratus pelajar dengan gred C atau lebih tinggi. Digunakan untuk diagnostik dan perbandingan dengan PSPM.</Term>
              <Term t="Taburan gred">Bilangan pelajar bagi setiap gred. Klik pada bar untuk melihat senarai pelajar (jika anda dibenarkan melihat nama).</Term>
              <Term t="Penapis pilihan berbilang">Penapis seperti sistem, subjek, jurusan, unit, jabatan, kelas, program, gred dan gabungan gred membenarkan lebih daripada satu pilihan. Tekan penapis, tandakan pilihan, atau tekan Pilih semua / Kosongkan, kemudian Guna (atau Siap, lalu Tapis di senarai pelajar Unit). Tiada pilihan bermaksud semua. Sesi dan semester kekal satu pilihan. Penapis Sesi sentiasa dipaparkan di setiap halaman, walaupun hanya ada satu sesi (contohnya 2026/2027 (demo)). Di Diagnostik, senarai kelas dan nama pelajar dibuka apabila satu subjek dipilih.</Term>
              <Term t="Sesi demo">Sesi yang bertanda <b>(demo)</b>, contohnya 2026/2027 (demo), ialah data demo untuk rujukan sahaja dan bukan keputusan sebenar. Data sebenar dimuat naik ke sesi sebenar yang berasingan (Admin → Data, + Sesi baharu, contohnya 2026/2027), jadi data demo tidak ditimpa. Muat naik tidak diterima untuk sesi demo. Pilih sesi dalam penapis Sesi di setiap halaman, termasuk Sijil; sijil daripada sesi demo bertulis Sesi 2026/2027 (demo). Sesi sebenar disenaraikan dahulu, dan halaman Trend hanya membandingkan sesi sebenar dengan sesi sebenar (atau demo dengan demo).</Term>
            </dl>
          </Sec>

          <Sec id="diagnostik" title="Diagnostik">
            <p>Setiap semester ada Diagnostik 1 (D1) dan Diagnostik 2 (D2). Pensyarah memasukkan markah dalam peratus; laman ini menukarnya kepada gred dan NG mengikut skala rasmi STPM / Matrikulasi.</p>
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
              <Term t="D1 → D2 → PSPM">Halaman Diagnostik, Trend dan profil pelajar meletakkan D1, D2 dan PSPM bersebelahan untuk melihat perjalanan pelajar dalam satu semester.</Term>
              <Term t="Penapis Trend">Halaman Trend boleh ditapis ikut sesi, unit, subjek, sistem dan jurusan (pilih semua, beberapa atau kosongkan). Semua carta dan jadual di halaman itu mengikut penapis. NG subjek, capai sasaran dan diagnostik hanya mengira subjek yang dipilih. PNGS ialah purata seorang pelajar, jadi penapis unit dan subjek memilih pelajar yang mengambil subjek itu dalam semester tersebut. Pilihan subjek mengikut unit yang dipilih. Angka Trend ialah jumlah seluruh KMK tanpa nama, sama seperti halaman PSPM, jadi semua peranan melihat angka yang sama; senarai pelajar yang dibuka dari jadual subjek tetap mengikut akses masing-masing.</Term>
            </dl>
            <Eg>Markah 72% → B+ (NG {ng("B+")}). Diagnostik tidak dinilai dengan sasaran atau lonjakan; kedua-duanya hanya diukur dari TOV ke PSPM.</Eg>
          </Sec>

          <Sec id="unit" title="Halaman unit">
            <dl>
              <Term t="Tujuan">Analisis prestasi subjek sebuah unit (contoh unit Matematik: AM, DM, SM) mengikut kelas, jurusan, sistem dan pelajar. Nama pensyarah dipaparkan di podium; dalam kedudukan pensyarah, pensyarah hanya melihat namanya sendiri.</Term>
              <Term t="Akses">Semua ahli unit (pensyarah dan Ketua Unit): unit sendiri. Ketua Jabatan: unit dalam jabatannya. Admin dan Pengurusan: semua unit. Dalam senarai pelajar, pensyarah melihat keputusan subjek yang diajarnya bagi semua pelajar, dan semua subjek bagi pelajar kelasnya; Ketua Unit juga melihat semua subjek unitnya bagi semua pelajar. Ketua Jabatan, JK Kecemerlangan, Admin dan Pengurusan melihat semua.</Term>
              <Term t="Kad">Nombor besar ialah PSPM (— jika PSPM belum keluar). Baris kecil di bawah min NG menunjukkan D1 dan D2. Capai sasaran dan lonjakan hanya untuk PSPM kerana kedua-duanya diukur dari TOV ke PSPM; diagnostik tidak mempunyai sasaran atau lonjakan.</Term>
              <Term t="Podium">Tiga tempat teratas pensyarah unit bagi min NG PSPM dan lonjakan PSPM, semua kelas pensyarah digabung, dibundarkan kepada 2 titik perpuluhan. Nilai seri berkongsi tempat. Ini satu-satunya bahagian halaman unit yang memaparkan nama pensyarah, sebagai penghargaan.</Term>
              <Term t="Pergerakan min NG">Min NG TOV → Diagnostik 1 → Diagnostik 2 → PSPM bagi semester yang dipilih: satu garis bagi semua pelajar dan satu garis bagi setiap subjek dan sistem.</Term>
              <Term t="Kedudukan pensyarah">Tiga jadual (PSPM, TOV, Diagnostik) dengan ukuran yang sama seperti kedudukan kelas, satu baris bagi setiap pensyarah × subjek, semua kelas pensyarah digabung. Di halaman Unit, carta Lonjakan dan Kekal A pensyarah dipaparkan di atas jadual PSPM. Pensyarah hanya melihat namanya sendiri; yang lain dipaparkan sebagai P1, P2 … Ketua Unit, Ketua Jabatan, Admin dan Pengurusan melihat nama.</Term>
              <Term t="Dari TOV ke PSPM">Bilangan pelajar mengikut gred TOV (baris, di kiri) dan gred PSPM (lajur, di atas). Jumlah TOV di hujung kanan; Jumlah PSPM di baris bawah. Bingkai kuning = capai sasaran. Tekan nombor untuk senarai pelajar itu.</Term>
              <Term t="Carta min NG">Min NG TOV dan min NG PSPM bagi setiap jurusan (kumpulan bar) dan sistem (warna). Bar kelabu = semua sistem. Kedua-dua carta menggunakan paksi yang sama.</Term>
              <Term t="Kedudukan kelas">Tiga jadual: PSPM (min NG, lonjakan, % A dan A-, % B- ke bawah), TOV (min NG TOV, % A dan A-, % B- ke bawah) dan Diagnostik (min markah D1 dan D2). Kedudukan dikira dalam setiap subjek; nilai seri berkongsi kedudukan.</Term>
              <Term t="Senarai pelajar">Satu baris bagi setiap pelajar × subjek semester itu. Status sasaran, lonjakan dan band ikut PSPM (— jika PSPM belum keluar). Tapis ikut kelas, gred TOV, gred PSPM, status sasaran, band, gabungan gred TOV, gabungan gred PSPM, PNGS, PNGK dan julat markah D1 / D2 (boleh pilih lebih daripada satu bagi setiap penapis, kemudian tekan Tapis), kemudian muat turun Excel, CSV atau PDF untuk memasukkan pelajar ke program.</Term>
            </dl>
          </Sec>

          <Sec id="jk" title="XPRO, Sijil dan Kecemerlangan">
            <dl>
              <Term t="Min NG pensyarah">Min NG PSPM semua pelajar yang diajar oleh pensyarah dalam satu subjek dan sistem (semua kelas digabung).</Term>
              <Term t="Lonjakan pensyarah">Lonjakan min semua pelajar pensyarah dalam satu subjek dan sistem, dibundarkan kepada 2 titik perpuluhan, kemudian diberi band seperti biasa.</Term>
              <Term t="Emas">Sem I / III dan II / IV. Min NG pensyarah lebih tinggi daripada min BMKPM bagi subjek dan sistem yang sama.</Term>
              <Term t="Opal">Sem I / III dan II / IV. Lonjakan cemerlang: lonjakan pensyarah +0.33 ke atas (band A atau A*).</Term>
              <Term t="Amethyst">Sem II / IV sahaja. Mencapai lonjakan: lonjakan pensyarah 0.00 hingga bawah +0.33 (band B). Band A atau A* menerima Opal, bukan Amethyst.</Term>
              <Term t="Sapphire">Sem I / III dan II / IV. Dinilai berasingan bagi setiap jurusan (Sains Hayat, Sains Fizikal, Sains Teknologi, Sains Komputer, Perakaunan) dalam setiap subjek dan sistem: 5 min NG tertinggi pensyarah bagi pelajar jurusan itu, dibundarkan kepada 2 titik perpuluhan. Nilai seri berkongsi kedudukan, jadi penerima boleh lebih daripada 5 orang. Contoh: SK SDS mempunyai tiga kategori Sapphire, iaitu Hayat, Fizikal dan Teknologi.</Term>
              <Term t="Lencana">Penerima anugerah memaparkan lencana pada profil pensyarah bagi PSPM yang dipilih.</Term>
              <Term t="Gabungan gred">Gred empat subjek pelajar, dikira mengikut bilangan setiap gred. Disusun dari 4A, 3A 1A−, 3A 1B+ hingga 4F.</Term>
              <Term t="Gabungan gred (Unit)">Lajur di senarai pelajar Unit, dinilai berdasarkan TOV dan berdasarkan PSPM: 4A (keempat-empat subjek A), 3A near miss (tepat 3 subjek A dan 1 subjek bukan A, dengan gabungannya di bawah, contoh 3A 1B+), atau gabungan gred itu sendiri bagi pelajar lain (contoh 2A 2A−). Kosong (—) jika gred keempat-empat subjek belum lengkap. 4A, 3A, PNGS dan PNGK dipaparkan bagi setiap baris yang boleh dilihat; gabungan penuh hanya jika anda boleh melihat keempat-empat subjek pelajar itu (jika tidak, bukan 4A atau 3A dipaparkan sebagai —). Sama dalam cetakan, Excel dan CSV.</Term>
              <Term t="Penapis gabungan gred TOV / PSPM">Dua penapis berasingan di senarai pelajar Unit, satu berdasarkan gred TOV dan satu berdasarkan gred PSPM. Setiap satu ada 4A, 3A (near miss) dan setiap gabungan penuh yang wujud semester itu (contoh 3A 1B+, 2A 1A− 1B), disusun dari yang terbaik. Boleh pilih beberapa sekali gus, contoh 4A dan 3A. Jika kedua-dua penapis dipilih, pelajar mesti memenuhi kedua-duanya. 4A dan 3A menapis semua pelajar yang anda nampak; gabungan penuh hanya memadankan pelajar yang anda boleh melihat keempat-empat subjeknya, supaya gred subjek lain tidak terdedah.</Term>
              <Term t="Near miss">Pelajar dengan tepat 3 subjek A dan 1 subjek bukan A. Boleh dinilai berdasarkan TOV (sebelum PSPM) atau keputusan PSPM.</Term>
              <Term t="Akses XPRO">JK XPRO unit (dilantik oleh admin, boleh lebih daripada seorang bagi setiap unit) dan Ketua Unit: subjek unit sendiri, contoh unit Matematik: SM, AM, DM. Ketua Jabatan: unit dalam jabatannya. Ketua JK XPRO, Admin dan Pengurusan: semua subjek. Kedudukan Top 5 tetap dikira dalam kalangan semua pensyarah subjek itu. Butang sijil dan senarai penerima tiada lagi di halaman XPRO bagi semua peranan; kedua-duanya hanya di halaman Sijil (lihat Akses Sijil).</Term>
              <Term t="Akses Sijil">Halaman Sijil (menu Sijil) khas untuk JK Sijil, Admin dan Pengurusan sahaja: lihat dan muat turun sijil pencapaian semua pensyarah penerima anugerah, dan senarai penerima rasmi (berkepala surat KMK), bagi semua unit. JK XPRO, Ketua Unit dan Ketua Jabatan tidak boleh membuka sijil atau senarai penerima kecuali dilantik ke JK Sijil. Butang lihat dan muat turun sijil serta senarai penerima hanya ada di halaman ini, bukan di halaman XPRO. Susunan halaman sama seperti XPRO: penapis PSPM semester, sistem, subjek dan jurusan (pilih semua, beberapa atau kosongkan), diikuti butang Download sijil dan Senarai penerima. Penapis memilih pensyarah yang sijilnya dipaparkan; sijil seorang pensyarah tetap menyenaraikan semua anugerahnya bagi semester tersebut. Senarai penerima mengikut penapis yang sama. Untuk seorang pensyarah sahaja, buka Pilih seorang pensyarah. Pautan lama /xpro/sijil dan /xpro/senarai dibawa ke halaman ini dan akses tetap disemak. Sijil bersaiz A4 dengan bingkai biru tua dan garis emas, reben biru dan emas di sudut kiri atas dan kanan bawah, serta gelombang garis emas halus di sudut kanan atas dan kiri bawah. Di bawah nama pensyarah tertulis: pensyarah bagi subjek; kemudian satu baris tebal yang menggabungkan nama unit dan kod subjek, peperiksaan dan sesi (contoh: Matematik (SM) · PSPM II/IV · Sesi 2026/2027, atau PSPM I/III bagi semester pertama; yang terpanjang, Pengurusan Perniagaan (AP), masih muat satu baris); kemudian telah menerima anugerah berikut. Ruang yang dijimatkan memberi lebih ruang untuk tandatangan Pengarah. Setiap pensyarah menerima sehingga dua sijil: sijil Emas / Opal / Amethyst, dan sijil Sapphire. Pensyarah yang hanya menerima satu jenis mendapat sijil itu sahaja. Pada sijil pertama, setiap baris ditulis: nama anugerah · sebab · sistem dan semester (contoh: Emas · Melebihi Min BMKPM · SDS Semester 2). Sebabnya: Emas Melebihi Min BMKPM, Opal Lonjakan Cemerlang, Amethyst Mencapai Lonjakan. Sijil Sapphire menulis satu baris penuh bagi setiap jurusan, setiap satu dengan ikon Sapphire (contoh: Sapphire · Lima Min Tertinggi Dalam Jurusan · Jurusan Sains Hayat · SES Semester 4). Senarai anugerah sentiasa bersaiz 11pt dan boleh melebar sedikit melepasi ruang teks supaya baris Sapphire terpanjang kekal satu baris; baris yang lebih panjang (contohnya jika ada lebih daripada satu subjek) bersambung ke baris kedua di bawah teks. Download semua sijil mencetak kedua-dua sijil seorang pensyarah berturutan (Emas / Opal / Amethyst dahulu, kemudian Sapphire), mengikut nama. Kiraan di halaman menunjukkan jumlah sijil, bilangan pensyarah, dan pecahan mengikut jenis. Sistem dan semester: PSPM I/III ditulis SDS Semester 1, SES Semester 1 (SES 1|2) dan SES Semester 3 (SES 3|4); PSPM II/IV ditulis SDS Semester 2, SES Semester 2 (SES 1|2) dan SES Semester 4 (SES 3|4). Penapis dan senarai penerima masih menggunakan singkatan SDS, SES 1|2 dan SES 3|4. Jika anugerah seorang pensyarah melibatkan lebih daripada satu subjek, semua subjek disenaraikan (dipisah dengan dan) dan setiap baris anugerah turut menyebut subjeknya. Jarak antara baris dirapatkan apabila senarai anugerah panjang supaya tandatangan kekal dalam bingkai.</Term>
              <Term t="Slip pensyarah">Halaman XPRO boleh memuat turun slip pencapaian atau slip perancangan semua pensyarah bagi subjek dalam skop, satu slip setiap muka surat, untuk diedarkan.</Term>
              <Term t="Akses Kecemerlangan">JK Kecemerlangan (dilantik oleh admin, boleh lebih daripada seorang), Admin dan Pengurusan: semua pelajar dan semua subjek. Ketua Jabatan: pelajar yang mengambil subjek jabatannya, dengan keempat-empat subjek. Ketua Unit: pelajar yang mengambil subjek unitnya dan near miss bagi subjek itu sahaja; gred subjek lain hanya dipaparkan bagi pelajar kelasnya, dan pelajar lain dipaparkan dengan kategori 4A atau 3A near miss sahaja (gabungan lain dipaparkan sebagai —). Senarai yang dipilih ikut gabungan hanya menamakan pelajar yang keempat-empat subjeknya boleh dilihat. Carta dan bilangan meliputi semua pelajar dalam skop. Muat turun Excel, CSV dan PDF ikut peraturan yang sama.</Term>
              <Term t="Lantikan">Admin melantik ahli JK di halaman Pengguna. Satu unit boleh mempunyai lebih daripada seorang ahli JK XPRO. JK Sijil dilantik dengan butang Sijil di lajur JK, boleh lebih daripada seorang. JK Kecemerlangan ialah satu jawatankuasa untuk seluruh kolej, jadi ahlinya melihat semua pelajar dan keputusan semua subjek di seluruh laman.</Term>
            </dl>
            <Eg>SM SDS, jurusan Hayat: min NG pensyarah bagi pelajar Hayat 3.98, 3.96, 3.96, 3.93, 3.90, 3.90, 3.88. Kedudukan: 1, 2, 2, 3, 4, 4, 5. Ketujuh-tujuh pensyarah menerima Sapphire (Hayat).</Eg>
          </Sec>

          <Sec id="sistem" title="Sistem dan semester">
            <dl>
              <Term t="SDS">Sistem Dua Semester: Semester I dan II dalam satu sesi.</Term>
              <Term t="SES">Sistem Empat Semester: pelajar tahun pertama mengambil Semester I dan II (SES 1|2), pelajar tahun kedua mengambil Semester III dan IV (SES 3|4).</Term>
              <Term t="PSPM 1 / PSPM 2">Peperiksaan hujung semester pertama (Sem I / III) dan kedua (Sem II / IV) dalam sesi.</Term>
              <Term t="Keseluruhan">Gabungan SDS dan SES. Pada slip, ditulis &ldquo;Sistem Dua &amp; Empat Semester&rdquo;.</Term>
            </dl>
          </Sec>

          <Sec id="paparan" title="Siapa nampak apa">
            <dl>
              <Term t="Admin, Pengurusan">Semua data. Admin juga boleh &ldquo;Lihat sebagai&rdquo; pengguna lain.</Term>
              <Term t="Ketua Jabatan">Semua statistik, nama dan keputusan pelajar. Profil pensyarah: pensyarah dalam jabatannya.</Term>
              <Term t="JK Sijil">Halaman Sijil: sijil dan senarai penerima anugerah XPRO bagi semua unit. Halaman lain ikut peranan asal.</Term>
              <Term t="JK Kecemerlangan">Semua pelajar dan keputusan semua subjek di semua halaman, kerana jawatankuasa ini merancang program untuk seluruh kolej. Profil pensyarah ikut peranan asal.</Term>
              <Term t="Ketua Unit">Keputusan semua subjek unitnya bagi semua pelajar, dan semua subjek bagi pelajar kelas yang diajar. Ini juga berlaku di halaman Kecemerlangan. Profil pensyarah: pensyarah dalam unitnya.</Term>
              <Term t="Pensyarah">Statistik keseluruhan boleh dilihat. Keputusan individu: subjek yang anda ajar bagi semua pelajar, dan subjek lain bagi pelajar kelas yang anda ajar sahaja. Ini berlaku di semua halaman, termasuk Unit, Senarai pelajar, Profil pelajar, Profil pensyarah dan Diagnostik, serta muat turun.</Term>
              <Term t="Kumpulan kecil">Bagi pensyarah, statistik kumpulan kurang daripada 5 pelajar (yang bukan pelajar anda) disembunyikan supaya pelajar tidak boleh dikenal pasti.</Term>
            </dl>
          </Sec>

          <Sec id="keselamatan" title="Keselamatan dan privasi">
            <Security />
          </Sec>

          <Sec id="muatnaik" title="Muat naik data">
            <dl>
              <Term t="PSPM, SPM, BMKPM, mengajar">Dimuat naik oleh admin sahaja, di halaman Data.</Term>
              <Term t="Diagnostik">Ketua Unit: semua kelas dan subjek unitnya. Pensyarah: kelas dan subjek yang diajar sahaja. Baris di luar skop ditolak semasa pratonton.</Term>
              <Term t="Langkah">Pilih semester dan D1 / D2 → muat turun templat (pilihan) → pilih fail .xlsx atau .csv → Pratonton → <b>Sahkan &amp; simpan</b>. Data hanya disimpan selepas butang Sahkan &amp; simpan ditekan.</Term>
              <Term t="Tindih">Markah baharu menggantikan markah lama bagi pelajar dan subjek yang ada dalam fail. Pelajar yang tiada dalam fail tidak terjejas.</Term>
            </dl>
          </Sec>
        </div>
      </div>
    </div>
  );
}
