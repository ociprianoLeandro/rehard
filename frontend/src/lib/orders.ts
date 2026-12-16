import { ApiError } from "@/lib/api";

export type CheckoutItem = {
  id: number;
  category_name: string;
  description: string;
  condition_level: string;
  condition_level_label: string;
  sale_price: string;
  available: boolean;
};

export type Order = {
  id: number;
  item: CheckoutItem;
  payment: {
    status: string;
    pix_copy_paste: string;
    pix_qr_code: string;
    expires_at: string | null;
  } | null;
  status: "AWAITING_PAYMENT" | "PAID" | "EXPIRED" | "CANCELLED";
  status_label: string;
  item_price: string;
  points_used: number;
  discount_amount: string;
  total: string;
  expires_at: string;
  paid_at: string | null;
  created_at: string;
};

export type OrderList = {
  count: number;
  next: string | null;
  previous: string | null;
  results: Order[];
};

export type Checkout = {
  item: CheckoutItem;
  points: {
    balance: number;
    committed: number;
    available: number;
    max_points: number;
    point_value: string;
    max_discount_rate: string;
  };
  reservation_minutes: number;
  pending_order: Order | null;
};

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401 || error.status === 403) return "Sua sessão expirou. Entre novamente para continuar.";
    if (error.status === 404) return "Pedido ou item não encontrado.";
    if (error.body) {
      const messages = Object.values(error.body).flatMap((value) => (Array.isArray(value) ? value : [value]).map(String));
      if (messages.length) return messages.join(" ");
    }
  }
  return "Não foi possível concluir a operação. Tente novamente.";
}

const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export function formatMoney(value: string | number) {
  return money.format(Number(value));
}

/** Desconto em reais para uma quantidade de pontos, em centavos inteiros para evitar erro de ponto flutuante. */
export function discountCents(points: number, pointValue: string) {
  return points * Math.round(Number(pointValue) * 100);
}

export function remainingLabel(expiresAt: string, now: number) {
  const seconds = Math.max(0, Math.floor((new Date(expiresAt).getTime() - now) / 1000));
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, "0")}`;
}
