// Черновик сайта одним HTML-файлом: его же показывает предпросмотр. Без скриптов и внешних запросов.
import type { Lang } from '../outreach/types.ts';
import { nameWords } from '../leads/names.ts';
import type { Lead } from '../types.ts';
import { normalizeUrl } from '../website/urls.ts';
import { esc, htmlPage } from './html.ts';
import { paletteFor, type Palette } from './palette.ts';
import type { SiteDraft } from './schema.ts';

const WORDS: Record<Lang, { concept: string; contacts: string; phone: string; email: string; social: string; address: string; suffix: string }> = {
  ru: { concept: 'Неофициальный концепт. Это пример оформления, а не сайт компании.', contacts: 'Контакты', phone: 'Телефон', email: 'Почта', social: 'Мы в сети', address: 'Адрес', suffix: 'концепт' },
  ro: { concept: 'Concept neoficial. Este un exemplu de design, nu site-ul companiei.', contacts: 'Contacte', phone: 'Telefon', email: 'E-mail', social: 'Pe rețele', address: 'Adresa', suffix: 'concept' },
  en: { concept: 'Unofficial concept. This is a design example, not the company website.', contacts: 'Contacts', phone: 'Phone', email: 'E-mail', social: 'Online', address: 'Address', suffix: 'concept' },
};

interface Link {
  href: string;
  text: string;
}

/** Только tel:, mailto: и https:. Всё, что так не записывается, в черновик не попадает. */
export function siteLinks(lead: Lead) {
  const phones: Link[] = lead.phones.flatMap(({ value }) => {
    const number = value.replace(/[^\d+]/g, '');
    return /^\+?\d{5,}$/.test(number) ? [{ href: `tel:${number}`, text: value }] : [];
  });
  const emails: Link[] = lead.emails.flatMap(({ value }) => (/^[^\s?&#<>"']+@[^\s?&#<>"']+\.[^\s?&#<>"']+$/.test(value) ? [{ href: `mailto:${value}`, text: value }] : []));
  const socials: Link[] = lead.socials.flatMap(({ value }) => {
    const url = normalizeUrl(value)?.replace(/^http:/, 'https:');
    return url?.startsWith('https://') ? [{ href: url, text: new URL(url).hostname.replace(/^www\./, '') }] : [];
  });
  return { phones, emails, socials };
}

const link = (l: Link, cls = '') => `<a${cls ? ` class="${cls}"` : ''} href="${esc(l.href)}" rel="noopener noreferrer">${esc(l.text)}</a>`;

function base(p: Palette): string {
  return `*{box-sizing:border-box}
html{scroll-behavior:smooth}
body{margin:0;background:${p.bg};color:${p.text};font:17px/1.6 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;overflow-wrap:anywhere}
h1,h2,h3,p,ul,ol,dl,dd{margin:0}
a{color:${p.accent}}
.concept{background:#111;color:#fff;font:600 13px/1.4 system-ui,sans-serif;text-align:center;padding:8px 14px}
.cta{display:inline-block;padding:13px 28px;border-radius:999px;background:${p.accent};color:${p.onAccent};font-weight:700;text-decoration:none}
dt{color:${p.muted};font-size:13px;text-transform:uppercase;letter-spacing:.06em}
dd{margin:0 0 14px}
dd a,dd span{display:block}
.pre{white-space:pre-wrap}`;
}

const STYLES: Record<SiteDraft['template'], (p: Palette) => string> = {
  // Спокойная колонка по центру, антиква, карточки.
  classic: (p) => `header{max-width:760px;margin:0 auto;padding:64px 20px 40px;text-align:center;border-bottom:1px solid ${p.line}}
h1,h2,h3{font-family:Georgia,'Times New Roman',serif;font-weight:500}
h1{font-size:clamp(32px,7vw,56px);line-height:1.1}
.sub{color:${p.muted};margin:14px 0 26px;font-size:19px}
main{max-width:920px;margin:0 auto;padding:40px 20px}
.about{max-width:640px;margin:0 auto 40px;text-align:center;font-size:19px}
.services{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:18px;padding:0;list-style:none}
.services li{background:${p.surface};border:1px solid ${p.line};border-top:4px solid ${p.accent};border-radius:6px;padding:22px}
.services p{color:${p.muted};margin-top:8px}
footer{max-width:760px;margin:0 auto;padding:32px 20px 56px;text-align:center;border-top:1px solid ${p.line}}
footer h2{margin-bottom:20px}`,

  // Две колонки: цветная панель слева, нумерованные разделы.
  split: (p) => `header{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,7fr);min-height:420px}
.panel{background:${p.accent};color:${p.onAccent};padding:48px 32px;display:flex;flex-direction:column;justify-content:flex-end}
h1{font-size:clamp(30px,5vw,54px);line-height:1.05;font-weight:800;letter-spacing:-.02em}
.intro{background:${p.surface};padding:48px 32px;display:flex;flex-direction:column;justify-content:center;gap:20px;align-items:flex-start}
.sub{font-size:22px;color:${p.muted}}
main{max-width:980px;margin:0 auto;padding:48px 24px}
.services{list-style:none;padding:0;margin-top:36px;counter-reset:n}
.services li{counter-increment:n;display:grid;grid-template-columns:80px minmax(0,1fr) minmax(0,1.4fr);gap:18px;padding:24px 0;border-top:2px solid ${p.text}}
.services li::before{content:'0' counter(n);font-size:34px;font-weight:800;color:${p.accent};line-height:1}
.services p{color:${p.muted}}
footer{background:${p.surface};border-top:1px solid ${p.line};padding:40px 24px}
footer>div{max-width:980px;margin:0 auto}
footer h2{margin-bottom:18px}
footer dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px 24px}
@media(max-width:640px){header{grid-template-columns:minmax(0,1fr);min-height:0}.panel{min-height:220px}.services li{grid-template-columns:56px minmax(0,1fr)}.services li p{grid-column:2}}`,

  // Тёмный первый экран во всю ширину, крупные буквы, полосы.
  bold: (p) => `header{background:${p.heroBg};color:${p.heroText};padding:88px 24px 72px}
header>div,footer>div,.wide{max-width:1040px;margin:0 auto}
h1{font-size:clamp(34px,10vw,96px);line-height:.98;text-transform:uppercase;font-weight:900;letter-spacing:-.02em}
.sub{font-size:22px;margin:22px 0 32px;border-left:6px solid ${p.heroText};padding-left:16px}
header .cta{background:${p.heroText};color:${p.heroBg};border-radius:4px;text-transform:uppercase}
.about{font-size:clamp(20px,3vw,28px);line-height:1.4;padding:56px 24px}
.services{list-style:none;padding:0}
.services li{padding:36px 24px;border-top:1px solid ${p.line}}
.services li:nth-child(odd){background:${p.surface}}
.services h3{font-size:28px;text-transform:uppercase;color:${p.accent}}
footer{background:${p.heroBg};color:${p.heroText};padding:56px 24px}
footer h2{font-size:32px;text-transform:uppercase;margin-bottom:24px}
footer dt{color:${p.heroText}}
footer a{color:${p.heroText};font-size:22px;font-weight:700}`,
};

export function renderSite(draft: SiteDraft, lead: Lead): string {
  const words = WORDS[draft.lang];
  const palette = paletteFor(lead.categoryGroup);
  const { phones, emails, socials } = siteLinks(lead);
  const address = [lead.address.street, lead.address.locality].filter(Boolean).join(', ');
  const primary = phones[0] ?? emails[0] ?? socials[0];
  const cta = primary ? `<a class="cta" href="${esc(primary.href)}" rel="noopener noreferrer">${esc(draft.cta)}</a>` : '';
  const sub = draft.subheadline ? `<p class="sub">${esc(draft.subheadline)}</p>` : '';
  const about = draft.about ? `<p class="about pre wide">${esc(draft.about)}</p>` : '';
  const services = draft.services.length
    ? `<ul class="services">${draft.services.map((s) => `<li><h3 class="wide">${esc(s.title)}</h3><p class="pre wide">${esc(s.text)}</p></li>`).join('')}</ul>`
    : '';
  const block = (title: string, items: string) => (items ? `<div><dt>${title}</dt><dd>${items}</dd></div>` : '');
  const contacts = `<h2>${words.contacts}</h2><dl>${[
    block(words.phone, phones.map((l) => link(l)).join('')),
    block(words.email, emails.map((l) => link(l)).join('')),
    block(words.social, socials.map((l) => link(l)).join('')),
    block(words.address, address ? `<span>${esc(address)}</span>` : ''),
  ].join('')}</dl>`;

  const headline = `<h1>${esc(draft.headline)}</h1>`;
  const header = {
    classic: `<header>${headline}${sub}${cta}</header>`,
    split: `<header><div class="panel">${headline}</div><div class="intro">${sub}${cta}</div></header>`,
    bold: `<header><div>${headline}${sub}${cta}</div></header>`,
  }[draft.template];

  return htmlPage({
    lang: draft.lang,
    title: `${draft.headline} (${words.suffix})`,
    style: `${base(palette)}\n${STYLES[draft.template](palette)}`,
    body: `<div class="concept">${words.concept}</div>\n${header}\n<main>${about}${services}</main>\n<footer><div>${contacts}</div></footer>`,
  });
}

export const siteFileName = (name: string) => `concept-${nameWords(name).join('-').replace(/[^a-z0-9-]/g, '').slice(0, 60) || 'site'}.html`;
