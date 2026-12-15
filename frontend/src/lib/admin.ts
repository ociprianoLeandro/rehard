"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ApiError, apiFetch } from "@/lib/api";

export type Person = { id: number; name: string; email: string };

export type Metric<T = number> = { value: T; previous: T; change: number | null };

export type ItemBrief = {
  id: number;
  name: string;
  condition_level: string;
  status: string;
  status_label: string;
  sale_price: string | null;
};

export type AdminOrder = {
  id: number;
  buyer: Person;
  item: ItemBrief;
  total: string;
  status: string;
  status_label: string;
  created_at: string;
  expires_at: string;
  paid_at: string | null;
  needs_check: boolean;
};

export type Overview = {
  period: { days: number; start: string; end: string };
  pending: { to_publish: number; awaiting_payment: number; to_check: number };
  metrics: {
    donations_received: Metric;
    items_sold: Metric;
    sales_total: Metric<string>;
    discount_total: Metric<string>;
    points_credited: Metric;
    points_used: Metric;
  };
  weekly: { week_start: string; donations_received: number; items_sold: number }[];
  pipeline: Record<
    "awaiting_delivery" | "in_triage" | "in_repair" | "in_stock" | "listed" | "reserved" | "sold" | "recycled",
    number
  >;
  latest_orders: AdminOrder[];
};

export type Page<T> = {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
};

export type AdminDonation = {
  id: number;
  donor: Person;
  category_name: string;
  description: string;
  status: string;
  status_label: string;
  created_at: string;
  received_at: string | null;
};

export type AdminDonationDetail = AdminDonation & {
  reported_defect: string;
  declared_condition: string;
  estimated_points: number;
  received_by: string | null;
  photos: { id: number; url: string }[];
  status_history: {
    id: number;
    status: string;
    status_label: string;
    changed_by: string | null;
    note: string;
    created_at: string;
  }[];
  technical_report: {
    technician: string;
    description: string;
    recycled_parts_notes: string;
    created_at: string;
    completed_at: string | null;
  } | null;
  items: ItemBrief[];
  credit: { points: number; created_at: string } | null;
  donor_summary: { donations: number; completed: number; balance: number };
};

export type AdminOrderDetail = AdminOrder & {
  item_price: string;
  points_used: number;
  discount_amount: string;
  pix_creation_started_at: string | null;
  payments: {
    id: number;
    provider: string;
    external_id: string;
    status: string;
    status_label: string;
    amount: string;
    created_at: string;
    expires_at: string | null;
    confirmed_at: string | null;
  }[];
  timeline: { at: string; label: string }[];
};

export type PointMovement = {
  id: number;
  created_at: string;
  user: Person;
  kind: "DONATION_CREDIT" | "PURCHASE_DEBIT";
  kind_label: string;
  points: number;
  balance_after: number;
  donation: number | null;
  order: number | null;
  description: string;
};

export type StatusCounts = Record<string, number>;

const TIME_ZONE = "America/Fortaleza";
const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const integer = new Intl.NumberFormat("pt-BR");
const shortDate = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: TIME_ZONE });
const dateTime = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: TIME_ZONE });
const dayMonth = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "UTC" });

export const formatMoney = (value: string | number) => money.format(Number(value));
export const formatNumber = (value: number) => integer.format(value);
export const formatDate = (value: string) => shortDate.format(new Date(value));
export const formatDateTime = (value: string) => dateTime.format(new Date(value));
/** Data ISO sem horário (AAAA-MM-DD), mostrada como dd/mm. */
export const formatDay = (value: string) => dayMonth.format(new Date(`${value}T00:00:00Z`));

type Load<T> = { data: T | null; error: string; reload: () => void };

/** Busca uma rota da área do administrador e trata sessão expirada e falhas. */
export function useAdminData<T>(url: string | null): Load<T> {
  const router = useRouter();
  const [state, setState] = useState<{ url: string | null; data: T | null; error: string }>({
    url: null, data: null, error: "",
  });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!url) return;
    let active = true;
    apiFetch<T>(url)
      .then((data) => active && setState({ url, data, error: "" }))
      .catch((reason) => {
        if (!active) return;
        if (reason instanceof ApiError && reason.status === 401) {
          router.replace("/login/");
        } else if (reason instanceof ApiError && reason.status === 404) {
          setState({ url, data: null, error: "Registro não encontrado." });
        } else {
          setState({ url, data: null, error: "Não foi possível carregar os dados. Tente novamente." });
        }
      });
    return () => { active = false; };
  }, [url, attempt, router]);

  const current = state.url === url;
  return {
    data: current ? state.data : null,
    error: current ? state.error : "",
    reload: () => { setState({ url: null, data: null, error: "" }); setAttempt((value) => value + 1); },
  };
}

export type AdminItem = {
  id: number;
  name: string;
  category_name: string;
  condition_level: string;
  status: string;
  status_label: string;
  suggested_price: string;
  sale_price: string | null;
  donation: number;
  created_at: string;
  updated_at: string;
};

export type AdminItemDetail = AdminItem & {
  description: string;
  public_description: string;
  public_report: string;
  registered_by: string;
  requires_data_wipe: boolean;
  data_wiped_at: string | null;
  data_wipe_notes: string;
  photos: { id: number; url: string }[];
  technical_report: { technician: string; description: string; completed_at: string | null } | null;
  status_history: {
    id: number;
    status: string;
    status_label: string;
    changed_by: string | null;
    note: string;
    created_at: string;
  }[];
  repair_updates: { id: number; technician: string; note: string; created_at: string }[];
};

export type AdminProfile = {
  name: string;
  email: string;
  role: string;
  role_label: string;
  date_joined: string;
  last_login: string | null;
  published_items: number;
  last_published_at: string | null;
};

/** Primeira mensagem de erro de uma resposta 400 do DRF. */
export function firstError(body: Record<string, string[] | string> | null, field?: string): string {
  if (!body) return "";
  const value = field ? body[field] : body.detail ?? body.non_field_errors ?? Object.values(body)[0];
  if (!value) return "";
  return Array.isArray(value) ? value.join(" ") : value;
}
