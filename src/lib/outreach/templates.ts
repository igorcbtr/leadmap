// Тексты без ИИ. Ничего не обещают и не утверждают, что сайта у бизнеса нет: мы его только не нашли.
import type { Lead, SiteStatus } from '../types.ts';
import type { Lang, OutreachText, Sender, TextKind } from './types.ts';

/** Название в кавычках. Свои кавычки внутри него заменяются на кавычки второго уровня. */
export function quoted(name: string, lang: 'ru' | 'ro'): string {
  return lang === 'ru' ? `«${name.replaceAll('«', '„').replaceAll('»', '“')}»` : `„${name.replaceAll('„', '«').replace(/[”“]/g, '»')}”`;
}

type Found = 'none' | 'broken' | 'has';
const found = (status: SiteStatus): Found => (status === 'HAS_SITE' ? 'has' : status === 'SITE_BROKEN' ? 'broken' : 'none');

interface Words {
  contactsMissing: string;
  found: Record<Found, string>;
  texts: Record<TextKind, (v: { name: string; found: string; me: string; signature: string }) => { headline: string; body: string }>;
}

const WORDS: Record<Lang, Words> = {
  ru: {
    contactsMissing: '[ваши контакты]',
    found: {
      none: 'не нашёл отдельного сайта',
      broken: 'не смог открыть ваш сайт',
      has: 'посмотрел ваш сайт и увидел, что в нём можно улучшить',
    },
    texts: {
      message: ({ name, found, me, signature }) => ({
        headline: `Сайт для ${quoted(name, 'ru')}`,
        body: `Здравствуйте!\n\n${me}Я делаю сайты. Искал ${quoted(name, 'ru')} в интернете и ${found}. Могу показать черновик того, как такая страница могла бы выглядеть: это бесплатно и ни к чему не обязывает.\n\nЕсли вам это интересно, ответьте на это сообщение. Если нет, напишите, и я больше не побеспокою.\n\n${signature}`,
      }),
      reply: ({ name, signature }) => ({
        headline: `Ответ по сайту для ${quoted(name, 'ru')}`,
        body: `Здравствуйте! Спасибо, что ответили.\n\nЧтобы предложить подходящий вариант, расскажите, пожалуйста:\n1. Что посетитель должен сделать на сайте: позвонить, записаться, посмотреть услуги?\n2. Какие услуги или товары показать в первую очередь?\n3. Есть ли у вас логотип и фотографии?\n4. Когда вам было бы удобно коротко это обсудить?\n\nПосле этого я напишу, что можно сделать, за какой срок и сколько это стоит.\n\n${signature}`,
      }),
      visit: ({ name, found, me }) => ({
        headline: `Визит в ${quoted(name, 'ru')}`,
        body: `1. Поздороваться: «Здравствуйте! ${me}Я делаю сайты. Найдётся две минуты? Если сейчас неудобно, зайду в другой раз».\n2. Объяснить: «Я искал вас в интернете и ${found}».\n3. Спросить: «Как клиенты вас обычно находят? Что они чаще всего спрашивают по телефону?»\n4. Показать черновик на телефоне: «Это только пример, неофициальный. Всё можно поменять».\n5. Договориться о следующем шаге: когда позвонить и кому. Записать это в приложение.\n6. Если отказ: поблагодарить, не настаивать, отметить «Отказ» или «Не связываться».`,
      }),
      flyer: ({ name }) => ({
        headline: `Сайт для ${quoted(name, 'ru')}`,
        body: `Одна страница, где клиенты найдут главное:\n• чем вы занимаетесь;\n• как позвонить и записаться;\n• где вы находитесь.\n\nПокажу черновик бесплатно, без обязательств.`,
      }),
    },
  },
  ro: {
    contactsMissing: '[contactele dumneavoastră]',
    found: {
      none: 'nu am găsit un site separat',
      broken: 'nu am reușit să deschid site-ul dumneavoastră',
      has: 'm-am uitat la site-ul dumneavoastră și am văzut ce se poate îmbunătăți',
    },
    texts: {
      message: ({ name, found, me, signature }) => ({
        headline: `Un site pentru ${quoted(name, 'ro')}`,
        body: `Bună ziua!\n\n${me}Creez site-uri. Am căutat ${quoted(name, 'ro')} pe internet și ${found}. Vă pot arăta o schiță a felului în care ar putea arăta o astfel de pagină: gratuit și fără nicio obligație.\n\nDacă vă interesează, răspundeți la acest mesaj. Dacă nu, scrieți-mi și nu vă mai deranjez.\n\n${signature}`,
      }),
      reply: ({ name, signature }) => ({
        headline: `Răspuns despre site-ul pentru ${quoted(name, 'ro')}`,
        body: `Bună ziua! Vă mulțumesc pentru răspuns.\n\nCa să vă propun o variantă potrivită, spuneți-mi, vă rog:\n1. Ce ar trebui să facă vizitatorul pe site: să sune, să se programeze, să vadă serviciile?\n2. Ce servicii sau produse să arătăm mai întâi?\n3. Aveți un logo și fotografii?\n4. Când v-ar fi comod să discutăm pe scurt?\n\nDupă aceea vă scriu ce se poate face, în cât timp și cât costă.\n\n${signature}`,
      }),
      visit: ({ name, found, me }) => ({
        headline: `Vizită la ${quoted(name, 'ro')}`,
        body: `1. Salutul: „Bună ziua! ${me}Creez site-uri. Aveți două minute? Dacă acum nu e momentul, revin altă dată.”\n2. Explicația: „V-am căutat pe internet și ${found}.”\n3. Întrebarea: „Cum vă găsesc de obicei clienții? Ce vă întreabă cel mai des la telefon?”\n4. Arătați schița pe telefon: „E doar un exemplu, neoficial. Totul se poate schimba.”\n5. Stabiliți pasul următor: când să sunați și pe cine. Notați în aplicație.\n6. La refuz: mulțumiți, nu insistați, notați refuzul.`,
      }),
      flyer: ({ name }) => ({
        headline: `Un site pentru ${quoted(name, 'ro')}`,
        body: `O singură pagină unde clienții găsesc esențialul:\n• cu ce vă ocupați;\n• cum să sune și să se programeze;\n• unde vă aflați.\n\nVă arăt o schiță gratuit, fără obligații.`,
      }),
    },
  },
  en: {
    contactsMissing: '[your contacts]',
    found: {
      none: 'could not find a separate website',
      broken: 'could not open your website',
      has: 'looked at your website and noticed what could be improved',
    },
    texts: {
      message: ({ name, found, me, signature }) => ({
        headline: `A website for ${name}`,
        body: `Hello!\n\n${me}I build websites. I looked for ${name} online and ${found}. I can show you a draft of what such a page could look like: free of charge and with no obligation.\n\nIf you are interested, just reply to this message. If not, tell me and I will not bother you again.\n\n${signature}`,
      }),
      reply: ({ name, signature }) => ({
        headline: `About a website for ${name}`,
        body: `Hello, thank you for getting back to me.\n\nTo suggest something that fits, could you tell me:\n1. What should a visitor do on the site: call, book, browse services?\n2. Which services or products should come first?\n3. Do you have a logo and photos?\n4. When would be a good time for a short talk?\n\nAfter that I will write what can be done, how long it takes and what it costs.\n\n${signature}`,
      }),
      visit: ({ name, found, me }) => ({
        headline: `Visit to ${name}`,
        body: `1. Greet: "Hello! ${me}I build websites. Do you have two minutes? If now is a bad time, I can come back."\n2. Explain: "I looked for you online and ${found}."\n3. Ask: "How do clients usually find you? What do they ask most often on the phone?"\n4. Show the draft on your phone: "This is only an unofficial example. Everything can be changed."\n5. Agree on the next step: when to call and whom. Write it down in the app.\n6. If they say no: thank them, do not push, mark the refusal.`,
      }),
      flyer: ({ name }) => ({
        headline: `A website for ${name}`,
        body: `One page where clients find what matters:\n• what you do;\n• how to call and book;\n• where you are.\n\nI will show you a draft for free, with no obligation.`,
      }),
    },
  },
};

const INTRO: Record<Lang, (name: string) => string> = {
  ru: (name) => `Меня зовут ${name}. `,
  ro: (name) => `Mă numesc ${name}. `,
  en: (name) => `My name is ${name}. `,
};

export const signature = (sender: Sender, lang: Lang) =>
  [sender.name, sender.phone, sender.email, sender.link].filter(Boolean).join('\n') || WORDS[lang].contactsMissing;

export function templateText(lead: Lead, kind: TextKind, lang: Lang, sender: Sender): OutreachText {
  const words = WORDS[lang];
  const text = words.texts[kind]({
    name: lead.name,
    found: words.found[found(lead.status)],
    me: sender.name ? INTRO[lang](sender.name) : '',
    signature: signature(sender, lang),
  });
  return { ...text, source: 'template' };
}

/** Язык по стране записи: пользователь может выбрать другой. */
export function defaultLang(country: string | null): Lang {
  const code = country?.toUpperCase() ?? '';
  if (code === 'MD' || code === 'RO') return 'ro';
  return ['RU', 'BY', 'KZ', 'UA', 'KG', ''].includes(code) ? 'ru' : 'en';
}
