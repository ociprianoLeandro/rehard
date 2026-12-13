import Link from "next/link";
import { StatusPill } from "@/components/ui";
import { formatDonationDate, type DonationSummary } from "@/lib/donations";

export function DonationListRow({ donation }: { donation: DonationSummary }) {
  return (
    <li className="min-w-0">
      <Link
        href={`/painel/doacoes/${donation.id}/`}
        className="group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-4 py-4 transition-colors hover:bg-paper focus-visible:-outline-offset-2 sm:px-5"
      >
        <div className="col-span-2 min-w-0 sm:col-span-1">
          <p className="line-clamp-2 wrap-anywhere text-sm font-semibold group-hover:underline group-hover:underline-offset-4 sm:text-base">
            {donation.description}
          </p>
          <p className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5 wrap-anywhere text-xs text-slate">
            <span className="font-mono">#{donation.id}</span>
            <span>{donation.category_name}</span>
            <span aria-hidden="true">·</span>
            <time dateTime={donation.created_at}>{formatDonationDate(donation.created_at)}</time>
          </p>
        </div>
        <div className="col-span-2 flex items-center justify-between gap-3 sm:col-span-1 sm:justify-end">
          <StatusPill status={donation.status_label} />
          <span aria-hidden="true" className="text-slate transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none">→</span>
        </div>
      </Link>
    </li>
  );
}
