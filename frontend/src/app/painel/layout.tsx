import { PanelHeader } from "@/components/panel-header";

export default function PainelLayout({ children }: LayoutProps<"/painel">) {
  return (
    <>
      <PanelHeader />
      {children}
    </>
  );
}
