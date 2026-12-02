/** Shown instantly on every navigation while the page's data loads. */
export default function Loading() {
  const bar = "animate-pulse rounded-xl bg-navy-100/70";
  return (
    <div aria-busy="true" aria-label="Memuatkan">
      <div className={`${bar} h-8 w-64`} />
      <div className="mt-3 h-1.5 w-28 rounded-full bg-kgold/70" />
      <div className={`${bar} mt-4 h-4 w-96 max-w-full`} />
      <div className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-5">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="stat"><div className={`${bar} h-3 w-16`} /><div className={`${bar} mt-3 h-7 w-20`} /></div>
        ))}
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <div className="card"><div className={`${bar} h-4 w-48`} /><div className={`${bar} mt-6 h-64`} /></div>
        <div className="card"><div className={`${bar} h-4 w-40`} /><div className={`${bar} mt-6 h-64`} /></div>
      </div>
    </div>
  );
}
