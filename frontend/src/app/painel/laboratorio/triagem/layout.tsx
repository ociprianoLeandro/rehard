import { QueuePreferencesProvider } from "@/components/laboratory/queue-preferences";
import { TechnicianOnly } from "@/components/technician-only";

export default function TriageLayout({ children }: LayoutProps<"/painel/laboratorio/triagem">) {
  return (
    <TechnicianOnly>
      <QueuePreferencesProvider>{children}</QueuePreferencesProvider>
    </TechnicianOnly>
  );
}
