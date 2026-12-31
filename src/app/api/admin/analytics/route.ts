import { NextRequest, NextResponse } from "next/server";
import { getDashboardAnalytics } from "@/server/db/analyticsRepo";
import { isAdminRequest } from "@/server/guard/adminAuth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  if (!isAdminRequest(req)) {
    return NextResponse.json({ error: "Admin authentication required" }, { status: 401 });
  }

  const analytics = await getDashboardAnalytics();
  return NextResponse.json(analytics);
}
