import type { Metadata, Viewport } from "next";
import "@fontsource-variable/plus-jakarta-sans";
import "./globals.css";
import { currentUser, ROLE_LABEL, modesFor, canCommittee } from "@/lib/session";
import Shell from "./Shell";

export const metadata: Metadata = {
  title: { default: "KMK Academic Analytics", template: "%s · KMK Academic Analytics" },
  description: "Analisis akademik Kolej Matrikulasi Kedah",
};
export const viewport: Viewport = { themeColor: "#1b2266", width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  let user = null;
  try { user = await currentUser(); } catch { /* login page before DB config */ }
  return (
    <html lang="ms">
      <body className="min-h-screen">
        <Shell user={user && { code: user.code, name: user.name, role: user.role, roleLabel: ROLE_LABEL[user.role], initialPw: user.password_is_initial, viewedBy: user.viewedBy?.code, xpro: canCommittee(user, "xpro"), jkOnly: user.role === "lecturer" && !user.unit && user.committees.length > 0, kecemerlangan: canCommittee(user, "kecemerlangan"),
          modes: modesFor(user.homeRole ?? user.role).filter((r) => r !== "ketua_unit" || user.unit).map((r) => ({ role: r, label: ROLE_LABEL[r] })) }}>
          {children}
        </Shell>
      </body>
    </html>
  );
}
