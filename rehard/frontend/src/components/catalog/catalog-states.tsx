import { Button, ButtonLink } from "@/components/ui";
import type { CatalogFilters, FilterChip } from "@/lib/catalog";

/** Mesma grade para os cards, o esqueleto e a lista final: nada pula de lugar ao carregar. */
export const PRODUCT_GRID = "grid gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3 xl:grid-cols-4";

const bar = "block bg-paper-2 motion-safe:animate-pulse";

function ProductCardSkeleton() {
  return (
    <div className="card-white flex h-full min-w-0 flex-col">
      <div className={`${bar} aspect-[4/3] w-full border-b border-line`} />
      <div className="flex flex-1 flex-col gap-3 p-4">
        <span className={`${bar} h-3 w-1/3`} />
        <span className={`${bar} h-5 w-5/6`} />
        <span className={`${bar} h-5 w-2/3`} />
        <span className={`${bar} h-6 w-1/2`} />
        <div className="mt-auto flex items-end justify-between gap-3 pt-2">
          <span className={`${bar} h-8 w-24`} />
          <span className={`${bar} h-11 w-28`} />
        </div>
      </div>
    </div>
  );
}

/** Carregamento da listagem: avisa leitores de tela e reserva o espaço dos cards. */
export function CatalogSkeleton({ count = 8 }: { count?: number }) {
  return (
    <div>
      <p role="status" className="mb-4 font-mono text-xs text-slate">Carregando catálogo…</p>
      <ul aria-hidden="true" className={PRODUCT_GRID}>
        {Array.from({ length: count }, (_, index) => (
          <li key={index} className="min-w-0">
            <ProductCardSkeleton />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Carregamento da página de um produto. */
export function ProductDetailSkeleton() {
  return (
    <div className="container-page grid gap-6 py-8 sm:py-10 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:gap-10" aria-busy="true">
      <p role="status" className="font-mono text-xs text-slate lg:col-span-2">Carregando produto…</p>
      <div aria-hidden="true" className={`${bar} aspect-[4/3] w-full`} />
      <div aria-hidden="true" className="space-y-4">
        <span className={`${bar} h-12 w-1/2`} />
        <span className={`${bar} h-6 w-2/3`} />
        <span className={`${bar} h-14 w-full`} />
        <span className={`${bar} h-40 w-full`} />
      </div>
    </div>
  );
}

/** Catálogo sem nenhum item à venda, sem busca nem filtros ativos. */
export function EmptyCatalog() {
  return (
    <section role="status" className="card-white p-5 sm:p-8">
      <p className="eyebrow">Catálogo vazio</p>
      <h2 className="display mt-2 text-3xl">Nenhum produto disponível agora</h2>
      <p className="mt-3 max-w-xl text-slate">
        Os itens chegam ao catálogo depois que o laboratório faz a triagem e a equipe define o preço. Volte em breve
        ou doe um equipamento para abastecer o catálogo.
      </p>
      <ButtonLink href="/painel/doacoes/nova/" variant="outline" className="mt-5">Quero doar</ButtonLink>
    </section>
  );
}

/** Chips dos filtros ativos; cada um remove só aquele filtro. */
export function ActiveFilters({ chips, onChange }: { chips: FilterChip[]; onChange: (filters: CatalogFilters) => void }) {
  if (chips.length === 0) return null;
  return (
    <ul aria-label="Busca e filtros ativos" className="flex flex-wrap gap-2">
      {chips.map((chip) => (
        <li key={chip.id}>
          <button
            type="button"
            aria-label={`Remover ${chip.label}`}
            onClick={() => onChange(chip.without)}
            className="inline-flex min-h-9 items-center gap-2 border border-line bg-white px-3 text-sm hover:bg-paper-2 focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            {chip.label}
            <span aria-hidden="true">×</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Busca ou filtros sem resultado: mostra o que foi aplicado e como afrouxar. */
export function NoResults({
  chips,
  onChange,
  onClear,
}: {
  chips: FilterChip[];
  onChange: (filters: CatalogFilters) => void;
  onClear: () => void;
}) {
  return (
    <section role="status" className="card-white p-5 sm:p-8">
      <p className="eyebrow">Nenhum resultado</p>
      <h2 className="display mt-2 text-3xl">Nenhum produto encontrado</h2>
      <p className="mt-3 max-w-xl text-slate">
        Nada no catálogo atende a tudo isso ao mesmo tempo. Remova um filtro, tente outras palavras ou amplie a faixa
        de preço.
      </p>
      <div className="mt-4">
        <ActiveFilters chips={chips} onChange={onChange} />
      </div>
      <Button className="mt-5" onClick={onClear}>Limpar busca e filtros</Button>
    </section>
  );
}
