import { ApiError } from "@/lib/api";

export type Photo = { id: number; url: string };

export type QueueDonation = {
  id: number;
  category_name: string;
  description: string;
  status: string;
  status_label: string;
  donor_name: string;
  created_at: string;
  received_at: string | null;
  items_count: number;
};

export type QueuePage = {
  count: number;
  next: string | null;
  previous: string | null;
  results: QueueDonation[];
};

export type TriageItem = {
  id: number;
  category: number;
  category_name: string;
  description: string;
  condition_level: Level;
  condition_level_label: string;
  status: string;
  status_label: string;
  suggested_price: string;
  requires_data_wipe: boolean;
  data_wiped_at: string | null;
  data_wipe_notes: string;
  photos: Photo[];
};

export type TriageReport = {
  description: string;
  recycled_parts_notes: string;
  technician_name: string;
  created_at: string;
  completed_at: string | null;
};

export type TriageDonation = {
  id: number;
  category_name: string;
  description: string;
  reported_defect: string;
  declared_condition: string;
  status: string;
  status_label: string;
  donor_name: string;
  estimated_points: number;
  created_at: string;
  received_at: string | null;
  photos: Photo[];
  status_history: {
    id: number;
    status_label: string;
    changed_by_name: string | null;
    note: string;
    created_at: string;
  }[];
  technical_report: TriageReport | null;
  items: TriageItem[];
  credited_points?: number;
};

export type Category = { id: number; name: string; requires_data_wipe: boolean };

export type Level = "A" | "B" | "C" | "D";

export const LEVELS: { value: Level; label: string; destination: string }[] = [
  { value: "A", label: "A: funcionando, pouco uso", destination: "Em estoque" },
  { value: "B", label: "B: funcionando, com marcas de uso", destination: "Em estoque" },
  { value: "C", label: "C: defeito com reparo viável", destination: "Em reparo" },
  { value: "D", label: "D: irrecuperável", destination: "Reciclagem" },
];

export function destinationFor(level: Level) {
  return LEVELS.find((option) => option.value === level)?.destination ?? "";
}

const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export function formatMoney(value: string) {
  return money.format(Number(value));
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 403) return "Apenas técnicos podem fazer esta operação.";
    const body = error.body;
    if (body) {
      const messages = Object.values(body).flatMap((value) =>
        (Array.isArray(value) ? value : [value]).map(String),
      );
      if (messages.length) return messages.join(" ");
    }
  }
  return "Não foi possível concluir a operação. Tente novamente.";
}
