import { useCallback, useEffect, useRef, useState } from "react";
import { cloudinaryImage } from "../lib/cloudinaryImage.js";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import CartDrawer from "../components/CartDrawer.jsx";
import ChamarGarcomButton from "../components/ChamarGarcomButton.jsx";
import Navbar from "../components/Navbar.jsx";
import { useCart } from "../context/CartContext.jsx";
import { useAuth } from "../hooks/useAuth.js";
import { api } from "../lib/api.js";
import { getCheckoutPath } from "../lib/roleHome.js";
import { useTranslation } from "../context/I18nContext.jsx";
import MilkShake1 from "/milkshake1.webp";
import acai1 from "/acai1.webp";

import PageHeader from "../components/PageHeader.jsx";
import TotemSideMenu from "../components/TotemSideMenu.jsx";
import { useMenuProducts } from "../lib/useMenuProducts.js";
import {
  ACAI_PREMIUM_CATEGORY,
  ACAI_SUGGESTION_CATEGORY,
  paidComplementOptions,
} from "../lib/paidComplements.js";
import {
  spokenList,
  spokenPrice,
  spokenSize,
  useTotemVoice,
} from "../lib/totemVoice.js";
const fmt = (value) =>
  Number(value).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });


const MILKSHAKE_LINES = [
  {
    id: "tradicional",
    title: "Tradicional",
    productId: "db_milkshake_tradicional",
    sizes: [
      { id: "PEQUENA", label: "P", ml: "300 ml", price: 11 },
      { id: "MEDIA", label: "M", ml: "400 ml", price: 15 },
      { id: "GRANDE", label: "G", ml: "500 ml", price: 18 },
      { id: "FAMILIA", label: "MEGA", ml: "700 ml", price: 25 },
    ],
    flavors: [
      "Abacaxi",
      "Abacaxi com Menta",
      "Acai",
      "Acai com Guarana",
      "Amora",
      "Banana",
      "Banana Caramelizada",
      "Banana com Canela",
      "Baunilha",
      "Beijinho",
      "Bombom",
      "Blue Ice",
      "Brigadeiro",
      "Chocolate",
      "Chocolate Branco",
      "Creme",
      "Creme de Papaya",
      "Cereja",
      "Caramelo",
      "Coco",
      "Coco Queimado",
      "Casadinho",
      "Chocomenta",
      "Chicletes",
      "Doce de Leite",
      "Danoninho",
      "Frutas Vermelhas",
      "Floresta Negra",
      "Goiaba",
      "Iogurte",
      "Kiwi",
      "Laka",
      "Limao Galego",
      "Maca Verde",
      "Mamao Papaya",
      "Menta",
      "Milho Verde",
      "Morango",
      "Mousse de Maracuja",
      "Mousse de Abacaxi",
      "Mousse de Morango",
      "Mousse de Limao",
      "Mousse de Uva",
      "Melao",
      "Napolitano",
      "Passas ao Rum",
      "Pessego",
      "Prestigio",
      "Pinta Lingua Azul",
      "Pinta Lingua Verde",
      "Rum",
      "Refrescante",
      "Sensacao",
      "Sonho de Valsa",
      "Tutti-frutti",
      "Uva",
    ],
  },
  {
    id: "especial",
    title: "Especial",
    productId: "db_milkshake_especial",
    sizes: [
      { id: "PEQUENA", label: "P", ml: "300 ml", price: 15 },
      { id: "MEDIA", label: "M", ml: "400 ml", price: 20 },
      { id: "GRANDE", label: "G", ml: "500 ml", price: 25 },
      { id: "FAMILIA", label: "MEGA", ml: "700 ml", price: 32 },
    ],
    flavors: [
      "Bis Branco",
      "Bis Preto",
      "Bis Limao",
      "Bis Yogo Frutas Vermelhas",
      "Cafe",
      "Cappucino",
      "Chocolate Meio Amargo",
      "Charger",
      "Choquito Branco",
      "Farinha Lactea",
      "Flocos",
      "Morango com Ovomaltine",
      "Laka Maltine",
      "Leite Ninho",
      "Leite Ninho Trufado",
      "Nescau",
      "Ovomaltine",
      "Pacoquinha",
      "Trufa Branca",
      "Trufa Chocolate",
      "Trufa de Nozes",
      "Trufa de Prestigio",
    ],
  },
  {
    id: "alcoolica",
    title: "Alcoolica",
    productId: "db_milkshake_alcoolico",
    sizes: [
      { id: "PEQUENA", label: "P", ml: "300 ml", price: 13 },
      { id: "MEDIA", label: "M", ml: "400 ml", price: 17 },
      { id: "GRANDE", label: "G", ml: "500 ml", price: 21 },
      { id: "FAMILIA", label: "MEGA", ml: "700 ml", price: 27 },
    ],
    flavors: [
      "Abacaxi ao Vinho",
      "Amarula",
      "Caipirinha de Limao",
      "Leite Ninho ao Vinho",
      "Morango ao Vinho",
      "Uva ao Vinho",
      "Vodka",
    ],
  },
  {
    id: "premium",
    title: "Premium",
    productId: "db_milkshake_premium",
    sizes: [
      { id: "PEQUENA", label: "P", ml: "300 ml", price: 20 },
      { id: "MEDIA", label: "M", ml: "400 ml", price: 25 },
      { id: "GRANDE", label: "G", ml: "500 ml", price: 32 },
      { id: "FAMILIA", label: "MEGA", ml: "700 ml", price: 40 },
    ],
    flavors: ["Ferrero Rocher", "Kinder Bueno", "Nutella", "Kinder Ovo", "Kit Kat"],
  },
];

const ACAI_SIZES = [
  { id: "PEQUENA", label: "P", ml: "300 ml", price: 21 },
  { id: "MEDIA", label: "M", ml: "400 ml", price: 28 },
  { id: "GRANDE", label: "G", ml: "500 ml", price: 35 },
  { id: "FAMILIA", label: "MEGA", ml: "700 ml", price: 35 },
];

// Açaí não tem mais o tamanho MG (FAMILIA): fica fora mesmo se estiver cadastrado
const ACAI_HIDDEN_SIZES = new Set(["FAMILIA"]);
const withoutHiddenAcaiSizes = (sizes) =>
  sizes.filter((size) => !ACAI_HIDDEN_SIZES.has(size.id));

const ACAI_FLAVORS = ["Tradicional", "Chocolate", "Trufa Branca", "Iogurte Grego"];

// Reserva (só se a API não trouxer complementos): os inclusos no valor do copo
const ACAI_COMPLEMENTS = [
  "Leite Condensado",
  "Leite em Po",
  "Granola",
  "Amendoim Triturado",
  "Granulado",
  "Cobertura de Chocolate",
  "Cobertura de Morango",
  "Cobertura de Caramelo",
  "Banana",
];

// Cadastrado pelo backend ao subir (server.js); o preço vale do banco no pedido.
const ACAI_EXTRA_COMPLEMENTS_ADDON = {
  id: "db_addon_acai_extra_complementos",
  nome: "4 complementos extras",
  price: 5,
};

const CONFIG_CATEGORY_KEYWORDS = [
  "sabor acai",
  "sabor acai",
  "sabor milkshake",
  "complemento acai",
  "complementos acai",
  "adicionais acai",
  "opcao acai",
  "complemento milkshake",
];

const normalizeText = (value) =>
  String(value ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

const isConfigProduct = (product) =>
  CONFIG_CATEGORY_KEYWORDS.some((keyword) =>
    normalizeText(product?.category).includes(keyword),
  );

function fallbackOptions(items) {
  return items.map((item) => ({
    id: item,
    name: item,
    imageUrl: "",
  }));
}

function productOptionsByCategory(products, categoryNeedle, fallback) {
  const matches = products
    .filter((product) => normalizeText(product.category).includes(categoryNeedle))
    .map((product) => ({
      id: product.id,
      name: product.name,
      imageUrl: product.imageUrl ?? "",
      featuredRank: product.featuredRank ?? null,
    }))
    .filter((product) => product.name);
  return matches.length ? matches : fallbackOptions(fallback);
}

function sizeDisplayParts(size, fallback = {}) {
  const labelText = size?.label || fallback.label || size?.size || "";
  const parts = String(labelText).split("-").map((part) => part.trim());
  return {
    id: size?.size ?? fallback.id,
    // O tamanho família aparece como "MEGA" (no banco o rótulo ainda é "MG - 700 ml")
    label: (parts[0] || fallback.label || size?.size) === "MG"
      ? "MEGA"
      : parts[0] || fallback.label || size?.size,
    ml: parts.slice(1).join(" - ") || fallback.ml || "",
    price: Number(size?.price ?? fallback.price ?? 0),
    // Em promoção: preço normal para mostrar riscado
    originalPrice: size?.originalPrice ?? null,
  };
}

function sizesFromProduct(products, productId, fallbackSizes) {
  const product = products.find((item) => item.id === productId);
  if (!product?.sizes?.length) return fallbackSizes;
  return product.sizes.map((size, index) =>
    sizeDisplayParts(size, fallbackSizes[index] ?? {}),
  );
}

function buildMilkshakeLines(products) {
  return MILKSHAKE_LINES.map((line) => {
    const categoryNeedle =
      line.id === "tradicional"
        ? "sabor milkshake tradicional"
        : line.id === "alcoolica"
          ? "sabor milkshake alcool"
        : `sabor milkshake ${line.id}`;
    const flavors = productOptionsByCategory(products, categoryNeedle, line.flavors);
    return {
      ...line,
      flavors,
      sizes: sizesFromProduct(products, line.productId, line.sizes),
    };
  });
}

const ACAI_READY_CATEGORY = "acai pronto";

// Açaí puro: copo sem sabor e sem complementos inclusos (produto próprio no admin)
const ACAI_PURO_PRODUCT_ID = "db_acai_puro";
// Cada complemento que no outro açaí é incluso custa isto no açaí puro.
// O backend cobra pelo adicional "db_addon_acai_complemento_puro" (mesmo valor).
const ACAI_PURO_COMPLEMENT_PRICE = 2.5;

const minPrice = (sizes = []) => {
  const prices = sizes.map((size) => Number(size.price)).filter((price) => price > 0);
  return prices.length ? Math.min(...prices) : null;
};

function buildAcaiOptions(products) {
  const acaiBase =
    products.find((item) => item.id === "db_acai_copo") ??
    products.find((item) => item.id === "db_acai_tradicional");
  const acaiPuro = products.find(
    (item) => item.id === ACAI_PURO_PRODUCT_ID && item.isActive !== false,
  );
  // Foto enviada no admin (Copo e tamanhos); sem ela, a foto padrão do açaí
  const uploadedImage = (product) =>
    /^https?:\/\//.test(product?.imageUrl ?? "") ? product.imageUrl : "";
  return {
    baseImage: uploadedImage(acaiBase),
    puroImage: uploadedImage(acaiPuro),
    // Cards da primeira tela (admin › Açaí › Opções do açaí): foto, título e texto
    modeCards: Object.fromEntries(
      ["completo", "sugestao", "puro"].map((mode) => {
        const card = products.find((item) => item.id === `db_acai_opcao_${mode}`);
        return [
          mode,
          {
            title: card?.name?.trim() || "",
            detail: card?.description?.trim() || "",
            image: uploadedImage(card),
          },
        ];
      }),
    ),
    sizes: withoutHiddenAcaiSizes(
      acaiBase?.sizes?.length
        ? acaiBase.sizes.map((size, index) =>
            sizeDisplayParts(size, ACAI_SIZES[index] ?? {}),
          )
        : ACAI_SIZES,
    ),
    // Sem o produto "Acai Puro" ativo, a opção não aparece
    puroSizes: acaiPuro?.sizes?.length
      ? withoutHiddenAcaiSizes(
          acaiPuro.sizes
            .map((size, index) => sizeDisplayParts(size, ACAI_SIZES[index] ?? {}))
            .filter((size) => size.price > 0),
        )
      : [],
    // Tradicional sempre primeiro; os outros na ordem do cadastro
    flavors: productOptionsByCategory(products, "sabor acai", ACAI_FLAVORS).sort(
      (a, b) =>
        Number(normalizeText(b.name) === "tradicional") -
        Number(normalizeText(a.name) === "tradicional"),
    ),
    complements: productOptionsByCategory(
      products.filter((product) => {
        const category = normalizeText(product.category);
        return !category.includes("premium") && !category.includes("sugestao");
      }),
      "complemento acai",
      ACAI_COMPLEMENTS,
    ),
    // Premium e Sugestão não entram nos 4 inclusos: cada um soma o próprio preço
    premiumComplements: paidComplementOptions(products, ACAI_PREMIUM_CATEGORY),
    suggestionComplements: paidComplementOptions(products, ACAI_SUGGESTION_CATEGORY),
    // Copos prontos da casa (admin › Açaí › Copos prontos): oferecidos depois
    // do tamanho, na opção "Açaí sugestão"
    readyCups: products
      .filter(
        (product) =>
          product.isActive !== false &&
          normalizeText(product.category).includes(ACAI_READY_CATEGORY) &&
          product.sizes?.some((size) => Number(size.price) > 0),
      )
      .map((product) => ({
        id: product.id,
        name: product.name,
        description: product.description ?? "",
        imageUrl: product.imageUrl ?? "",
        sizes: withoutHiddenAcaiSizes(
          product.sizes
            .map((size, index) => sizeDisplayParts(size, ACAI_SIZES[index] ?? {}))
            .filter((size) => size.price > 0),
        ),
      }))
      .filter((cup) => cup.sizes.length > 0),
  };
}

// Montagem do pedido passo a passo (milk shake e açaí). Usado no cardápio,
// no totem e no caixa (pedido do balcão). afterAdd: o que fazer depois de
// colocar o item; por padrão abre o carrinho.
export function MenuBuilder({ afterAdd }) {
  const { addItem, openCart } = useCart();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { t } = useTranslation();
  // Site: o açaí termina em "Pedir mais" ou "Finalizar pedido", sem abrir o
  // carrinho. Totem e caixa continuam com um botão só.
  const canChooseNext =
    !afterAdd && localStorage.getItem("pc_totem_mode") !== "true";
  const afterAcaiAdd = (next) => {
    if (next === "mais") return;
    if (next === "finalizar") navigate(getCheckoutPath(user));
    else (afterAdd ?? openCart)();
  };

  // Produtos já com o preço das promoções valendo agora
  const { data: products = [], isLoading, isError } = useMenuProducts();

  const displayProducts = products.filter((product) => !isConfigProduct(product));

  const handleGuidedAdd = ({ line, flavor, size }) => {
    const product =
      products.find((p) => p.id === line.productId) ||
      products.find(
        (p) => !isConfigProduct(p) && normalizeText(p.category).includes("milk"),
      );

    if (!product?.id) return;

    const name = `Milk Shake ${line.title} - ${flavor} ${size.label} (${size.ml})`;
    const observation = `Sabor: ${flavor} | Linha: ${line.title} | Tamanho: ${size.label} ${size.ml}`;

    addItem({
      key: [product.id, line.id, flavor, size.id].join("|"),
      id: product.id,
      nome: name,
      price: size.price,
      addons: [],
      removals: [],
      observation,
      quantity: 1,
      size: size.id,
      payload: {
        productId: product.id,
        size: size.id,
        addonIds: [],
      },
    });
    (afterAdd ?? openCart)();
    return [product.id, line.id, flavor, size.id].join("|");
  };

  const milkshakeLines = buildMilkshakeLines(products);
  // Ofertas do dia (admin › Milk shake › Ofertas do dia): aparecem antes das linhas
  const milkshakeOffers = products
    .filter(
      (product) =>
        product.isActive !== false &&
        normalizeText(product.category).includes("oferta milkshake") &&
        Number(product.sizes?.[0]?.price) > 0,
    )
    .map((product) => ({
      id: product.id,
      name: product.name,
      description: product.description ?? "",
      imageUrl: product.imageUrl ?? "",
      size: product.sizes[0].size,
      price: Number(product.sizes[0].price),
    }));

  const handleOfferAdd = (offer) => {
    const key = [offer.id, "oferta"].join("|");
    addItem({
      key,
      id: offer.id,
      nome: offer.name,
      price: offer.price,
      addons: [],
      removals: [],
      observation: ["Oferta do dia", offer.description].filter(Boolean).join(" | "),
      quantity: 1,
      size: offer.size,
      payload: { productId: offer.id, size: offer.size, addonIds: [] },
    });
    (afterAdd ?? openCart)();
    return key;
  };
  const acaiOptions = buildAcaiOptions(products);

  const handleAcaiAdd = ({ mode, size, flavor, complements, premium = [], next }) => {
    if (mode === "puro") return handleAcaiPuroAdd({ size, complements, premium, next });
    const product =
      products.find((p) => p.id === "db_acai_copo") ||
      products.find((p) => p.id === "db_acai_tradicional") ||
      products.find(
        (p) => !isConfigProduct(p) && normalizeText(p.category).includes("acai no copo"),
      ) ||
      products.find(
        (p) => !isConfigProduct(p) && normalizeText(p.name).includes("acai"),
      );
    if (!product?.id) return;

    // Do 5º ao 8º complemento cobra +R$ 5,00 como adicional do mesmo item
    // (um produto só no carrinho e no pedido).
    const extraComplements = complements.length > 4;
    const complementNames = complements.map((item) => item.name);
    const observation = [
      `Sabor: ${flavor}`,
      `Tamanho: ${size.label} ${size.ml}`,
      `Complementos: ${complementNames.join(", ") || "nenhum"}`,
    ].join(" | ");
    const extraAddon = [
      ...(extraComplements ? [ACAI_EXTRA_COMPLEMENTS_ADDON] : []),
      ...premium.map((item) => ({ id: item.id, nome: item.name, price: item.price })),
    ];
    const key = [
      product.id,
      "acai",
      flavor,
      size.id,
      complementNames.join("."),
      premium.map((item) => item.name).join("."),
    ].join("|");

    addItem({
      key,
      id: product.id,
      nome: `Acai ${flavor} ${size.label} (${size.ml})`,
      price: size.price,
      addons: extraAddon,
      removals: [],
      observation,
      quantity: 1,
      size: size.id,
      payload: {
        productId: product.id,
        size: size.id,
        addonIds: extraAddon.map((addon) => addon.id),
      },
    });
    afterAcaiAdd(next);
    return key;
  };

  // Açaí puro: sem sabor; cada complemento (antes incluso) é um adicional de
  // R$ 2,50 e os premium/sugestão continuam com o próprio preço.
  const handleAcaiPuroAdd = ({ size, complements, premium, next }) => {
    const product = products.find((p) => p.id === ACAI_PURO_PRODUCT_ID);
    if (!product?.id) return;

    const complementNames = complements.map((item) => item.name);
    const observation = [
      "Açaí puro",
      `Tamanho: ${size.label} ${size.ml}`,
      `Complementos: ${complementNames.join(", ") || "nenhum"}`,
    ].join(" | ");
    const addons = [
      ...complements.map((item) => ({
        id: item.id,
        nome: item.name,
        price: ACAI_PURO_COMPLEMENT_PRICE,
      })),
      ...premium.map((item) => ({ id: item.id, nome: item.name, price: item.price })),
    ];
    const key = [
      product.id,
      "puro",
      size.id,
      complementNames.join("."),
      premium.map((item) => item.name).join("."),
    ].join("|");

    addItem({
      key,
      id: product.id,
      nome: `Acai Puro ${size.label} (${size.ml})`,
      price: size.price,
      addons,
      removals: [],
      observation,
      quantity: 1,
      size: size.id,
      payload: {
        productId: product.id,
        size: size.id,
        addonIds: addons.map((addon) => addon.id),
      },
    });
    afterAcaiAdd(next);
    return key;
  };

  // Copo pronto da casa: item próprio, no preço do tamanho escolhido
  const handleReadyAdd = ({ cup, size }) => {
    const key = [cup.id, "pronto", size.id].join("|");
    addItem({
      key,
      id: cup.id,
      nome: `${cup.name} ${size.label}${size.ml ? ` (${size.ml})` : ""}`,
      price: size.price,
      addons: [],
      removals: [],
      observation: [
        "Sugestão da casa",
        cup.description ? `Leva: ${cup.description}` : "",
        `Tamanho: ${size.label} ${size.ml}`.trim(),
      ]
        .filter(Boolean)
        .join(" | "),
      quantity: 1,
      size: size.id,
      payload: {
        productId: cup.id,
        size: size.id,
        addonIds: [],
      },
    });
    (afterAdd ?? openCart)();
    return key;
  };

  return (
    <>
      <GuidedMenu
        onAddReady={handleReadyAdd}
        isProductReady={!isLoading && !isError && displayProducts.length > 0}
        milkshakeLines={milkshakeLines}
        milkshakeOffers={milkshakeOffers}
        onAddOffer={handleOfferAdd}
        acaiOptions={acaiOptions}
        onAddMilkshake={handleGuidedAdd}
        onAddAcai={handleAcaiAdd}
        canChooseNext={canChooseNext}
      />

      {isError && (
        <p className="mx-auto max-w-7xl px-4 pb-8 text-center text-sm text-red-500 sm:px-8">
          {t("CARDAPIO_ERROR", "Nao foi possivel carregar o cardapio. Tente novamente.")}
        </p>
      )}
    </>
  );
}

function CardapioPage() {
  const { user } = useAuth();
  const { t } = useTranslation();
  const isTotemMode = localStorage.getItem("pc_totem_mode") === "true";

  const { data: mesaOrders = [] } = useQuery({
    queryKey: ["mesa-orders"],
    queryFn: async () => {
      const res = await api.get("/mesa/orders");
      return res.data?.data ?? [];
    },
    enabled: user?.role === "MESA",
    refetchInterval: 30000,
  });

  const pendingTotal =
    user?.role === "MESA"
      ? mesaOrders
          .filter(
            (o) => o.paymentStatus !== "APROVADO" && o.status !== "CANCELADO",
          )
          .reduce((acc, o) => acc + Number(o.total), 0)
      : 0;

  return (
    <main className="min-h-screen font-body text-text-main">
      <Navbar activeLink="cardapio" />

      {!isTotemMode && (
        <PageHeader
          eyebrow={t("CARDAPIO_SINCE", "Açaí · Milkshake · Krekole")}
          title={t("CARDAPIO_TITLE", "Monte seu pedido")}
          subtitle="Escolha açaí ou milkshake e siga os passos. Leva menos de um minuto."
        />
      )}

      <MenuBuilder />

      {!isTotemMode && (
        <footer className="border-t border-border-soft bg-white py-6 text-center text-xs text-text-muted">
          {t("FOOTER_COPYRIGHT", "Dubob Acai e Milkshake - Desde 2000")}
        </footer>
      )}

      {pendingTotal > 0 && (
        <div className="fixed bottom-0 left-0 right-0 z-40 p-3">
          <Link
            to="/mesa/checkout"
            className="flex items-center justify-between gap-3 rounded-full bg-secondary px-5 py-4 font-semibold text-white shadow-2xl"
          >
            <span className="flex items-center gap-2 text-sm">
              &#128179; {t("CARDAPIO_PAYMENT_PENDING", "Pagamento pendente")}
            </span>
            <span className="text-base font-bold">{fmt(pendingTotal)}</span>
          </Link>
        </div>
      )}

      <CartDrawer />
      <ChamarGarcomButton />
    </main>
  );
}

// Passo a passo do pedido: cada tela mostra só uma etapa.
const PRODUCT_STEPS = {
  milkshake: [
    { id: "linha", label: "Linha", title: "Escolha a linha" },
    { id: "tamanho", label: "Tamanho", title: "Escolha o tamanho" },
    { id: "sabor", label: "Sabor", title: "Escolha o sabor" },
  ],
  acai: [
    { id: "tipo", label: "Opção", title: "Escolha o seu açaí" },
    { id: "tamanho", label: "Tamanho", title: "Escolha o tamanho do copo" },
    { id: "sabor", label: "Sabor", title: "Escolha o sabor do açaí" },
    { id: "complementos", label: "Complementos", title: "Escolha os complementos" },
  ],
};

// Açaí: primeiro escolhe a opção; cada opção tem os próprios passos
const READY_STEP = { id: "prontos", label: "Sugestão", title: "Escolha a sugestão da casa" };
const ACAI_MODE_STEPS = {
  completo: ["tipo", "tamanho", "sabor", "complementos"],
  // Sugestão tem um tamanho só: vai direto para os copos prontos
  sugestao: ["tipo", "prontos"],
  puro: ["tipo", "tamanho", "complementos"],
};
const ACAI_MODE_LABELS = {
  completo: "Açaí com 4 complementos",
  sugestao: "Açaí sugestão",
  puro: "Açaí puro",
};
const acaiStepsFor = (mode) =>
  (ACAI_MODE_STEPS[mode] ?? ACAI_MODE_STEPS.completo).map(
    (id) => PRODUCT_STEPS.acai.find((item) => item.id === id) ?? READY_STEP,
  );

// Com ofertas do dia ativas, o milk shake começa nelas
const OFFER_STEP = { id: "ofertas", label: "Ofertas", title: "Ofertas do dia" };

function GuidedMenu({
  onAddReady,
  isProductReady,
  milkshakeLines,
  milkshakeOffers = [],
  onAddOffer,
  acaiOptions,
  onAddMilkshake,
  onAddAcai,
  canChooseNext = false,
}) {
  const isTotemMode = localStorage.getItem("pc_totem_mode") === "true";
  // ?tipo=acai | ?tipo=milkshake (links da home) já abre o fluxo escolhido
  const [searchParams] = useSearchParams();
  const initialType = ["acai", "milkshake"].includes(searchParams.get("tipo"))
    ? searchParams.get("tipo")
    : null;
  const [productType, setProductType] = useState(initialType);
  const [acaiMode, setAcaiMode] = useState(null);
  const stepsFor = (type) =>
    type === "acai"
      ? acaiStepsFor(acaiMode)
      : type === "milkshake" && milkshakeOffers.length
        ? [OFFER_STEP, ...PRODUCT_STEPS.milkshake]
        : PRODUCT_STEPS[type] ?? [];
  const [step, setStep] = useState(
    initialType ? stepsFor(initialType)[0].id : null,
  );
  const [selectedLineId, setSelectedLineId] = useState(null);
  const [selectedMilkshakeSize, setSelectedMilkshakeSize] = useState(null);
  const [selectedFlavor, setSelectedFlavor] = useState("");
  const [selectedAcaiSize, setSelectedAcaiSize] = useState(null);
  const [selectedAcaiFlavor, setSelectedAcaiFlavor] = useState("");
  const [selectedComplements, setSelectedComplements] = useState([]);
  const [selectedPremium, setSelectedPremium] = useState([]);
  const [justAdded, setJustAdded] = useState(false);
  const {
    items: cartItems,
    updateQuantity,
    removeItem,
    closeCart,
    isCartOpen,
    backAction,
    setBackAction,
  } = useCart();
  const isTotemProductIntro = isTotemMode && !productType;

  const selectedLine =
    milkshakeLines.find((line) => line.id === selectedLineId) ??
    milkshakeLines[0];
  const steps = productType ? stepsFor(productType) : [];
  // Mais pedidos da linha (na ordem do admin) e o resto em ordem alfabética
  const featuredFlavors = selectedLine.flavors
    .filter((flavor) => flavor.featuredRank != null)
    .sort((a, b) => a.featuredRank - b.featuredRank);
  const otherFlavors = selectedLine.flavors
    .filter((flavor) => flavor.featuredRank == null)
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  const stepIndex = steps.findIndex((item) => item.id === step);
  const currentStep = steps[stepIndex];

  const toggleComplement = (complement) => {
    setSelectedComplements((prev) => {
      if (prev.some((item) => item.name === complement.name)) {
        return prev.filter((item) => item.name !== complement.name);
      }
      // Açaí puro: cada complemento é cobrado, sem limite de 8
      if (acaiMode !== "puro" && prev.length >= 8) return prev;
      return [...prev, complement];
    });
  };

  const togglePremium = (complement) => {
    setSelectedPremium((prev) =>
      prev.some((item) => item.id === complement.id)
        ? prev.filter((item) => item.id !== complement.id)
        : [...prev, complement],
    );
  };

  const scrollTop = () => window.scrollTo({ top: 0, behavior: "smooth" });

  const resetSelections = () => {
    setAcaiMode(null);
    setSelectedLineId(null);
    setSelectedMilkshakeSize(null);
    setSelectedFlavor("");
    setSelectedAcaiSize(null);
    setSelectedAcaiFlavor("");
    setSelectedComplements([]);
    setSelectedPremium([]);
  };

  // Só deixa ir para uma etapa se as anteriores já foram escolhidas.
  const isStepReachable = (type, stepId) => {
    if (stepId === stepsFor(type)[0].id) return true;
    if (productType !== type) return false;
    if (type === "acai") {
      if (!acaiMode) return false;
      if (stepId === "tamanho") return true;
      if (stepId === "prontos") return acaiMode === "sugestao";
      if (stepId === "sabor") return Boolean(selectedAcaiSize);
      if (acaiMode === "puro") return Boolean(selectedAcaiSize);
      return Boolean(selectedAcaiSize && selectedAcaiFlavor);
    }
    if (stepId === "linha") return true; // depois das ofertas, montar é livre
    if (stepId === "tamanho") return Boolean(selectedLineId);
    return Boolean(selectedLineId && selectedMilkshakeSize);
  };

  const startProduct = (type) => {
    setJustAdded(false);
    setProductType(type);
    resetSelections();
    setStep(stepsFor(type)[0].id);
    scrollTop();
  };

  const goToStep = (type, stepId) => {
    if (productType !== type) {
      startProduct(type);
      return;
    }
    if (!isStepReachable(type, stepId)) return;
    setStep(stepId);
    scrollTop();
  };

  // Voltar vai para a etapa anterior; na primeira, volta para a escolha do produto.
  const goBack = () => {
    if (stepIndex > 0) setStep(steps[stepIndex - 1].id);
    else setProductType(null);
    scrollTop();
  };

  // Depois de colocar no carrinho, recomeça na escolha do produto. O "Voltar"
  // do carrinho tira esse item e reabre a etapa com o que estava escolhido.
  const finishItem = (itemKey, restore) => {
    setJustAdded(true);
    setProductType(null);
    resetSelections();
    scrollTop();
    if (itemKey) {
      setBackAction({
        type: restore.backType ?? restore.type,
        itemKey, // totem: o carrinho mostra só este item recém-adicionado
        run: () => undoLastItem({ itemKey, restore }),
      });
    }
  };

  const cartItemsRef = useRef(cartItems);
  useEffect(() => {
    cartItemsRef.current = cartItems;
  }, [cartItems]);

  const undoLastItem = useCallback(
    ({ itemKey, restore }) => {
      const item = cartItemsRef.current.find((entry) => entry.key === itemKey);
      // Mesmo item já estava no carrinho: só tira a unidade que acabou de entrar
      if (item?.quantity > 1) updateQuantity(itemKey, item.quantity - 1);
      else removeItem(itemKey);
      setJustAdded(false);
      setProductType(restore.type);
      setAcaiMode(restore.acaiMode ?? null);
      setStep(restore.step);
      setSelectedLineId(restore.lineId ?? null);
      setSelectedMilkshakeSize(restore.milkshakeSize ?? null);
      setSelectedFlavor("");
      setSelectedAcaiSize(restore.acaiSize ?? null);
      setSelectedAcaiFlavor(restore.acaiFlavor ?? "");
      setSelectedComplements(restore.complements ?? []);
      setSelectedPremium(restore.premium ?? []);
      closeCart();
      scrollTop();
    },
    [closeCart, removeItem, updateQuantity],
  );

  const pickLine = (lineId) => {
    if (productType !== "milkshake") {
      setProductType("milkshake");
      resetSelections();
    }
    if (lineId !== selectedLineId) {
      setSelectedMilkshakeSize(null);
      setSelectedFlavor("");
    }
    setSelectedLineId(lineId);
    setStep("tamanho");
    scrollTop();
  };

  const pickMilkshakeSize = (size) => {
    setSelectedMilkshakeSize(size);
    setSelectedFlavor("");
    setStep("sabor");
    scrollTop();
  };

  // Tocar no sabor já coloca o milk shake no carrinho.
  const pickMilkshakeFlavor = (flavor) => {
    setSelectedFlavor(flavor.name);
    const itemKey = onAddMilkshake({
      line: selectedLine,
      flavor: flavor.name,
      size: selectedMilkshakeSize,
    });
    finishItem(itemKey, {
      type: "milkshake",
      step: "sabor",
      lineId: selectedLineId,
      milkshakeSize: selectedMilkshakeSize,
    });
  };

  // Passo 1 do açaí: com 4 complementos, sugestão da casa ou puro
  const pickAcaiMode = (mode) => {
    if (mode !== acaiMode) {
      setSelectedAcaiSize(null);
      setSelectedAcaiFlavor("");
      setSelectedComplements([]);
      setSelectedPremium([]);
    }
    setAcaiMode(mode);
    if (mode === "sugestao") setSelectedAcaiSize(null);
    setStep(mode === "sugestao" ? "prontos" : "tamanho");
    scrollTop();
  };

  // "A partir de": menor preço de cada opção
  const acaiModeOptions = [
    {
      id: "completo",
      title: acaiOptions.modeCards.completo.title || "Açaí com 4 complementos",
      detail:
        acaiOptions.modeCards.completo.detail ||
        "Escolha o tamanho, o sabor e 4 complementos inclusos.",
      image: acaiOptions.modeCards.completo.image || acaiOptions.baseImage || acai1,
      fromPrice: minPrice(acaiOptions.sizes),
    },
    acaiOptions.readyCups.length > 0 && {
      id: "sugestao",
      title: acaiOptions.modeCards.sugestao.title || "Açaí sugestão",
      detail:
        acaiOptions.modeCards.sugestao.detail ||
        "Escolha o tamanho e uma sugestão já montada pela casa.",
      image:
        acaiOptions.modeCards.sugestao.image ||
        acaiOptions.readyCups.find((cup) => cup.imageUrl)?.imageUrl ||
        acai1,
      fromPrice: minPrice(acaiOptions.readyCups.flatMap((cup) => cup.sizes)),
    },
    acaiOptions.puroSizes.length > 0 && {
      id: "puro",
      title: acaiOptions.modeCards.puro.title || "Açaí puro",
      detail:
        acaiOptions.modeCards.puro.detail ||
        `Escolha o tamanho e os complementos (+ ${fmt(ACAI_PURO_COMPLEMENT_PRICE)} cada).`,
      image: acaiOptions.modeCards.puro.image || acaiOptions.puroImage || acai1,
      fromPrice: minPrice(acaiOptions.puroSizes),
    },
  ].filter(Boolean);

  // Tamanhos da opção escolhida (na sugestão, só os que têm copo pronto)
  const acaiSizesForMode =
    acaiMode === "puro"
      ? acaiOptions.puroSizes
      : acaiMode === "sugestao"
        ? acaiOptions.sizes.filter((size) =>
            acaiOptions.readyCups.some((cup) =>
              cup.sizes.some((cupSize) => cupSize.id === size.id),
            ),
          )
        : acaiOptions.sizes;

  const pickAcaiSize = (size) => {
    setSelectedAcaiSize(size);
    setStep(
      acaiMode === "sugestao" ? "prontos" : acaiMode === "puro" ? "complementos" : "sabor",
    );
    scrollTop();
  };

  // Copos prontos que existem no tamanho escolhido (com o preço dele)
  // (sem escolher tamanho: cada copo com o tamanho dele)
  const readyCupsForSize = acaiOptions.readyCups.flatMap((cup) =>
    cup.sizes.map((size) => ({ cup, size })),
  );

  const pickOffer = (offer) => {
    const itemKey = onAddOffer(offer);
    finishItem(itemKey, { type: "milkshake", backType: "oferta", step: "ofertas" });
  };

  const pickReadyCup = ({ cup, size }) => {
    setSelectedAcaiSize(size);
    const itemKey = onAddReady({ cup, size });
    finishItem(itemKey, {
      type: "acai",
      step: "prontos",
      acaiMode: "sugestao",
      acaiSize: size,
    });
  };

  const pickAcaiFlavor = (flavor) => {
    setSelectedAcaiFlavor(flavor.name);
    setStep("complementos");
    scrollTop();
  };

  // next: "mais" ou "finalizar" (site); sem ele, abre o carrinho
  const addAcai = (next) => {
    const itemKey = onAddAcai({
      next,
      mode: acaiMode,
      size: selectedAcaiSize,
      flavor: selectedAcaiFlavor,
      complements: selectedComplements,
      premium: selectedPremium,
    });
    if (next) {
      // O carrinho não abriu: não há "Voltar" para oferecer nele
      if (itemKey) finishItem(null);
      return;
    }
    finishItem(itemKey, {
      type: "acai",
      step: "complementos",
      acaiMode,
      acaiSize: selectedAcaiSize,
      acaiFlavor: selectedAcaiFlavor,
      complements: selectedComplements,
      premium: selectedPremium,
    });
  };

  // Só a letra do tamanho (sem ml), na tela e na fala.
  const sizeHint = (size) => (size ? size.label : "");

  const totemMenuSections = [
    {
      id: "milkshake",
      title: "Milk shake",
      items: [
        ...(milkshakeOffers.length
          ? [
              {
                id: "milkshake-ofertas",
                label: "🏷️ Ofertas do dia",
                active: productType === "milkshake" && step === "ofertas",
                onSelect: () => goToStep("milkshake", "ofertas"),
              },
            ]
          : []),
        ...milkshakeLines.map((line) => ({
          id: `linha-${line.id}`,
          label: line.title,
          half: true,
          active: productType === "milkshake" && selectedLineId === line.id,
          onSelect: () => pickLine(line.id),
        })),
        {
          id: "milkshake-tamanho",
          label: "Tamanho",
          hint: productType === "milkshake" ? sizeHint(selectedMilkshakeSize) : "",
          active: productType === "milkshake" && step === "tamanho",
          disabled: !isStepReachable("milkshake", "tamanho"),
          onSelect: () => goToStep("milkshake", "tamanho"),
        },
        {
          id: "milkshake-sabor",
          label: "Sabor",
          active: productType === "milkshake" && step === "sabor",
          disabled: !isStepReachable("milkshake", "sabor"),
          onSelect: () => goToStep("milkshake", "sabor"),
        },
      ],
    },
    {
      id: "acai",
      title: "Açaí",
      items: stepsFor("acai").map((item) => ({
        id: `acai-${item.id}`,
        label: item.label,
        hint:
          productType !== "acai"
            ? ""
            : item.id === "tipo"
              ? ACAI_MODE_LABELS[acaiMode] ?? ""
              : item.id === "tamanho"
              ? sizeHint(selectedAcaiSize)
              : item.id === "sabor"
                ? selectedAcaiFlavor
                : item.id === "prontos"
                  ? ""
                  : selectedComplements.length
                    ? acaiMode === "puro"
                      ? `${selectedComplements.length}`
                      : `${selectedComplements.length}/8`
                    : "",
        active: productType === "acai" && step === item.id,
        disabled: !isStepReachable("acai", item.id),
        onSelect: () => goToStep("acai", item.id),
      })),
    },
  ];

  const stepSubtitle =
    productType === "milkshake"
      ? step === "ofertas"
        ? "Toque numa oferta para colocar no carrinho, ou monte o seu milk shake."
        : step === "linha"
        ? "Toque em uma opção."
        : step === "tamanho"
          ? `${selectedLine.title}. Toque no tamanho.`
          : `${selectedLine.title}, ${sizeHint(selectedMilkshakeSize)}. Toque no sabor para colocar no carrinho.`
      : step === "tipo"
        ? "Toque em uma opção."
        : step === "prontos"
        ? "Toque numa sugestão da casa para colocar no carrinho."
        : step === "tamanho"
        ? `${ACAI_MODE_LABELS[acaiMode] ?? "Açaí"}. Toque no tamanho.`
        : step === "sabor"
          ? `Copo ${sizeHint(selectedAcaiSize)}. Toque no sabor.`
          : acaiMode === "puro"
            ? `Açaí puro, copo ${sizeHint(selectedAcaiSize)}. Cada complemento custa + ${fmt(ACAI_PURO_COMPLEMENT_PRICE)}; os premium têm o próprio preço.`
          : `Toque para marcar ou desmarcar. Escolha 4 complementos inclusos no valor.${
              acaiOptions.premiumComplements.length
                ? " Premium é cobrado à parte."
                : ""
            }`;

  const isAcaiPuro = acaiMode === "puro";
  const extraComplements = !isAcaiPuro && selectedComplements.length > 4;
  const puroComplementsTotal = isAcaiPuro
    ? selectedComplements.length * ACAI_PURO_COMPLEMENT_PRICE
    : 0;
  const premiumTotal = selectedPremium.reduce((sum, item) => sum + item.price, 0);
  const acaiTotal =
    (selectedAcaiSize?.price ?? 0) +
    (extraComplements ? 5 : 0) +
    puroComplementsTotal +
    premiumTotal;
  const complementsChosen = selectedComplements.length + selectedPremium.length;

  const big = isTotemMode;
  const showComplementsSummary = productType === "acai" && step === "complementos";

  // Voz do totem (só fala se o admin ligou a voz deste totem).
  const voicePrompt = !isTotemMode
    ? ""
    : !productType
      ? justAdded
        ? // Milk shake recém-colocado: quem fala é o carrinho (turbinar)
          isCartOpen && backAction?.type === "milkshake"
          ? ""
          : "Pronto, está no carrinho. Quer pedir mais alguma coisa? Milk shake ou açaí?"
        : "Você quer milk shake ou açaí?"
      : productType === "milkshake"
        ? step === "ofertas"
          ? `Temos ofertas do dia: ${spokenList(
              milkshakeOffers.map((offer) => `${offer.name} por ${spokenPrice(offer.price)}`),
            )}. Toque em uma, ou em montar meu milk shake.`
          : step === "linha"
          ? `Qual linha de milk shake? ${spokenList(milkshakeLines.map((line) => line.title))}.`
          : step === "tamanho"
            ? `Qual o tamanho? ${selectedLine.sizes.map((size) => spokenSize(size, { withPrice: false })).join(". ")}.`
            : "Agora toque no sabor para colocar no carrinho."
        : step === "tipo"
          ? `Qual açaí você quer? ${spokenList(acaiModeOptions.map((option) => option.title))}.`
          : step === "prontos"
          ? `Qual sugestão da casa? ${spokenList(readyCupsForSize.map((entry) => entry.cup.name))}.`
          : step === "tamanho"
          ? `Qual o tamanho do copo? ${acaiSizesForMode.map((size) => spokenSize(size, { withPrice: false })).join(". ")}.`
          : step === "sabor"
            ? `Qual o sabor do açaí? ${spokenList(acaiOptions.flavors.map((flavor) => flavor.name))}.`
            : acaiMode === "puro"
              ? "Escolha os complementos. Cada um é cobrado à parte. Depois toque em colocar no carrinho."
              : "Escolha os complementos. Quatro estão inclusos. Depois toque em colocar no carrinho.";
  useTotemVoice(voicePrompt);

  return (
    <section
      className={`mx-auto ${
        isTotemProductIntro
          ? "min-h-screen max-w-none px-3 pb-3 pt-24 sm:px-4"
          : isTotemMode
            ? "max-w-7xl px-4 pb-32 pt-24 sm:px-8"
            : "max-w-7xl px-4 py-5 sm:px-8"
      }`}
    >
      {isTotemMode && productType && (
        // Faixa atrás do logo e do menu para o conteúdo rolado não ficar por baixo deles.
        <div className="fixed inset-x-0 top-0 z-[65] h-24 bg-white/80 shadow-sm backdrop-blur-md" />
      )}
      {isTotemMode && (
        <TotemSideMenu
          sections={totemMenuSections}
          canGoBack={Boolean(productType)}
          onBack={goBack}
        />
      )}

      {!productType ? (
        <>
          <div className={isTotemProductIntro ? "sr-only" : "mb-3"}>
            <p className="text-xs font-black uppercase tracking-[0.28em] text-secondary">
              Monte seu pedido
            </p>
            <h2 className="mt-1 text-2xl font-black text-primary sm:text-[1.7rem]">
              Escolha o produto primeiro
            </h2>
          </div>

          <div
            className={`grid gap-5 ${
              isTotemProductIntro
                ? "h-[calc(100vh-6.75rem)] min-h-[620px] grid-rows-2"
                : "md:grid-cols-2"
            }`}
          >
            <ProductChoiceButton
              image={MilkShake1}
              alt="Milk shake Dubob"
              title="Milk shake"
              description="Escolha a linha, depois o tamanho, depois o sabor."
              large={isTotemProductIntro}
              onClick={() => startProduct("milkshake")}
            />
            <ProductChoiceButton
              image={acai1}
              alt="Acai Dubob"
              title="Acai"
              description="Com 4 complementos inclusos, sugestão da casa ou açaí puro."
              large={isTotemProductIntro}
              onClick={() => startProduct("acai")}
            />
          </div>
        </>
      ) : (
        <div
          className={
            big
              ? "flex min-h-[calc(100vh-7.5rem)] flex-col rounded-3xl bg-white p-5 shadow-card sm:p-8"
              : "rounded-lg border border-border-soft bg-white p-4 shadow-card sm:p-6"
          }
        >
          {/* Voltar e "Passo X de Y" na mesma linha; etapas centralizadas embaixo. */}
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-4">
              <button
                type="button"
                onClick={goBack}
                className={`flex items-center gap-3 font-black text-primary transition active:scale-95 ${
                  big
                    ? "rounded-2xl border-4 border-primary/20 bg-white px-8 py-5 text-3xl hover:border-secondary"
                    : "rounded-lg border-2 border-primary/15 bg-white px-4 py-2 text-sm hover:border-secondary"
                }`}
              >
                <span aria-hidden="true">←</span> Voltar
              </button>
              <p
                className={`text-right font-bold text-primary/75 ${big ? "text-2xl" : "text-xs"}`}
              >
                {productType === "acai" ? "Açaí" : "Milk shake"} · Passo{" "}
                {stepIndex + 1} de {steps.length}
              </p>
            </div>

            <div>
              <ol className={`flex flex-wrap gap-2 ${big ? "justify-center" : ""}`}>
                {steps.map((item, index) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      disabled={!isStepReachable(productType, item.id)}
                      onClick={() => goToStep(productType, item.id)}
                      className={`rounded-full font-black transition disabled:cursor-not-allowed disabled:opacity-35 ${
                        big ? "px-5 py-3 text-xl" : "px-3 py-1 text-xs"
                      } ${
                        item.id === step
                          ? "bg-secondary text-white"
                          : index < stepIndex
                            ? "bg-primary/10 text-primary"
                            : "bg-accent text-primary"
                      }`}
                    >
                      {index < stepIndex ? "✓ " : `${index + 1}. `}
                      {item.label}
                    </button>
                  </li>
                ))}
              </ol>
            </div>
          </div>

          <div className={big ? "mb-6 mt-6 text-center" : "mb-5 mt-5"}>
            <h2
              className={`font-black leading-tight text-primary ${
                big ? "text-5xl" : "text-2xl"
              }`}
            >
              {currentStep?.title}
            </h2>
            <p
              className={`mt-2 font-semibold text-primary/75 ${
                big ? "text-2xl" : "text-sm"
              }`}
            >
              {stepSubtitle}
            </p>
          </div>

          {!isProductReady && (
            <p className={`mb-4 font-bold text-red-600 ${big ? "text-xl" : "text-sm"}`}>
              Carregando produtos para liberar o pedido...
            </p>
          )}

          {/* Opções; só na etapa de complementos aparece ao lado o que já foi escolhido. */}
          <div
            className={
              showComplementsSummary
                ? big
                  ? "grid grid-cols-[minmax(0,1fr)_15rem] gap-4 sm:grid-cols-[minmax(0,1fr)_18rem] lg:gap-6 landscape:flex-1"
                  : "grid gap-5 lg:grid-cols-[minmax(0,1fr)_280px]"
                : big
                  ? "grid gap-4 lg:gap-6 landscape:flex-1 portrait:my-auto"
                  : "grid gap-5"
            }
          >
            <div className="flex min-w-0 flex-col">
              {/* Ofertas do dia: antes das linhas; embaixo, montar o próprio */}
              {productType === "milkshake" && step === "ofertas" && (
                <div className="space-y-6">
                  <div className={manyOptionsGrid(big)}>
                    {milkshakeOffers.map((offer) => (
                      <button
                        key={offer.id}
                        type="button"
                        disabled={!isProductReady}
                        onClick={() => pickOffer(offer)}
                        className={`relative flex flex-col overflow-hidden border-secondary/30 bg-white text-left shadow-card transition hover:border-secondary active:scale-[0.98] disabled:opacity-40 ${
                          big ? "rounded-3xl border-4" : "rounded-lg border-2"
                        }`}
                      >
                        <span
                          className={`absolute left-3 top-3 z-10 rounded-full bg-secondary font-black uppercase text-white shadow ${
                            big ? "px-4 py-1.5 text-base" : "px-3 py-1 text-xs"
                          }`}
                        >
                          Oferta do dia
                        </span>
                        {offer.imageUrl ? (
                          <img
                            src={offer.imageUrl}
                            alt=""
                            className={`w-full object-cover ${big ? "h-56" : "h-40"}`}
                          />
                        ) : (
                          <span className={big ? "h-14" : "h-10"} />
                        )}
                        <span className={`flex flex-1 flex-col gap-1 ${big ? "p-6" : "p-4"}`}>
                          <span className={`font-black leading-tight text-primary ${big ? "text-3xl" : "text-lg"}`}>
                            {offer.name}
                          </span>
                          {offer.description && (
                            <span className={`font-semibold text-primary/70 ${big ? "text-xl" : "text-sm"}`}>
                              {offer.description}
                            </span>
                          )}
                          <span className={`mt-auto pt-2 font-black text-secondary ${big ? "text-4xl" : "text-2xl"}`}>
                            {fmt(offer.price)}
                          </span>
                        </span>
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setStep("linha");
                      scrollTop();
                    }}
                    className={`flex w-full items-center justify-center gap-3 rounded-3xl border-4 border-dashed border-secondary bg-white font-black text-secondary transition hover:bg-secondary/5 active:scale-[0.98] ${
                      big ? "px-8 py-8 text-4xl" : "px-6 py-5 text-xl"
                    }`}
                  >
                    🥤 Montar meu milk shake
                  </button>
                </div>
              )}

              {productType === "milkshake" && step === "linha" && (
                <div className={fewOptionsGrid(big)}>
                  {milkshakeLines.map((line) => (
                    <OptionTile
                      key={line.id}
                      big={big}
                      fill
                      title={line.title}
                      image={
                        line.flavors.find((flavor) => flavor.imageUrl)?.imageUrl ||
                        MilkShake1
                      }
                      detail={`${line.flavors.length} sabores`}
                      price={`a partir de ${fmt(Math.min(...line.sizes.map((size) => size.price)))}`}
                      selected={selectedLineId === line.id}
                      onClick={() => pickLine(line.id)}
                    />
                  ))}
                </div>
              )}

              {productType === "milkshake" && step === "tamanho" && (
                <div className={fewOptionsGrid(big, true)}>
                  {/* Preço de cada tamanho (riscado o normal quando está em promoção) */}
                  {selectedLine.sizes.map((size) => (
                    <OptionTile
                      key={size.id}
                      big={big}
                      fill
                      title={size.label}
                      detail={size.ml}
                      price={size.price ? fmt(size.price) : undefined}
                      oldPrice={
                        Number(size.originalPrice) > size.price ? fmt(size.originalPrice) : null
                      }
                      selected={selectedMilkshakeSize?.id === size.id}
                      disabled={!isProductReady}
                      onClick={() => pickMilkshakeSize(size)}
                    />
                  ))}
                </div>
              )}

              {/* Sabores: os mais pedidos (marcados no admin) em cima, os outros embaixo */}
              {productType === "milkshake" && step === "sabor" && (
                <div>
                  {featuredFlavors.length > 0 && (
                    <>
                      <h3 className={`mb-3 font-black text-primary ${big ? "text-3xl" : "text-xl"}`}>
                        🔥 Mais pedidos
                      </h3>
                      <div className={manyOptionsGrid(big)}>
                        {featuredFlavors.map((flavor) => (
                          <OptionTile
                            key={flavor.id}
                            big={big}
                            title={flavor.name}
                            image={flavor.imageUrl || (big ? "" : MilkShake1)}
                            selected={selectedFlavor === flavor.name}
                            disabled={!isProductReady}
                            onClick={() => pickMilkshakeFlavor(flavor)}
                          />
                        ))}
                      </div>
                      <h3 className={`mb-3 mt-8 font-black text-primary ${big ? "text-3xl" : "text-xl"}`}>
                        Todos os outros sabores
                      </h3>
                    </>
                  )}
                  <div className={manyOptionsGrid(big)}>
                    {otherFlavors.map((flavor) => (
                      <OptionTile
                        key={flavor.id}
                        big={big}
                        title={flavor.name}
                        image={flavor.imageUrl || (big ? "" : MilkShake1)}
                        selected={selectedFlavor === flavor.name}
                        disabled={!isProductReady}
                        onClick={() => pickMilkshakeFlavor(flavor)}
                      />
                    ))}
                  </div>
                </div>
              )}

              {/* Açaí sugestão: depois do tamanho, os copos prontos da casa */}
              {productType === "acai" && step === "prontos" && (
                <div className="space-y-6">
                  {readyCupsForSize.length > 0 ? (
                    <div className={manyOptionsGrid(big)}>
                      {readyCupsForSize.map(({ cup, size }) => (
                        <button
                          key={`${cup.id}-${size.id}`}
                          type="button"
                          disabled={!isProductReady}
                          onClick={() => pickReadyCup({ cup, size })}
                          className={`flex flex-col overflow-hidden border-primary/10 bg-accent/50 text-left transition hover:border-secondary/50 active:scale-[0.98] disabled:opacity-40 ${
                            big ? "rounded-3xl border-4" : "rounded-lg border-2"
                          }`}
                        >
                          {cup.imageUrl ? (
                            <img
                              src={cup.imageUrl}
                              alt=""
                              className={`w-full object-cover ${big ? "h-56" : "h-40"}`}
                            />
                          ) : null}
                          <span className={`flex flex-1 flex-col gap-1 ${big ? "p-6" : "p-4"}`}>
                            <span className={`font-black leading-tight text-primary ${big ? "text-3xl" : "text-lg"}`}>
                              {cup.name}
                            </span>
                            {cup.description && (
                              <span className={`font-semibold text-primary/70 ${big ? "text-xl" : "text-sm"}`}>
                                {cup.description}
                              </span>
                            )}
                            <span className={`mt-auto pt-2 font-black text-secondary ${big ? "text-3xl" : "text-xl"}`}>
                              {fmt(size.price)}
                            </span>
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className={`rounded-2xl bg-accent/60 p-5 font-bold text-primary/70 ${big ? "text-xl" : "text-sm"}`}>
                      Não temos sugestão pronta agora.
                    </p>
                  )}
                </div>
              )}

              {/* Passo 1 do açaí: com 4 complementos, sugestão ou puro ("a partir de") */}
              {productType === "acai" && step === "tipo" && (
                <div className={fewOptionsGrid(big)}>
                  {acaiModeOptions.map((option) => (
                    <OptionTile
                      key={option.id}
                      big={big}
                      fill
                      title={option.title}
                      image={option.image}
                      detail={option.detail}
                      price={option.fromPrice != null ? `a partir de ${fmt(option.fromPrice)}` : null}
                      selected={acaiMode === option.id}
                      onClick={() => pickAcaiMode(option.id)}
                    />
                  ))}
                </div>
              )}

              {productType === "acai" && step === "tamanho" && (
                <div className={fewOptionsGrid(big, true)}>
                  {/* Preço de cada tamanho (riscado o normal quando está em promoção) */}
                  {acaiSizesForMode.map((size) => (
                    <OptionTile
                      key={size.id}
                      big={big}
                      fill
                      title={size.label}
                      detail={size.ml}
                      price={size.price ? fmt(size.price) : undefined}
                      oldPrice={
                        Number(size.originalPrice) > size.price ? fmt(size.originalPrice) : null
                      }
                      selected={selectedAcaiSize?.id === size.id}
                      onClick={() => pickAcaiSize(size)}
                    />
                  ))}
                </div>
              )}

              {productType === "acai" && step === "sabor" && (
                <div
                  className={
                    acaiOptions.flavors.length <= 4
                      ? fewOptionsGrid(big)
                      : manyOptionsGrid(big)
                  }
                >
                  {acaiOptions.flavors.map((flavor) => (
                    <OptionTile
                      key={flavor.id}
                      big={big}
                      fill={acaiOptions.flavors.length <= 4}
                      title={flavor.name}
                      image={flavor.imageUrl || (big ? "" : acai1)}
                      selected={selectedAcaiFlavor === flavor.name}
                      onClick={() => pickAcaiFlavor(flavor)}
                    />
                  ))}
                </div>
              )}

              {/* Sugestões da casa: antes de todos os complementos, cobradas à parte */}
              {productType === "acai" &&
                step === "complementos" &&
                acaiOptions.suggestionComplements.length > 0 && (
                  <div className={big ? "mb-8" : "mb-6"}>
                    <h3
                      className={`font-black text-primary ${big ? "text-3xl" : "text-xl"}`}
                    >
                      💡 Sugestão
                    </h3>
                    <p
                      className={`mb-4 font-bold text-text-muted ${big ? "text-xl" : "text-sm"}`}
                    >
                      {isAcaiPuro
                        ? "Cada um com o próprio preço."
                        : "Não entram nos 4 inclusos: cada um é cobrado à parte."}
                    </p>
                    <div className={manyOptionsGrid(big)}>
                      {acaiOptions.suggestionComplements.map((complement) => (
                        <OptionTile
                          key={complement.id}
                          big={big}
                          title={complement.name}
                          price={`+ ${fmt(complement.price)}`}
                          image={complement.imageUrl || (big ? "" : acai1)}
                          selected={selectedPremium.some(
                            (item) => item.id === complement.id,
                          )}
                          onClick={() => togglePremium(complement)}
                        />
                      ))}
                    </div>
                    <h3
                      className={`mt-8 font-black text-primary ${big ? "text-3xl" : "text-xl"}`}
                    >
                      {isAcaiPuro ? "Complementos" : "Complementos inclusos"}
                    </h3>
                    <p
                      className={`mb-4 font-bold text-text-muted ${big ? "text-xl" : "text-sm"}`}
                    >
                      {isAcaiPuro
                        ? `Açaí puro: cada complemento custa + ${fmt(ACAI_PURO_COMPLEMENT_PRICE)}.`
                        : "Escolha 4 complementos inclusos no valor."}
                    </p>
                  </div>
                )}

              {productType === "acai" && step === "complementos" && (
                <div className={manyOptionsGrid(big)}>
                  {acaiOptions.complements.map((complement) => {
                    const selected = selectedComplements.some(
                      (item) => item.name === complement.name,
                    );
                    return (
                      <OptionTile
                        key={complement.id}
                        big={big}
                        title={complement.name}
                        image={complement.imageUrl || (big ? "" : acai1)}
                        price={isAcaiPuro ? `+ ${fmt(ACAI_PURO_COMPLEMENT_PRICE)}` : null}
                        selected={selected}
                        disabled={
                          !isAcaiPuro && !selected && selectedComplements.length >= 8
                        }
                        onClick={() => toggleComplement(complement)}
                      />
                    );
                  })}
                </div>
              )}

              {productType === "acai" &&
                step === "complementos" &&
                acaiOptions.premiumComplements.length > 0 && (
                  <div className={big ? "mt-8" : "mt-6"}>
                    <h3
                      className={`font-black text-primary ${big ? "text-3xl" : "text-xl"}`}
                    >
                      ⭐ Complementos premium
                    </h3>
                    <p
                      className={`mb-4 font-bold text-text-muted ${big ? "text-xl" : "text-sm"}`}
                    >
                      {isAcaiPuro
                        ? "Cada um com o próprio preço."
                        : "Não entram nos 4 inclusos: cada um é cobrado à parte."}
                    </p>
                    <div className={manyOptionsGrid(big)}>
                      {acaiOptions.premiumComplements.map((complement) => (
                        <OptionTile
                          key={complement.id}
                          big={big}
                          title={complement.name}
                          price={`+ ${fmt(complement.price)}`}
                          image={complement.imageUrl || (big ? "" : acai1)}
                          selected={selectedPremium.some(
                            (item) => item.id === complement.id,
                          )}
                          onClick={() => togglePremium(complement)}
                        />
                      ))}
                    </div>
                  </div>
                )}
            </div>

            {showComplementsSummary && (
              <ComplementsSummary
                big={big}
                rows={[
                  { label: "Produto", value: ACAI_MODE_LABELS[acaiMode] ?? "Açaí" },
                  { label: "Copo", value: sizeHint(selectedAcaiSize) },
                  ...(acaiMode === "completo" || !acaiMode
                    ? [{ label: "Sabor", value: selectedAcaiFlavor }]
                    : []),
                ]}
                complements={selectedComplements}
                premium={selectedPremium}
                puroPrice={isAcaiPuro ? ACAI_PURO_COMPLEMENT_PRICE : null}
              />
            )}
          </div>

          {productType === "acai" && step === "complementos" && (
            <ConfirmBar
              big={big}
              summary={
                isAcaiPuro
                  ? complementsChosen
                    ? `${complementsChosen} complemento(s) escolhido(s)`
                    : "Açaí puro, sem complementos"
                  : complementsChosen
                  ? `${selectedComplements.length} de 8 escolhidos${
                      extraComplements ? " (inclui + R$ 5,00)" : ""
                    }${
                      selectedPremium.length
                        ? ` + ${selectedPremium.length} cobrado(s) à parte`
                        : ""
                    }`
                  : "Escolha pelo menos 1 complemento"
              }
              detail={`Copo ${sizeHint(selectedAcaiSize)} · ${
                isAcaiPuro ? "Açaí puro" : selectedAcaiFlavor
              }`}
              total={fmt(acaiTotal)}
              disabled={!isProductReady || (!isAcaiPuro && complementsChosen === 0)}
              onConfirm={() => addAcai()}
              onMore={canChooseNext ? () => addAcai("mais") : undefined}
              onFinish={() => addAcai("finalizar")}
            />
          )}
        </div>
      )}
    </section>
  );
}

// Até 4 opções: ocupam o resto da tela em 2x2. Rótulos curtos (P, M, G, MG)
// ficam 4 lado a lado com a tela deitada; nomes longos continuam 2x2.
const fewOptionsGrid = (big, shortLabels = false) =>
  big
    ? `grid grid-cols-2 gap-4 sm:gap-5 landscape:flex-1 landscape:auto-rows-fr ${
        shortLabels
          ? "landscape:grid-cols-4"
          : "max-[899px]:portrait:grid-cols-1" // nomes longos em tela em pé estreita
      }`
    : "grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-4";

// Listas longas (sabores, complementos): cartões grandes com rolagem da página.
const manyOptionsGrid = (big) =>
  big
    ? "grid content-start grid-cols-1 gap-4 sm:gap-5 min-[900px]:grid-cols-2 xl:grid-cols-3"
    : "grid gap-3 sm:grid-cols-2 xl:grid-cols-3";

function OptionTile({
  title,
  detail,
  price,
  oldPrice = null,
  image,
  selected,
  disabled = false,
  big = false,
  fill = false,
  onClick,
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      aria-pressed={selected}
      className={`relative flex flex-col overflow-hidden transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 ${
        fill ? "" : "text-left"
      } ${
        big ? "rounded-3xl border-4" : "rounded-2xl border-2 shadow-sm hover:shadow-card"
      } ${
        selected
          ? "border-secondary bg-secondary/10"
          : "border-primary/10 bg-accent/50 hover:border-secondary/50"
      } ${
        fill && !big
          ? `items-stretch text-center ${image ? "" : "min-h-40 justify-center"}`
          : fill
          ? image
            ? "items-center text-center" // foto em cima, texto embaixo, sem esticar
            : `items-center justify-center text-center landscape:h-full ${
                String(title).length <= 4
                  ? "portrait:aspect-[4/5]"
                  : "portrait:min-h-36 min-[900px]:portrait:aspect-[4/5]"
              }`
          : ""
      }`}
    >
      {oldPrice && !selected && (
        <span
          className={`absolute left-3 top-3 z-10 rounded-full bg-gold font-black uppercase text-primary shadow ${
            big ? "px-4 py-1.5 text-base" : "px-2.5 py-0.5 text-[11px]"
          }`}
        >
          🔥 Promoção
        </span>
      )}
      {selected && (
        <span
          className={`absolute right-3 top-3 z-10 flex items-center justify-center rounded-full bg-secondary font-black text-white shadow-lg ${
            big ? "h-14 w-14 text-3xl" : "h-8 w-8 text-base"
          }`}
          aria-hidden="true"
        >
          ✓
        </span>
      )}
      {image ? (
        <img
          src={cloudinaryImage(image)}
          alt=""
          className={`w-full object-cover ${
            fill && big
              ? "h-[22vh] shrink-0 landscape:h-[18vh]" // proporcional à tela do totem
              : big
                ? "h-44"
                : fill
                  ? "h-40"
                  : "h-32"
          }`}
        />
      ) : null}
      <span
        className={`flex flex-col ${
          image && !fill ? "" : "flex-1 justify-center"
        } ${
          fill ? "w-full items-center text-center" : ""
        } ${
          big
            ? fill
              ? "gap-1 px-3 py-4 min-[900px]:px-6 min-[900px]:py-6"
              : "gap-1 px-6 py-6"
            : fill
              ? "gap-1 px-4 py-5"
              : "gap-0.5 px-4 py-3"
        } ${
          big && !fill && !image ? "min-h-32" : ""
        } ${selected && !fill ? (big ? "pr-20" : "pr-12") : ""}`}
      >
        <span
          className={`max-w-full text-balance font-black leading-tight text-primary [overflow-wrap:normal] [word-break:normal] ${
            !big
              ? fill
                ? String(title).length <= 3
                  ? "text-4xl"
                  : "text-xl"
                : "text-base"
              : fill && String(title).length <= 4
                ? "whitespace-nowrap text-6xl min-[900px]:text-7xl landscape:text-6xl" // P, M, G, MEGA
                : fill
                  ? "text-4xl landscape:text-4xl"
                  : "text-2xl sm:text-3xl"
          }`}
        >
          {title}
        </span>
        {detail && (
          <span
            className={`font-bold text-primary/70 ${
              big ? (fill ? "text-2xl min-[900px]:text-3xl" : "text-2xl") : fill ? "text-sm" : "text-xs"
            }`}
          >
            {detail}
          </span>
        )}
        {oldPrice && (
          <span
            className={`font-bold text-primary/50 line-through ${
              big ? "text-xl" : "text-sm"
            }`}
          >
            {oldPrice}
          </span>
        )}
        {price && (
          <span
            className={`font-black text-secondary ${
              big
                ? fill
                  ? `mt-2 text-2xl min-[900px]:text-3xl ${
                      String(price).length > 12 ? "" : "whitespace-nowrap" // "a partir de R$ ..." quebra
                    }`
                  : "text-2xl"
                : fill
                  ? "mt-1 text-lg"
                  : "text-sm"
            }`}
          >
            {price}
          </span>
        )}
      </span>
    </button>
  );
}
// Etapa de complementos: ao lado, o que o cliente já escolheu (complementos numerados).
function ComplementsSummary({ big, rows, complements, premium, puroPrice = null }) {
  // Açaí puro: nenhum incluso, cada complemento mostra o próprio valor
  const isPuro = puroPrice != null;
  const slots = isPuro ? complements.length : Math.max(4, Math.min(8, complements.length));
  const text = big ? "text-xl" : "text-sm";
  const label = big ? "text-base" : "text-xs";

  return (
    <aside
      className={`h-fit self-start rounded-3xl border-2 border-primary/10 bg-accent/60 ${
        big ? "sticky top-28 p-5" : "sticky top-24 hidden p-4 lg:block"
      }`}
    >
      <p className={`font-black uppercase tracking-[0.2em] text-secondary ${label}`}>
        Seu pedido
      </p>
      <dl className="mt-3 space-y-2">
        {rows.map((row) => (
          <div key={row.label} className="px-1">
            <dt className={`font-bold text-primary/60 ${label}`}>{row.label}</dt>
            <dd className={`font-black text-primary ${text}`}>{row.value || "—"}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-3 px-1">
        <p className={`font-bold text-primary/60 ${label}`}>
          Complementos ({isPuro ? complements.length : `${complements.length}/8`})
        </p>
        <ol className="mt-1 space-y-1">
          {Array.from({ length: slots }, (_, index) => {
            const item = complements[index];
            return (
              <li key={index} className={`flex gap-2 font-black ${text}`}>
                <span className="text-secondary">{index + 1}:</span>
                <span className={item ? "text-primary" : "text-primary/30"}>
                  {item?.name ?? "—"}
                  {item && isPuro ? ` (+ ${fmt(puroPrice)})` : ""}
                  {item && !isPuro && index >= 4 ? " (extra)" : ""}
                </span>
              </li>
            );
          })}
        </ol>
        {premium.length > 0 && (
          <>
            <p className={`mt-3 font-bold text-primary/60 ${label}`}>Premium</p>
            <ul className="mt-1 space-y-1">
              {premium.map((item) => (
                <li key={item.id} className={`font-black text-primary ${text}`}>
                  ⭐ {item.name} <span className="text-secondary">+ {fmt(item.price)}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </aside>
  );
}

// Barra fixa embaixo com o resumo e o botão de colocar no carrinho (no site,
// com onMore, são dois: pedir mais ou finalizar).
// No totem fica centralizada e esconde o carrinho flutuante enquanto aparece,
// para nada ficar por cima do botão.
function ConfirmBar({ big, summary, detail, total, disabled, onConfirm, onMore, onFinish }) {
  useEffect(() => {
    if (!big) return undefined;
    document.body.classList.add("totem-confirm-bar-open");
    return () => document.body.classList.remove("totem-confirm-bar-open");
  }, [big]);

  if (onMore) {
    return (
      <div className="sticky bottom-0 z-[60] -mx-4 mt-6 border-t-2 border-primary/10 bg-white/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6">
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-sm font-black text-primary">{summary}</p>
            {detail && <p className="text-xs font-semibold text-primary/70">{detail}</p>}
          </div>
          <p className="shrink-0 text-2xl font-black text-secondary">{total}</p>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:gap-3">
          <button
            type="button"
            disabled={disabled}
            onClick={onMore}
            className="ui-btn ui-btn-accent min-h-14 px-3 text-base"
          >
            + Pedir mais
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={onFinish}
            className="ui-btn ui-btn-primary min-h-14 px-3 text-base"
          >
            Finalizar pedido
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`sticky bottom-0 z-[60] mt-6 flex border-t-2 border-primary/10 bg-white/95 backdrop-blur ${
        big
          ? "-mx-5 flex-col items-center gap-4 px-5 py-5 text-center sm:-mx-8 sm:px-8"
          : "-mx-4 flex-wrap items-center justify-between gap-4 px-4 py-3 sm:-mx-6 sm:px-6"
      }`}
    >
      <div className="min-w-0">
        <p className={`font-black text-primary ${big ? "text-2xl" : "text-sm"}`}>
          {summary}
        </p>
        {detail && (
          <p className={`font-semibold text-primary/70 ${big ? "text-xl" : "text-xs"}`}>
            {detail}
          </p>
        )}
      </div>
      <div
        className={`flex items-center gap-5 ${big ? "w-full max-w-3xl justify-center" : ""}`}
      >
        <p className={`font-black text-secondary ${big ? "text-4xl" : "text-xl"}`}>
          {total}
        </p>
        <button
          type="button"
          disabled={disabled}
          onClick={onConfirm}
          className={`rounded-2xl bg-secondary font-black text-white shadow-card transition active:scale-95 hover:bg-primary disabled:cursor-not-allowed disabled:bg-primary/25 ${
            big ? "flex-1 px-8 py-6 text-3xl" : "px-5 py-3 text-sm"
          }`}
        >
          Colocar no carrinho
        </button>
      </div>
    </div>
  );
}

function ProductChoiceButton({ image, alt, title, description, large, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`overflow-hidden rounded-lg border border-border-soft bg-white text-left shadow-card transition hover:-translate-y-0.5 hover:shadow-card-hover ${
        large ? "flex min-h-0 flex-col" : ""
      }`}
    >
      <img
        src={cloudinaryImage(image)}
        alt={alt}
        className={`w-full object-cover ${
          large ? "min-h-0 flex-1" : "h-64 sm:h-72 lg:h-80"
        }`}
      />
      <div className={large ? "p-6" : "p-5"}>
        <h3
          className={`font-black text-primary ${large ? "text-4xl" : "text-2xl"}`}
        >
          {title}
        </h3>
        <p
          className={`mt-1 leading-relaxed text-text-muted ${
            large ? "text-xl" : "text-base"
          }`}
        >
          {description}
        </p>
      </div>
    </button>
  );
}

export default CardapioPage;
