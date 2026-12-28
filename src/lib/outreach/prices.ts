// Цены Gemini API за 1 млн токенов в долларах, платный уровень. Выход считается вместе с размышлениями.
// Сверено 28.12.2026 по странице pricing (docs/gemini.md). Проверяйте перед изменением модели.

interface Price {
  /** С какой даты действует, ГГГГ-ММ-ДД. */
  from: string;
  input: number;
  output: number;
}

export const PRICES: Record<string, Price[]> = {
  'gemini-3.8-flash': [
    { from: '2026-01-01', input: 0.75, output: 3.75 },
    { from: '2027-01-01', input: 1.5, output: 7.5 },
  ],
};

/** Для модели без цены в таблице берётся самая дорогая из известных: расход лучше завысить. */
const UNKNOWN: Price = { from: '', input: 1.5, output: 7.5 };

export function priceFor(model: string, date: string): Price {
  return PRICES[model]?.findLast((p) => p.from <= date) ?? UNKNOWN;
}

export function costUsd(model: string, date: string, inputTokens: number, outputTokens: number): number {
  const price = priceFor(model, date);
  return (inputTokens * price.input + outputTokens * price.output) / 1e6;
}
