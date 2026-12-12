import { redirect } from "next/navigation";

/** Moved: the recipient list now lives under the JK Sijil page (/sijil/senarai), which checks access itself. */
export default async function OldXproSenarai({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  redirect(`/sijil/senarai?${new URLSearchParams(Object.fromEntries(Object.entries(sp).filter(([, v]) => v)) as Record<string, string>)}`);
}
