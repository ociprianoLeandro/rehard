"use client";

import Link from "next/link";
import { Suspense } from "react";
import { AdminTitle, FilterTabs, Pager } from "@/components/admin/admin-shell";
import { SearchBox, apiUrl, useListQuery } from "@/components/admin/list-controls";
import { Button, EmptyState, Loading, Notice, StatusPill } from "@/components/ui";
import { formatDate, useAdminData, type AdminDonation, type Page, type StatusCounts } from "@/lib/admin";

const statuses = [
  { value: "", label: "Todas", key: "ALL" },
  { value: "REGISTERED", label: "Cadastradas", key: "REGISTERED" },
  { value: "RECEIVED", label: "Recebidas", key: "RECEIVED" },
  { value: "IN_TRIAGE", label: "Em triagem", key: "IN_TRIAGE" },
  { value: "COMPLETED", label: "Concluídas", key: "COMPLETED" },
  { value: "RECYCLED", label: "Recicladas", key: "RECYCLED" },
  { value: "CANCELLED", label: "Canceladas", key: "CANCELLED" },
];

function DonationList() {
  const { values, update, goTo, page } = useListQuery(["status", "search"]);
  const { data, error, reload } = useAdminData<Page<AdminDonation> & { status_counts: StatusCounts }>(
    apiUrl("/api/admin/donations/", { ...values, page }),
  );

  return (
    <main className="px-4 py-8 sm:px-8 lg:py-10">
      <AdminTitle eyebrow="Todos os doadores" title="Doações" />
      <div className="mt-6 flex flex-col gap-4">
        <FilterTabs
          label="Filtrar por status"
          value={values.status}
          onChange={(status) => update({ status })}
          options={statuses.map((option) => ({ ...option, count: data?.status_counts[option.key] }))}
        />
        <SearchBox key={values.search} initial={values.search} placeholder="Doador, e-mail, nº ou categoria" onSearch={(search) => update({ search })} />
      </div>

      {error && <Notice tone="error" role="alert" className="mt-6">{error} <Button variant="ghost" size="sm" onClick={reload}>Tentar de novo</Button></Notice>}
      {!data && !error && <Loading className="mt-6">Carregando doações…</Loading>}

      {data && (data.results.length ? (
        <>
          <div className="mt-6 overflow-x-auto border border-line bg-white">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="font-mono text-xs uppercase tracking-wider text-slate">
                <tr className="border-b border-line">
                  <th className="p-3">Nº</th><th className="p-3">Doador</th><th className="p-3">Equipamento</th>
                  <th className="p-3">Cadastro</th><th className="p-3">Status</th>
                </tr>
              </thead>
              <tbody>
                {data.results.map((donation) => (
                  <tr key={donation.id} className="border-t border-line hover:bg-lime-soft/50">
                    <td className="p-3 font-mono">
                      <Link href={`/gestao/doacoes/${donation.id}/`} className="underline decoration-lime underline-offset-4">#{donation.id}</Link>
                    </td>
                    <td className="p-3">
                      <span className="block font-medium">{donation.donor.name}</span>
                      <span className="block font-mono text-xs text-slate">{donation.donor.email}</span>
                    </td>
                    <td className="max-w-xs p-3">
                      <span className="block text-xs text-slate">{donation.category_name}</span>
                      <span className="line-clamp-1">{donation.description}</span>
                    </td>
                    <td className="p-3 font-mono text-xs">{formatDate(donation.created_at)}</td>
                    <td className="p-3"><StatusPill status={donation.status_label} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 font-mono text-xs text-slate">{data.count} doações encontradas</p>
          <Pager previous={data.previous} next={data.next} onGo={goTo} />
        </>
      ) : (
        <EmptyState className="mt-6" title="Nenhuma doação encontrada.">Mude o filtro ou a busca.</EmptyState>
      ))}
    </main>
  );
}

export default function GestaoDoacoesPage() {
  return <Suspense fallback={<Loading className="m-8">Carregando…</Loading>}><DonationList /></Suspense>;
}
