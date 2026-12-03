"use client";
/** Filter row: applies as soon as a dropdown changes. One row on desktop, a scrollable strip on mobile. */
export default function Filters({ children }: { children: React.ReactNode }) {
  return (
    <form onChange={(e) => (e.currentTarget as HTMLFormElement).requestSubmit()}
      className="-mx-4 flex items-center gap-2 overflow-x-auto pb-1 pl-4 pr-12 sm:pr-0 [mask-image:linear-gradient(to_right,black_85%,transparent)] sm:mx-0 sm:[mask-image:none] sm:flex-wrap sm:overflow-visible sm:px-0 lg:justify-end [&>select]:w-auto [&>select]:shrink-0">
      {children}
      <noscript><button className="btn-ghost">Papar</button></noscript>
    </form>
  );
}
