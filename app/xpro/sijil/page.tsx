import { redirect } from "next/navigation";

/** Moved: certificates now live on the JK Sijil page (/sijil), which checks access itself. */
export default async function OldXproSijil({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  redirect(`/sijil?${new URLSearchParams(Object.fromEntries(Object.entries(sp).filter(([, v]) => v)) as Record<string, string>)}`);
}
