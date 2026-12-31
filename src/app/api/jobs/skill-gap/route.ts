import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { matchSkillsToProgrammes } from "@/server/kb/skillToProgramme";

export const dynamic = "force-dynamic";

const reqSchema = z.object({
  skills: z.array(z.string().trim().min(1).max(60)).max(25),
});

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = reqSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid skills list" }, { status: 400 });
  }

  const matches = matchSkillsToProgrammes(parsed.data.skills);
  return NextResponse.json({ matches });
}
