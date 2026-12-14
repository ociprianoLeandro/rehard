import type { Metadata } from "next";
import "@fontsource/barlow-condensed/latin-600.css";
import "@fontsource/barlow-condensed/latin-700.css";
import "@fontsource/dm-sans/latin-400.css";
import "@fontsource/dm-sans/latin-500.css";
import "@fontsource/dm-sans/latin-700.css";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "@fontsource/ibm-plex-mono/latin-500.css";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "reHard · Doação de hardware", template: "%s · reHard" },
  description: "Doação, triagem e reaproveitamento de equipamentos em João Pessoa.",
  applicationName: "reHard",
  openGraph: {
    title: "reHard · Hardware com segunda vida",
    description: "Plataforma acadêmica de economia circular e reaproveitamento de equipamentos eletrônicos.",
    locale: "pt_BR",
    type: "website",
    siteName: "reHard",
  },
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" className="h-full">
      <body className="flex min-h-full flex-col">
        <aside aria-label="Aviso de demonstração" className="border-b border-lime-dark bg-lime-soft px-4 py-2 text-center text-xs leading-relaxed text-ink sm:text-sm">
          <strong>Ambiente acadêmico de demonstração.</strong> Utilize dados fictícios; não faça doações ou pagamentos reais.
        </aside>
        {children}
      </body>
    </html>
  );
}
