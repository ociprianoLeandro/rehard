import { PanelAccountProvider, PanelGate } from "@/components/panel-account";
import { PanelHeader } from "@/components/panel-header";

export default function PainelLayout({ children }: LayoutProps<"/painel">) {
  return (
    <PanelAccountProvider>
      <PanelHeader />
      <PanelGate>{children}</PanelGate>
    </PanelAccountProvider>
  );
}
