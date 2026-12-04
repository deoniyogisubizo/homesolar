import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/admin/auth";
import { can } from "@/lib/admin/permissions";
import { ADMIN_NAV, canSeeSide } from "@/lib/admin/nav";
import { AdminShell } from "@/components/admin/AdminShell";

export const instant = false;

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await getAdminSession();
  if (!session) redirect("/admin/login");
  if (session.forcePasswordChange) redirect("/admin/change-password");

  // The sidebar is split into two halves; a role only ever sees its own half
  // (the owner sees both), and each link is hidden without its permission.
  const nav = ADMIN_NAV.map((group) => ({
    ...group,
    items: group.items.filter(
      (item) => canSeeSide(session.role, group.side) && can(session.role, item.permission),
    ),
  })).filter((group) => group.items.length > 0);

  return (
    <AdminShell session={{ name: session.name, email: session.email, role: session.role }} nav={nav}>
      {children}
    </AdminShell>
  );
}
