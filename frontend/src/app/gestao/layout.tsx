import type { Metadata } from "next";
import { AdminShell } from "@/components/admin/admin-shell";

export const metadata: Metadata = { title: "Gestão" };

export default function GestaoLayout({ children }: LayoutProps<"/gestao">) {
  return <AdminShell>{children}</AdminShell>;
}
