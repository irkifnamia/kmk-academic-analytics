"use client";
/** Filter row: applies as soon as a dropdown changes. One row on desktop, a scrollable strip on mobile.
 *  action (optional) sends the row elsewhere, e.g. "/admin/data#semak-status" to come back to that section. */
export default function Filters({ children, action }: { children: React.ReactNode; action?: string }) {
  return (
    <form action={action} onChange={(e) => (e.currentTarget as HTMLFormElement).requestSubmit()}
      className="-mx-4 flex items-center gap-2 overflow-x-auto pb-1 pl-4 pr-12 sm:pr-0 [mask-image:linear-gradient(to_right,black_85%,transparent)] sm:mx-0 sm:[mask-image:none] sm:flex-wrap sm:overflow-visible sm:px-0 lg:justify-end [&>select]:w-auto [&>select]:shrink-0">
      {children}
      <noscript><button className="btn-ghost">Papar</button></noscript>
    </form>
  );
}
