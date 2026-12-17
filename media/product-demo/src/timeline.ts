export const fps = 60;
export const totalSeconds = 72;

export type FrameSize = { width: number; height: number };
export type Camera = {
  x: number;
  y: number;
  zoom?: number;
  pan?: { from: number; to: number; x: number; y: number };
};
export type Focus = {
  from: number;
  to: number;
  box: { x: number; y: number; width: number; height: number };
};

export type ClipScene = {
  id: string;
  from: number;
  to: number;
  chapter: string;
  title: string;
  portraitTitle: string[];
  route: string;
  wideCamera: Camera;
  portraitCamera: Camera;
  focus?: Focus[];
};

export const openingEndsAt = 4;
export const responsiveStartsAt = 62;
export const closingStartsAt = 66;

// Camera positions use the source's relative coordinates. The camera is
// clamped at the edges to keep the browser window filled.
export const shots: ClipScene[] = [
  {
    id: "02-home",
    from: 4,
    to: 10,
    chapter: "reHard",
    title: "Uma plataforma para o reaproveitamento de hardware.",
    portraitTitle: ["Uma plataforma para o", "reaproveitamento de hardware."],
    route: "/",
    wideCamera: { x: 0.48, y: 0.39, zoom: 1.045 },
    portraitCamera: { x: 0.37, y: 0.43, zoom: 1.02 },
  },
  {
    id: "03-donation",
    from: 10,
    to: 18,
    chapter: "Doações",
    title: "Registre. Doe. Acompanhe.",
    portraitTitle: ["Registre. Doe. Acompanhe."],
    route: "/painel/doacoes/",
    wideCamera: { x: 0.49, y: 0.48, zoom: 1.09 },
    portraitCamera: { x: 0.39, y: 0.49, zoom: 1.045 },
  },
  {
    id: "04-lab",
    from: 18,
    to: 28,
    chapter: "Triagem no laboratório",
    title: "Cada componente recebe um novo destino.",
    portraitTitle: ["Cada componente recebe", "um novo destino."],
    route: "/painel/laboratorio/triagem/",
    wideCamera: { x: 0.48, y: 0.48, zoom: 1.09 },
    portraitCamera: { x: 0.38, y: 0.49, zoom: 1.05 },
  },
  {
    id: "05-wallet",
    from: 28,
    to: 34,
    chapter: "Carteira de pontos",
    title: "Doações que geram benefícios.",
    portraitTitle: ["Doações que geram benefícios."],
    route: "/painel/carteira/",
    wideCamera: { x: 0.39, y: 0.49, zoom: 1.12 },
    portraitCamera: { x: 0.37, y: 0.48, zoom: 1.045, pan: { from: 1.45, to: 2.95, x: 0.67, y: 0.48 } },
    focus: [{ from: 3.85, to: 5.7, box: { x: 0.781, y: 0.522, width: 0.058, height: 0.068 } }],
  },
  {
    id: "06-catalog",
    from: 34,
    to: 44,
    chapter: "Catálogo",
    title: "Encontre hardware reaproveitado.",
    portraitTitle: ["Encontre hardware", "reaproveitado."],
    route: "/catalogo/",
    wideCamera: { x: 0.51, y: 0.46, zoom: 1.08 },
    portraitCamera: { x: 0.37, y: 0.50, zoom: 1.065, pan: { from: 5.9, to: 7.25, x: 0.53, y: 0.5 } },
  },
  {
    id: "07-pix",
    from: 44,
    to: 54,
    chapter: "Compra com pontos + Pix",
    title: "Reserve, utilize seus pontos e compre.",
    portraitTitle: ["Reserve, utilize seus pontos", "e compre."],
    route: "/painel/pedidos/",
    wideCamera: { x: 0.64, y: 0.48, zoom: 1.09 },
    portraitCamera: { x: 0.71, y: 0.49, zoom: 1.042 },
  },
  {
    id: "08-admin",
    from: 54,
    to: 62,
    chapter: "Administração",
    title: "Controle de ponta a ponta.",
    portraitTitle: ["Controle de ponta a ponta."],
    route: "/gestao/",
    wideCamera: { x: 0.50, y: 0.44, zoom: 1.075 },
    portraitCamera: { x: 0.52, y: 0.48, zoom: 1.05 },
  },
];
