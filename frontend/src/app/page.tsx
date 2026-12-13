import Image from "next/image";
import Link from "next/link";
import cover from "../../public/art/circulation.webp";
import repair from "../../public/art/workbench.webp";
import { CatalogPreview } from "@/components/catalog/catalog-preview";
import { SiteFooter, SiteHeader } from "@/components/site-header";
import { ButtonLink } from "@/components/ui";

const journey = [
  {
    title: "Doe o que está parado",
    body: "Cadastre o equipamento, inclua fotos e combine a entrega em João Pessoa. O painel mostra o status de cada doação.",
  },
  {
    title: "Acompanhe a avaliação",
    body: "O laboratório testa os componentes e registra o laudo. Peças com reparo viável passam pela bancada antes de voltar ao uso.",
  },
  {
    title: "Prolongue a vida útil",
    body: "Itens recuperados podem chegar ao catálogo. O que não pode ser recuperado segue para a reciclagem com registro.",
  },
];

const grades = [
  ["A", "Funciona, com pouco uso", "Pode seguir para o catálogo após revisão."],
  ["B", "Funciona, com marcas de uso", "O laudo descreve os sinais de uso."],
  ["C", "Precisa de reparo", "Volta ao estoque se o reparo for concluído."],
  ["D", "Irrecuperável", "Segue para reciclagem registrada."],
];

export default function Home() {
  return (
    <>
      <SiteHeader />
      <main id="conteudo" tabIndex={-1} className="flex-1">
        <section className="focus-on-dark relative isolate overflow-hidden bg-ink text-bone lg:grid lg:min-h-[clamp(34rem,46vw,48rem)] lg:items-center">
          <div className="container-page relative z-10 pt-10 pb-5 sm:py-12 lg:py-18">
            <p className="mb-4 text-sm font-bold text-action sm:mb-6">Recuperação de hardware em João Pessoa</p>
            <h1 className="display max-w-[9ch] text-[clamp(3rem,11vw,5.25rem)] leading-[0.98] tracking-[-0.055em] lg:text-[clamp(4.25rem,7.4vw,7.25rem)]">
              Tecnologia em circulação<span className="text-action">.</span>
            </h1>
            <p className="mt-5 max-w-[38ch] text-base leading-relaxed text-bone sm:mt-7 sm:text-xl">
              Doe equipamentos parados, acompanhe a recuperação e encontre peças revisadas que podem voltar ao uso.
            </p>
            <div className="mt-6 flex flex-wrap gap-2.5 sm:mt-8">
              <ButtonLink href="/painel/doacoes/nova/" size="lg">Quero doar <span aria-hidden="true">→</span></ButtonLink>
              <ButtonLink href="/catalogo/" size="lg" variant="outline-dark">Ver catálogo</ButtonLink>
            </div>
          </div>
          <figure className="relative mx-auto aspect-[16/8] w-full max-w-[1730px] lg:absolute lg:inset-0 lg:aspect-auto">
            <Image
              src={cover}
              alt="Computador compacto, gabinete aberto e componentes em uma composição ilustrativa"
              preload
              fill
              sizes="(min-width: 1730px) 1730px, 100vw"
              className="object-cover object-right lg:object-[center_53%]"
            />
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-linear-to-b from-ink/65 via-transparent to-transparent lg:bg-linear-to-r lg:from-ink/90 lg:via-ink/20 lg:to-transparent" />
            <figcaption className="absolute right-4 bottom-3 rounded-control bg-ink/90 px-2 py-1 text-xs text-bone sm:right-6 sm:bottom-5">
              Imagem ilustrativa
            </figcaption>
          </figure>
        </section>

        <CatalogPreview />

        <section id="como-funciona" className="border-y border-line bg-paper-2">
          <div className="container-page py-10 sm:py-15 lg:py-18">
            <h2 className="display mb-7 max-w-[22ch] text-3xl sm:text-5xl">Da doação ao próximo uso</h2>
            <ol className="divide-y divide-line border-y border-line md:grid md:grid-cols-3 md:divide-x md:divide-y-0">
              {journey.map(({ title, body }, index) => (
                <li key={title} className="grid grid-cols-[3rem_minmax(0,1fr)] items-start gap-3 py-5 md:block md:px-5 md:py-6 lg:px-8">
                  <span aria-hidden="true" className="font-display text-3xl leading-none font-bold text-lime-dark">{index + 1}.</span>
                  <div className="md:mt-4">
                    <h3 className="text-lg font-bold sm:text-xl">{title}</h3>
                    <p className="mt-1.5 leading-relaxed text-slate">{body}</p>
                  </div>
                </li>
              ))}
            </ol>
            <Link href="/painel/doacoes/" className="link-underline mt-5 inline-flex min-h-11 items-center gap-2 font-bold">
              Acompanhar minhas doações <span aria-hidden="true">→</span>
            </Link>
          </div>
        </section>

        <section id="triagem" className="container-page grid items-start gap-6 py-10 sm:py-15 lg:grid-cols-[minmax(0,1.13fr)_minmax(0,0.87fr)] lg:gap-11 lg:py-18">
          <figure className="relative min-w-0">
            <Image
              src={repair}
              alt="Mãos encaixando um módulo de memória em um computador aberto"
              sizes="(min-width: 1280px) 640px, (min-width: 1024px) 52vw, 100vw"
              className="aspect-[16/10] w-full rounded-surface object-cover sm:aspect-video lg:aspect-[4/3]"
            />
            <figcaption className="mt-2 text-xs text-slate">Recuperação em bancada, imagem ilustrativa</figcaption>
          </figure>
          <div>
            <h2 className="display text-3xl sm:text-[2.75rem]">O que a triagem decide</h2>
            <p className="mt-3 max-w-lg leading-relaxed text-slate">A classificação de cada componente indica a condição e o próximo destino.</p>
            <dl className="mt-5 divide-y divide-line border-y border-line">
              {grades.map(([grade, condition, destination]) => (
                <div key={grade} className="grid grid-cols-[2rem_minmax(0,1fr)] items-start gap-x-3 py-2.5">
                  <dt className="contents">
                    <span className="row-span-2 grid size-8 place-items-center rounded-control bg-lime-soft font-mono text-sm font-bold text-lime-dark"><span className="sr-only">Nível </span>{grade}</span>
                    <span className="font-bold">{condition}</span>
                  </dt>
                  <dd className="text-sm leading-relaxed text-slate">{destination}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-4 text-sm leading-relaxed text-slate">Discos e SSDs exigem registro de apagamento seguro antes da publicação ou reciclagem.</p>
          </div>
        </section>

        <section className="border-t border-line bg-lime-soft">
          <div className="container-page flex flex-wrap items-center justify-between gap-5 py-8 sm:py-10">
            <div>
              <h2 className="display text-2xl sm:text-3xl">Sua doação pode virar pontos</h2>
              <p className="mt-2 max-w-[58ch] text-slate">
                A avaliação determina o crédito na carteira. Consulte o extrato e use os pontos disponíveis como desconto no checkout demonstrativo.
              </p>
            </div>
            <ButtonLink href="/painel/carteira/" variant="outline">Ver minha carteira</ButtonLink>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
