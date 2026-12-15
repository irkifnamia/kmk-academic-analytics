"use client";
import { useState } from "react";

/** YouTube guide video that loads only when played: a still image until then, so Panduan stays light. */
export type Chapter = { at: number; label: string };
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export default function GuideVideo({ id, title, poster, who, chapters = [] }: { id: string; title: string; poster: string; who: string; chapters?: Chapter[] }) {
  const [on, setOn] = useState(false);
  const [start, setStart] = useState(0);
  const play = (at: number) => { setStart(at); setOn(true); };
  return (
    <figure>
      <div className="relative aspect-video overflow-hidden rounded-xl bg-navy-900 shadow-sm">
        {on ? (
          <iframe key={start} className="absolute inset-0 h-full w-full" src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&modestbranding=1&start=${start}`}
            title={title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
        ) : (
          <button type="button" onClick={() => play(0)} aria-label={`Main video: ${title}`} className="group absolute inset-0 h-full w-full">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={poster} alt="" loading="lazy" className="h-full w-full object-cover" />
            <span className="absolute inset-0 bg-navy-900/0 transition-colors group-hover:bg-navy-900/15">
              <span className="absolute left-[74%] top-1/2 grid h-14 w-14 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-kgold shadow-[0_8px_24px_rgba(0,0,0,.45)] ring-4 ring-navy-900/40 transition-transform group-hover:scale-110 sm:h-20 sm:w-20">
                <svg viewBox="0 0 24 24" className="ml-1 h-7 w-7 fill-navy-900 sm:h-8 sm:w-8" aria-hidden><path d="M8 5v14l11-7z" /></svg>
              </span>
            </span>
          </button>
        )}
      </div>
      <figcaption className="mt-2 flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
        <span className="font-semibold text-navy-900">{title}</span>
        <span className="text-xs text-muted">{who} · <a href={`https://youtu.be/${id}`} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-navy-900">Buka di YouTube</a></span>
      </figcaption>
      {chapters.length > 0 && (
        <ol className="mt-3 grid gap-1 text-sm" aria-label={`Bahagian ${title}`}>
          {chapters.map((c) => (
            <li key={c.at}>
              <button type="button" onClick={() => play(c.at)} className="group flex w-full items-baseline gap-3 rounded-lg px-2 py-1 text-left hover:bg-navy-50">
                <span className="w-11 shrink-0 font-semibold tabular-nums text-navy-700 group-hover:underline">{mmss(c.at)}</span>
                <span className="text-ink">{c.label}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </figure>
  );
}
