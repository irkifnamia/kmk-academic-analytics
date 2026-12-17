/** How the site protects accounts and data, in plain words for staff. Used in Panduan and on the public page linked from login. */
const POINTS: [string, React.ReactNode][] = [
  ["Log masuk", <>Setiap staf log masuk dengan kod pengguna dan kata laluan sendiri. Kata laluan disimpan dalam bentuk tersulit yang tidak boleh dibaca semula oleh sesiapa, termasuk admin. Kata laluan pertama ialah No. KP anda; sila tukar selepas log masuk pertama.</>],
  ["Sesi", <>Anda dilog keluar secara automatik selepas 12 jam. Apabila kata laluan ditukar, semua peranti lain yang masih log masuk akan dilog keluar.</>],
  ["Akses mengikut peranan", <>Lima peranan: Admin, Pengurusan, Ketua Jabatan, Ketua Unit dan Pensyarah. Setiap halaman dan setiap muat turun disemak di pelayan mengikut peranan anda, bukan sekadar disembunyikan daripada menu.</>],
  ["Skop data", <>Ketua Jabatan melihat unit dalam jabatannya, Ketua Unit melihat unitnya, dan pensyarah melihat nama dan keputusan pelajar dalam kelas sendiri. Dalam kedudukan dan carta, pensyarah lain dipaparkan sebagai P1, P2 dan seterusnya, dan kumpulan kurang daripada 5 pelajar disembunyikan.</>],
  ["Rekod penggunaan", <>Log masuk, halaman yang dibuka, muat turun dan muat naik direkodkan bersama masa dan jenis peranti, untuk tujuan pemantauan. Rekod ini hanya boleh dilihat oleh admin dan dipadam selepas 12 bulan.</>],
  ["Data dan sambungan", <>No. KP tidak disimpan dalam bentuk asal. Semua sambungan ke laman ini disulitkan (HTTPS), dan pangkalan data hanya boleh dicapai oleh pelayan aplikasi.</>],
  ["Tanya data (AI)", <>Hanya soalan anda dan senarai lajur dihantar kepada AI (Claude, Anthropic), tanpa nama, no. matrik atau keputusan pelajar. Pertanyaan yang ditulis oleh AI hanya boleh membaca data, ikut skop peranan anda. Laporan AI ditulis daripada jumlah dan peratus sahaja.</>],
  ["Tanggungjawab anda", <>Jangan kongsi kata laluan. Log keluar selepas menggunakan komputer bersama. Fail PDF dan Excel yang dimuat turun mengandungi data pelajar: simpan dengan selamat dan gunakan untuk urusan rasmi sahaja.</>],
];

export default function Security() {
  return (
    <dl>
      {POINTS.map(([t, d]) => (
        <div key={t} className="grid gap-1 border-t border-navy-50 py-2.5 first:border-t-0 sm:grid-cols-[9rem_1fr] sm:gap-4">
          <dt className="font-semibold text-navy-900">{t}</dt>
          <dd className="text-ink">{d}</dd>
        </div>
      ))}
    </dl>
  );
}
