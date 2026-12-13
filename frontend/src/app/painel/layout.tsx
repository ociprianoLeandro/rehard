import { PanelShell } from "@/components/panel-header";

export default function PainelLayout({ children }: LayoutProps<"/painel">) {
  return <PanelShell>{children}</PanelShell>;
}
