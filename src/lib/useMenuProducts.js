import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "./api.js";

// Troca o preço dos tamanhos que estão em promoção agora (só se for menor)
// e guarda o preço normal em originalPrice para mostrar riscado.
export function applyPromotions(products, promotions) {
  if (!promotions?.length) return products;
  return products.map((product) => {
    const promos = promotions.filter((promo) => promo.productId === product.id);
    if (!promos.length || !product.sizes?.length) return product;
    return {
      ...product,
      sizes: product.sizes.map((size) => {
        const best = promos
          .filter((promo) => !promo.size || promo.size === size.size)
          .reduce(
            (min, promo) => (!min || Number(promo.price) < Number(min.price) ? promo : min),
            null,
          );
        if (!best || Number(best.price) >= Number(size.price)) return size;
        return {
          ...size,
          price: Number(best.price),
          originalPrice: Number(size.price),
          promoEndsAt: best.endsAt,
        };
      }),
    };
  });
}

// Totem: guarda a última lista que veio do servidor para abrir o cardápio
// mesmo sem internet (o totem reinicia e a rede pode estar fora).
const isTotem = () => localStorage.getItem("pc_totem_mode") === "true";

function savedMenu(key) {
  if (!isTotem()) return undefined;
  try {
    const value = JSON.parse(localStorage.getItem(`dubob_totem_menu_${key}`) ?? "null");
    return Array.isArray(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

export function saveMenu(key, list) {
  if (!isTotem()) return list;
  try {
    localStorage.setItem(`dubob_totem_menu_${key}`, JSON.stringify(list));
  } catch {
    // sem espaço: segue só com a cópia do service worker
  }
  return list;
}

// Produtos do cardápio já com o preço das promoções que estão valendo.
// O pedido é cobrado pela API com o mesmo preço promocional.
export function useMenuProducts() {
  const productsQuery = useQuery({
    queryKey: ["products"],
    queryFn: async () => saveMenu("products", (await api.get("/products")).data?.data ?? []),
    staleTime: 5 * 60 * 1000,
    initialData: () => savedMenu("products"),
    initialDataUpdatedAt: 0,
  });
  const promotionsQuery = useQuery({
    queryKey: ["active-promotions"],
    queryFn: async () =>
      saveMenu("promotions", (await api.get("/promotions/active")).data?.data ?? []),
    staleTime: 60 * 1000,
    refetchInterval: 60 * 1000,
    initialData: () => savedMenu("promotions"),
    initialDataUpdatedAt: 0,
  });
  const data = useMemo(
    () => applyPromotions(productsQuery.data ?? [], promotionsQuery.data ?? []),
    [productsQuery.data, promotionsQuery.data],
  );
  return {
    data,
    isLoading: productsQuery.isLoading,
    isError: productsQuery.isError,
  };
}
