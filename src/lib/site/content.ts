// Черновик по шаблону: заготовки разделов, которые владелец заполнит сам. Никаких выдуманных фактов.
import { quoted } from '../outreach/templates.ts';
import type { Lang } from '../outreach/types.ts';
import type { Lead } from '../types.ts';
import type { SiteContent, SiteDraft, SiteTemplate } from './schema.ts';

type Section = 'work' | 'menu' | 'rooms' | 'goods' | 'book' | 'visit';

const SECTIONS: Record<Lang, Record<Section, [string, string]>> = {
  ru: {
    work: ['Что мы делаем', 'Здесь будет список ваших услуг с короткими пояснениями.'],
    menu: ['Меню', 'Здесь будут ваши блюда и напитки.'],
    rooms: ['Где остановиться', 'Здесь будет описание мест для проживания и фотографии.'],
    goods: ['Что у нас есть', 'Здесь будут основные товары и фотографии.'],
    book: ['Как записаться', 'Позвоните или напишите нам, чтобы договориться.'],
    visit: ['Как нас найти', 'Здесь будут часы работы и подсказки, как добраться.'],
  },
  ro: {
    work: ['Ce facem', 'Aici va fi lista serviciilor dumneavoastră cu scurte explicații.'],
    menu: ['Meniu', 'Aici vor fi preparatele și băuturile.'],
    rooms: ['Cazare', 'Aici va fi descrierea locurilor de cazare și fotografii.'],
    goods: ['Ce găsiți la noi', 'Aici vor fi produsele principale și fotografii.'],
    book: ['Cum vă programați', 'Sunați sau scrieți-ne pentru a stabili detaliile.'],
    visit: ['Cum ne găsiți', 'Aici vor fi programul de lucru și indicații.'],
  },
  en: {
    work: ['What we do', 'Your services with short explanations will go here.'],
    menu: ['Menu', 'Your dishes and drinks will go here.'],
    rooms: ['Where to stay', 'A description of the accommodation and photos will go here.'],
    goods: ['What you will find', 'Your main products and photos will go here.'],
    book: ['How to book', 'Call or message us to arrange the details.'],
    visit: ['How to find us', 'Opening hours and directions will go here.'],
  },
};

const BY_GROUP: Record<string, Section[]> = {
  food_and_drink: ['menu', 'book', 'visit'],
  lodging: ['rooms', 'book', 'visit'],
  shopping: ['goods', 'book', 'visit'],
};

const WORDS: Record<Lang, { about: (name: string) => string; cta: string }> = {
  ru: { about: (name) => `Здесь будет короткий рассказ о ${quoted(name, 'ru')}: чем вы занимаетесь и что важно знать клиенту.`, cta: 'Связаться' },
  ro: { about: (name) => `Aici va fi o scurtă prezentare ${quoted(name, 'ro')}: cu ce vă ocupați și ce trebuie să știe clientul.`, cta: 'Contactați-ne' },
  en: { about: (name) => `A short story about ${name} will go here: what you do and what a client should know.`, cta: 'Contact us' },
};

export function templateContent(lead: Lead, lang: Lang): SiteContent {
  const sections = BY_GROUP[lead.categoryGroup ?? ''] ?? (['work', 'book', 'visit'] as Section[]);
  return {
    headline: lead.name.slice(0, 90),
    subheadline: (lead.address.locality ?? '').slice(0, 200),
    about: WORDS[lang].about(lead.name).slice(0, 900),
    services: sections.map((id) => ({ title: SECTIONS[lang][id][0], text: SECTIONS[lang][id][1] })),
    cta: WORDS[lang].cta,
  };
}

const DEFAULT_TEMPLATE: Record<string, SiteTemplate> = { food_and_drink: 'bold', lifestyle_services: 'split', travel_and_transportation: 'bold' };

export function templateDraft(lead: Lead, lang: Lang, template = DEFAULT_TEMPLATE[lead.categoryGroup ?? ''] ?? 'classic'): SiteDraft {
  return { ...templateContent(lead, lang), template, lang, source: 'template' };
}
