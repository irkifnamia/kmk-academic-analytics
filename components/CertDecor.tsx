// Background art for the A4 Sijil Pencapaian: soft white-grey page, glossy navy and gold
// ribbons in the top-left and bottom-right corners, and fine gold line waves in the
// top-right and bottom-left corners. Drawn in millimetres (viewBox 0 0 210 297) under the frame.

const N_LINES = 22;
// Outer and inner curves of the line wave, tucked into the top-right corner so it stays clear of the text;
// the evenly spaced lines in between are blended from them.
const WAVE_A = [146, 8, 170, 36, 164, 54, 203, 64];
const WAVE_B = [182, 8, 190, 18, 190, 28, 203, 34];

const waveLines = Array.from({ length: N_LINES }, (_, i) => {
  const t = i / (N_LINES - 1);
  const p = WAVE_A.map((a, k) => (a + (WAVE_B[k] - a) * t).toFixed(2));
  return `M${p[0]} ${p[1]}C${p[2]} ${p[3]} ${p[4]} ${p[5]} ${p[6]} ${p[7]}`;
});

function Ribbons({ id }: { id: string }) {
  return (
    <>
      <path d="M0 0H66C34 12 12 34 0 52Z" fill={`url(#${id}navy)`} />
      <path d="M0 38C8 24 24 9 48 0H58C32 9 12 26 0 46Z" fill={`url(#${id}sheen)`} opacity={0.6} />
      <path d="M-1 50C12 32 32 12 64 -1C28 8 8 28 -1 44Z" fill={`url(#${id}gold)`} />
      <path d="M-1 59C14 40 38 17 74 -1C40 11 16 33 -1 56.5Z" fill={`url(#${id}gold)`} opacity={0.9} />
      <path d="M-1 47.5C10 31 29 12 60 -1" fill="none" stroke="#fff6cf" strokeWidth={0.3} opacity={0.9} />
    </>
  );
}

export function CertDecor({ uid }: { uid: string }) {
  // Each certificate on the page gets its own gradient ids.
  const id = `cd${uid.replace(/[^a-zA-Z0-9]/g, "")}`;
  const turn = "rotate(180 105 148.5)";
  return (
    <svg viewBox="0 0 210 297" aria-hidden style={{ position: "absolute", inset: 0, width: "210mm", height: "297mm" }}>
      <defs>
        <radialGradient id={`${id}bg`} cx="50%" cy="45%" r="75%">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset=".6" stopColor="#f6f7fa" />
          <stop offset="1" stopColor="#e4e7ee" />
        </radialGradient>
        <linearGradient id={`${id}navy`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#070d3a" />
          <stop offset=".45" stopColor="#16246e" />
          <stop offset=".75" stopColor="#2b3f9a" />
          <stop offset="1" stopColor="#101a5a" />
        </linearGradient>
        <linearGradient id={`${id}sheen`} x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#3f5fc0" stopOpacity="0" />
          <stop offset=".5" stopColor="#6f8be0" />
          <stop offset="1" stopColor="#3f5fc0" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`${id}gold`} x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#8a6a10" />
          <stop offset=".22" stopColor="#e2bd4a" />
          <stop offset=".38" stopColor="#fff2b8" />
          <stop offset=".52" stopColor="#d9ad2e" />
          <stop offset=".7" stopColor="#9c7714" />
          <stop offset=".86" stopColor="#f1d27a" />
          <stop offset="1" stopColor="#b38a1c" />
        </linearGradient>
        <linearGradient id={`${id}line`} x1="120" y1="0" x2="200" y2="120" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#e9cf7a" />
          <stop offset=".5" stopColor="#c9a227" />
          <stop offset="1" stopColor="#e0bd55" />
        </linearGradient>
        <clipPath id={`${id}inner`}>
          <rect x="13.4" y="13.4" width="183.2" height="270.2" />
        </clipPath>
      </defs>
      <rect x="7" y="7" width="196" height="283" fill={`url(#${id}bg)`} />
      <g clipPath={`url(#${id}inner)`}>
        <g transform="translate(13.4 13.4)"><Ribbons id={id} /></g>
        <g transform={`${turn} translate(13.4 13.4)`}><Ribbons id={id} /></g>
        {[undefined, turn].map((tf, k) => (
          <g key={k} transform={tf} fill="none" stroke={`url(#${id}line)`} strokeWidth={0.14} opacity={0.7}>
            {waveLines.map((d, i) => <path key={i} d={d} />)}
          </g>
        ))}
      </g>
    </svg>
  );
}
