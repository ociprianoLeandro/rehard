export type DonationSummary = {
  id: number;
  category: number;
  category_name: string;
  description: string;
  status: string;
  status_label: string;
  estimated_points: number;
  created_at: string;
  received_at: string | null;
};

export type DonationList = {
  count: number;
  next: string | null;
  previous: string | null;
  results: DonationSummary[];
};

export type DonationDetail = DonationSummary & {
  reported_defect: string;
  declared_condition: string;
  terms_version: string;
  terms_accepted_at: string;
  photos: { id: number; url: string }[];
  delivery_instructions: string | null;
  status_history: { id: number; status: string; status_label: string; created_at: string }[];
};

const date = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeZone: "America/Fortaleza",
});

const dateAndTime = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Fortaleza",
});

export function formatDonationDate(value: string, withTime = false) {
  return (withTime ? dateAndTime : date).format(new Date(value));
}
