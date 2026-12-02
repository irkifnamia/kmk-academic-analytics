import { NextResponse, type NextRequest } from "next/server";
import { generateText, isStepCount } from "ai";
import { currentUser, currentSession } from "@/lib/session";
import { assistantTools, ASSISTANT_SYSTEM } from "@/lib/assistant";

export const maxDuration = 60;
const MODEL = process.env.AI_MODEL ?? "anthropic/claude-haiku-5.5";

type Msg = { role: "user" | "assistant"; content: string };

export async function POST(req: NextRequest) {
  const user = await currentUser();
  if (!user || (user.role !== "admin" && user.role !== "management"))
    return NextResponse.json({ error: "Pembantu AI hanya untuk Admin dan Pengurusan buat masa ini." }, { status: 403 });

  const body = (await req.json()) as { messages?: Msg[] };
  const messages = (body.messages ?? [])
    .filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
    .slice(-12)
    .map((m) => ({ role: m.role, content: m.content.slice(0, 2000) }));
  if (!messages.length || messages.at(-1)!.role !== "user") return NextResponse.json({ error: "Tiada soalan." }, { status: 400 });

  const session = (await currentSession()) ?? "";
  try {
    const result = await generateText({
      model: MODEL,
      system: ASSISTANT_SYSTEM(session),
      messages,
      tools: assistantTools(user, session),
      stopWhen: isStepCount(6),
    });
    const used = result.steps.flatMap((s) => s.toolCalls.map((c) => c.toolName));
    return NextResponse.json({ text: result.text, tools: [...new Set(used)] });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: `Pembantu AI gagal: ${(e as Error).message}` }, { status: 500 });
  }
}
