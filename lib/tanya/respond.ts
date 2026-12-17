import "server-only";
import { NextResponse } from "next/server";
import { TanyaError } from "./run";

/** Turn an error into a JSON reply with a Malay message. Unknown errors are logged and given a plain message. */
export function fail(e: unknown) {
  if (e instanceof TanyaError) return NextResponse.json({ error: e.message }, { status: e.status });
  console.error("[tanya]", e);
  return NextResponse.json({ error: "Ralat tidak dijangka. Cuba lagi sebentar." }, { status: 500 });
}

/** Read and trim a text field from a JSON body. */
export function field(body: unknown, name: string, max: number): string {
  const v = (body as Record<string, unknown> | null)?.[name];
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}
