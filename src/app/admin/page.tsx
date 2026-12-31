import { cookies } from "next/headers";
import { AdminDashboard } from "@/components/dashboard/AdminDashboard";
import { ADMIN_COOKIE_NAME, verifyAdminToken } from "@/server/guard/adminAuth";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
  const initialAuthenticated = verifyAdminToken(token);

  return <AdminDashboard initialAuthenticated={initialAuthenticated} />;
}
