// Палитра по группе вида деятельности. Контраст текста проверяется тестом.

export interface Palette {
  bg: string;
  surface: string;
  text: string;
  muted: string;
  line: string;
  accent: string;
  onAccent: string;
  heroBg: string;
  heroText: string;
}

const make = (bg: string, text: string, muted: string, line: string, accent: string, heroBg: string, heroText: string): Palette => ({
  bg, surface: '#ffffff', text, muted, line, accent, onAccent: '#ffffff', heroBg, heroText,
});

export const DEFAULT_PALETTE = make('#f4f8f8', '#10201f', '#46605d', '#cfe0de', '#0f6b63', '#042f2e', '#d5faf3');

export const PALETTES: Record<string, Palette> = {
  lifestyle_services: make('#fbf6f7', '#2b1a22', '#6b4f5a', '#ecd9e0', '#9d2a5b', '#3b1226', '#fdeef4'),
  health_care: make('#f3f9fb', '#0f2530', '#425a66', '#cfe4eb', '#0b5f73', '#083944', '#e6f7fb'),
  food_and_drink: make('#fbf7f0', '#2a1c10', '#64503c', '#eadbc6', '#9a3412', '#431407', '#ffedd5'),
  travel_and_transportation: make('#f5f6f8', '#111827', '#4b5563', '#d7dbe2', '#1d4ed8', '#111827', '#fef3c7'),
  lodging: make('#f6f5ef', '#1f2417', '#555c46', '#dedcc8', '#4d5d16', '#23290f', '#f1f5d8'),
  shopping: make('#f8f6fd', '#1e1630', '#564c6e', '#ded6f2', '#6d28d9', '#2e1065', '#f3e8ff'),
};

export const paletteFor = (group: string | null): Palette => PALETTES[group ?? ''] ?? DEFAULT_PALETTE;

/** Контраст по WCAG: от 1 до 21. */
export function contrast(a: string, b: string): number {
  const light = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
