import { NextResponse, type NextRequest } from "next/server";
import { logForCurrent, pageName } from "@/lib/track";

/** Page views and PDF saves, sent by the browser. */
export async function POST(req: NextRequest) {
  try {
    const b = await req.json() as { kind?: string; path?: string; label?: string };
    const path = typeof b.path === "string" && b.path.startsWith("/") ? b.path : null;
    if (path) {
      if (b.kind === "view") await logForCurrent("view", pageName(path), path);
      else if (b.kind === "pdf") await logForCurrent("download", `PDF: ${pageName(path)}`, path);
    }
  } catch { /* ignore */ }
  return new NextResponse(null, { status: 204 });
}
