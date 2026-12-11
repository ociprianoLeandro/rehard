import Image from "next/image";
import Link from "next/link";
import hero from "../../public/img/hero-gpu.jpg";
import bench from "../../public/img/lab-bench.jpg";
import { SiteFooter, SiteHeader } from "@/components/site-header";
import { ButtonLink, PageTitle, StatusPill } from "@/components/ui";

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

const levels = [
  { level: "A", title: "Funcionando, pouco uso", text: "Vai para o catálogo após a revisão.", tone: "border-lime bg-lime-soft text-lime-dark" },
  { level: "B", title: "Funcionando, com marcas", text: "Marcas de uso descritas no laudo.", tone: "border-sky-300 bg-sky-50 text-sky-900" },
  { level: "C", title: "Defeito com reparo viável", text: "Passa pela bancada de reparo antes do estoque.", tone: "border-amber-300 bg-amber-50 text-amber-900" },
  { level: "D", title: "Irrecuperável", text: "Nunca é vendido. Segue para reciclagem registrada.", tone: "border-slate/45 bg-paper-2 text-slate" },
];

const commitments = [
  { label: "Dados", text: "Discos e SSDs só saem do laboratório depois do apagamento seguro registrado." },
  { label: "Pontos", text: "Cada doação concluída vira pontos na carteira, que podem virar desconto no catálogo." },
  { label: "Descarte", text: "O que não tem conserto é enviado à reciclagem com registro de data e responsável." },
];

export default function Home() {
  return (
    <>
      <SiteHeader />
      <main className="flex-1">
        <section className="tech-grid relative overflow-hidden bg-ink text-bone">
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
              <ul className="mt-9 grid max-w-lg grid-cols-3 border-t border-ink-line pt-5 font-mono text-xs text-mist">
                <li><span className="display block text-3xl text-lime">A–D</span>níveis de triagem</li>
                <li><span className="display block text-3xl text-lime">30 min</span>de reserva no Pix</li>
                <li><span className="display block text-3xl text-lime">Pontos</span>viram desconto</li>
              </ul>
            </div>
            <div className="relative min-w-0 bg-lime [clip-path:polygon(7%_0,100%_0,100%_100%,7%_100%,0_50%)]">
              <Image
                src={hero}
                alt="Placa de vídeo e placa-mãe sobre uma bancada técnica"
                preload
                sizes="(min-width: 1280px) 600px, (min-width: 1024px) 50vw, 100vw"
                className="h-56 w-full object-cover [clip-path:polygon(calc(7%_+_2px)_0,100%_0,100%_100%,calc(7%_+_2px)_100%,2px_50%)] sm:h-[380px] lg:h-[470px]"
              />
              <p className="absolute bottom-3 right-3 bg-ink/85 px-2 py-1 font-mono text-[11px] text-lime" aria-hidden="true">
                LAB · JPA
              </p>
            </div>
          </div>
        </section>

        <section id="como-funciona" className="container-page py-12 sm:py-20">
          <p className="eyebrow">Passo a passo</p>
          <h2 className="display mt-3 text-4xl sm:text-5xl">Do cadastro à triagem</h2>
          <span className="accent-bar" aria-hidden="true" />
          <ol className="mt-8 grid gap-3 sm:gap-4 lg:grid-cols-3">
            {steps.map((step, index) => (
              <li key={step.status} className="card-white relative overflow-hidden p-5 sm:p-6">
                <span className="display pointer-events-none absolute -right-1 -top-3 text-8xl text-line" aria-hidden="true">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <div className="relative">
                  <StatusPill status={step.status} />
                  <h3 className="display mt-4 text-3xl">{step.title}</h3>
                  <p className="mt-3 leading-relaxed text-slate">{step.description}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section id="triagem" className="border-y border-line bg-paper-2">
          <div className="container-page grid items-center gap-7 py-12 sm:py-16 lg:grid-cols-2 lg:gap-12">
            <div className="relative">
              <Image
                src={bench}
                alt="Equipamentos de teste em uma bancada de manutenção"
                sizes="(min-width: 1280px) 600px, (min-width: 1024px) 50vw, 100vw"
                className="h-56 w-full border border-line object-cover sm:h-80"
              />
              <span className="absolute -bottom-2 -left-2 h-2 w-24 bg-lime" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="eyebrow">Laboratório</p>
              <h2 className="display mt-3 text-4xl sm:text-5xl">O que acontece na bancada</h2>
              <span className="accent-bar" aria-hidden="true" />
              <p className="mt-5 max-w-lg text-lg leading-relaxed text-slate">
                Depois do recebimento, o laboratório avalia o estado dos equipamentos. Peças aproveitáveis podem ser recondicionadas. O material irrecuperável segue para reciclagem.
              </p>
              <Link href="/painel/doacoes/" className="link-underline mt-5 inline-block font-medium">Acompanhar minhas doações</Link>
            </div>
          </div>
          <div className="container-page pb-12 sm:pb-16">
            <h3 className="data-label">Níveis de conservação atribuídos no laudo</h3>
            <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {levels.map(({ level, title, text, tone }) => (
                <li key={level} className="card-white flex gap-4 p-4">
                  <span className={`display grid size-12 shrink-0 place-items-center border text-3xl ${tone}`} aria-hidden="true">{level}</span>
                  <div className="min-w-0">
                    <p className="font-medium"><span className="sr-only">Nível {level}: </span>{title}</p>
                    <p className="mt-1 text-sm text-slate">{text}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="container-page py-12 sm:py-20">
          <div className="grid gap-8 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-12">
            <div>
              <p className="eyebrow">Compromissos</p>
              <h2 className="display mt-3 text-4xl sm:text-5xl">Reaproveitar com responsabilidade</h2>
              <span className="accent-bar" aria-hidden="true" />
            </div>
            <ul className="grid gap-3 sm:grid-cols-3">
              {commitments.map(({ label, text }) => (
                <li key={label} className="border-t-4 border-lime bg-white p-5">
                  <p className="font-mono text-xs uppercase tracking-wider text-lime-dark">{label}</p>
                  <p className="mt-3 leading-relaxed">{text}</p>
                </li>
              ))}
            </ul>
          </div>
          <div className="tech-grid mt-12 flex flex-wrap items-center justify-between gap-5 bg-ink p-6 text-bone sm:p-10">
            <div className="min-w-0">
              <h2 className="display text-4xl sm:text-5xl">Tem um equipamento parado?</h2>
              <p className="mt-3 max-w-xl text-bone/85">Cadastre em poucos minutos e acompanhe a triagem pelo painel.</p>
            </div>
            <div className="flex flex-wrap gap-3">
              <ButtonLink href="/painel/doacoes/nova/" size="lg">Começar doação <span aria-hidden="true">→</span></ButtonLink>
              <ButtonLink href="/catalogo/" variant="outline-dark" size="lg">Explorar catálogo</ButtonLink>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
