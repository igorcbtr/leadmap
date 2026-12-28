// Листовка для печати: текст и QR-код со ссылкой на фрилансера.
import qrcode from 'qrcode-generator';
import { esc, htmlPage } from '../site/html.ts';
import { signature } from './templates.ts';
import type { Lang, Sender } from './types.ts';

/** Что открывает код: сайт, иначе звонок, иначе письмо. */
export function qrTarget(sender: Sender): string | null {
  if (sender.link) {
    try {
      const url = new URL(sender.link);
      if (url.protocol === 'https:') return url.href;
    } catch {
      // Неверная ссылка: берём телефон или почту.
    }
  }
  if (sender.phone) return `tel:${sender.phone.replace(/[^\d+]/g, '')}`;
  return sender.email ? `mailto:${encodeURI(sender.email)}` : null;
}

export function qrSvg(data: string): string {
  const qr = qrcode(0, 'M');
  qr.addData(data);
  qr.make();
  const n = qr.getModuleCount();
  let path = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) path += `M${x} ${y}h1v1h-1z`;
  // Поле в 4 модуля вокруг: без него часть телефонов код не читает.
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-4 -4 ${n + 8} ${n + 8}" role="img" aria-label="QR" shape-rendering="crispEdges"><rect x="-4" y="-4" width="${n + 8}" height="${n + 8}" fill="#fff"/><path d="${path}" fill="#000"/></svg>`;
}

const STYLE = `@page{size:A5;margin:12mm}
*{box-sizing:border-box}
body{margin:0;padding:24px;font:16px/1.5 system-ui,-apple-system,'Segoe UI',sans-serif;color:#101826;background:#fff}
main{max-width:120mm;margin:0 auto}
h1{font-size:28px;line-height:1.2;margin:0 0 16px;border-bottom:4px solid #0f766e;padding-bottom:12px;overflow-wrap:anywhere}
p{white-space:pre-wrap;margin:0 0 20px}
footer{display:flex;gap:18px;align-items:center}
footer svg{width:38mm;height:38mm;flex:none}
footer p{margin:0;font-weight:600;overflow-wrap:anywhere}
@media print{body{padding:0}}`;

export function renderFlyer(text: { headline: string; body: string }, sender: Sender, lang: Lang): string {
  const target = qrTarget(sender);
  return htmlPage({
    lang,
    title: text.headline,
    style: STYLE,
    body: `<main>
<h1>${esc(text.headline)}</h1>
<p>${esc(text.body)}</p>
<footer>${target ? qrSvg(target) : ''}<p>${esc(signature(sender, lang))}</p></footer>
</main>`,
  });
}
