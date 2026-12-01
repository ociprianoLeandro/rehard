import Image from "next/image";
import Link from "next/link";
import hero from "../../public/img/hero-gpu.jpg";
import bench from "../../public/img/lab-bench.jpg";
import { SiteHeader } from "@/components/site-header";
import { ButtonLink, Logo, PageTitle, StatusPill } from "@/components/ui";

const steps = [
  {
    title: "Cadastre o equipamento",
    description: "Escolha a categoria, descreva o equipamento e anexe fotos. Confira a estimativa de pontos e aceite o termo antes de confirmar.",
    status: "Cadastrada",
  },
  {
    title: "Entregue em João Pessoa",
    description: "Combine a entrega com a equipe. Leve o equipamento e informe o número da doação para registrar o recebimento.",
    status: "Recebida",
  },
  {
    title: "Acompanhe a avaliação",
    description: "A equipe avalia o equipamento e decide o que pode ser reaproveitado. A triagem determina os pontos finais.",
    status: "Em triagem",
  },
];

export default function Home() {
  return (
    <>
      <SiteHeader />
      <main className="flex-1">
        <section className="bg-ink text-bone">
          <div className="container-page grid items-center gap-8 py-10 sm:py-16 lg:grid-cols-[1fr_minmax(0,1.1fr)] lg:gap-12">
            <div className="min-w-0">
              <PageTitle
                dark
                size="xl"
                eyebrow="Doação e reaproveitamento em João Pessoa"
                title={<>Seu hardware<br className="hidden sm:block" /> ainda tem história.</>}
              />
              <p className="mt-6 max-w-lg text-lg leading-relaxed text-bone/85">
                Doe peças ou equipamentos ao reHard. A equipe do laboratório avalia o que pode ser reaproveitado, e você acompanha o status da doação pelo painel.
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <ButtonLink href="/painel/doacoes/nova/" size="lg">Quero doar <span aria-hidden="true">→</span></ButtonLink>
                <ButtonLink href="#como-funciona" variant="outline-dark" size="lg">Como funciona</ButtonLink>
              </div>
            </div>
            <div className="relative min-w-0 bg-lime [clip-path:polygon(7%_0,100%_0,100%_100%,7%_100%,0_50%)]">
              <Image
                src={hero}
                alt="Placa de vídeo e placa-mãe sobre uma bancada técnica"
                preload
                sizes="(min-width: 1280px) 600px, (min-width: 1024px) 50vw, 100vw"
                className="h-56 w-full object-cover [clip-path:polygon(calc(7%_+_2px)_0,100%_0,100%_100%,calc(7%_+_2px)_100%,2px_50%)] sm:h-[380px] lg:h-[470px]"
              />
            </div>
          </div>
        </section>

        <section id="como-funciona" className="container-page py-12 sm:py-20">
          <h2 className="display text-4xl sm:text-5xl">Do cadastro à triagem</h2>
          <span className="accent-bar" aria-hidden="true" />
          <ol className="mt-7 grid gap-3 sm:gap-4 lg:grid-cols-3">
            {steps.map((step) => (
              <li key={step.status} className="card-white p-5 sm:p-6">
                <StatusPill status={step.status} />
                <h3 className="display mt-4 text-3xl">{step.title}</h3>
                <p className="mt-3 leading-relaxed text-slate">{step.description}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="triagem" className="border-y border-line bg-paper-2">
          <div className="container-page grid items-center gap-7 py-12 sm:py-16 lg:grid-cols-2 lg:gap-12">
            <Image
              src={bench}
              alt="Equipamentos de teste em uma bancada de manutenção"
              sizes="(min-width: 1280px) 600px, (min-width: 1024px) 50vw, 100vw"
              className="h-56 w-full border border-line object-cover sm:h-80"
            />
            <div className="min-w-0">
              <h2 className="display text-4xl sm:text-5xl">O que acontece na bancada</h2>
              <span className="accent-bar" aria-hidden="true" />
              <p className="mt-5 max-w-lg text-lg leading-relaxed text-slate">
                Depois do recebimento, o laboratório avalia o estado dos equipamentos. Peças aproveitáveis podem ser recondicionadas. O material irrecuperável segue para reciclagem.
              </p>
              <Link href="/painel/doacoes/" className="link-underline mt-5 inline-block font-medium">Acompanhar minhas doações</Link>
            </div>
          </div>
        </section>
      </main>
      <footer className="bg-ink text-bone">
        <div className="container-page flex flex-wrap items-center justify-between gap-4 py-6">
          <Logo />
          <p className="font-mono text-xs text-mist">Doação de hardware em João Pessoa, PB</p>
        </div>
      </footer>
    </>
  );
}
