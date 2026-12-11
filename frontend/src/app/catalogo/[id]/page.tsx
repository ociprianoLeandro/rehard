import type { Metadata } from "next";
import { ProductDetail } from "@/components/catalog/product-detail";
import { SiteFooter, SiteHeader } from "@/components/site-header";

export const metadata: Metadata = {
  title: "Produto",
  description: "Detalhes, laudo técnico e nível de conservação de um item do catálogo reHard.",
};

export default function ProductPage() {
  return (
    <>
      <SiteHeader />
      <ProductDetail />
      <SiteFooter />
    </>
  );
}
