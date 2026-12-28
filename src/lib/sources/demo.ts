// Демо-режим: выдуманные бизнесы на карте Кишинёва. Совпадения с настоящими случайны:
// телефоны с несуществующим кодом +373 00, домены .example, ссылки в интерфейсе не открываются.
import { bboxAreaKm2 } from '../geo.ts';
import { dedupe } from '../leads/dedupe.ts';
import { evaluateAll, type History } from '../leads/evaluate.ts';
import type { Area, BBox, Contact, Place, SearchSnapshot, WebsiteCheck } from '../types.ts';

export const DEMO_AREAS: (Area & { keywords: string[] })[] = [
  area('demo/city', 'Кишинёв, Молдова (демо)', [28.77, 46.965, 28.905, 47.065], ['кишинев', 'кишинэу', 'chisinau', 'chișinău', 'молдова']),
  area('demo/center', 'Центр, Кишинёв (демо)', [28.815, 47.005, 28.855, 47.035], ['центр', 'centru']),
  area('demo/botanica', 'Ботаника, Кишинёв (демо)', [28.835, 46.965, 28.905, 47.005], ['ботаника', 'botanica']),
  area('demo/buiucani', 'Буюканы, Кишинёв (демо)', [28.77, 47.005, 28.815, 47.05], ['буюканы', 'buiucani']),
  area('demo/riscani', 'Рышкановка, Кишинёв (демо)', [28.835, 47.035, 28.89, 47.065], ['рышкановка', 'riscani', 'râșcani']),
];

function area(id: string, name: string, bbox: BBox, keywords: string[]) {
  return { id, name, kind: 'demo', bbox, geometry: null, keywords };
}

export function demoGeocode(query: string): Area[] {
  const text = query.toLowerCase().replace(/ё/g, 'е').trim();
  const words = text.split(/[^\p{L}]+/u).filter((w) => w.length > 2);
  const found = DEMO_AREAS.filter((a) => a.keywords.some((k) => words.some((w) => k.startsWith(w))));
  // «Ботаника, Кишинёв» — это район, а не весь город.
  const districts = found.filter((a) => a.id !== 'demo/city');
  return (districts.length ? districts : found).map(({ keywords: _keywords, ...rest }) => (void _keywords, rest));
}

type Kind = 'social' | 'site' | 'broken' | 'likely' | 'unknown' | 'platform';

// [название, категория, группа, вид записи]
const ROWS: [string, string, string, Kind][] = [
  ['Салон «Лунная прядь»', 'beauty_salon', 'lifestyle_services', 'social'],
  ['Барбершоп «Три расчёски»', 'barber', 'lifestyle_services', 'likely'],
  ['Studio Migdală', 'nail_salon', 'lifestyle_services', 'social'],
  ['Парикмахерская «Вихор»', 'hair_salon', 'lifestyle_services', 'unknown'],
  ['Spa Izvor Lin', 'spa', 'lifestyle_services', 'platform'],
  ['Косметология «Перламутр»', 'medical_spa', 'lifestyle_services', 'site'],
  ['Тату-мастерская «Синяя линия»', 'tattoo_and_piercing', 'lifestyle_services', 'social'],
  ['Zâmbet Verde Dental', 'dental_clinic', 'health_care', 'likely'],
  ['Стоматология «Белый кит»', 'dental_clinic', 'health_care', 'broken'],
  ['Clinica Pana de Păun', 'outpatient_care_facility', 'health_care', 'site'],
  ['Ветклиника «Мягкая лапа»', 'veterinarian', 'health_care', 'social'],
  ['Аптека «Зверобойный луг»', 'pharmacy', 'health_care', 'unknown'],
  ['Автосервис «Гаечный ключик»', 'automotive_repair', 'travel_and_transportation', 'likely'],
  ['Шиномонтаж «Круглый год»', 'tire_dealer_and_repair', 'travel_and_transportation', 'unknown'],
  ['Auto Fulger Service', 'automotive_repair', 'travel_and_transportation', 'social'],
  ['Автомойка «Пена дней»', 'car_wash', 'travel_and_transportation', 'likely'],
  ['Детейлинг «Зеркало»', 'auto_detailing', 'travel_and_transportation', 'platform'],
  ['Прокат авто «Жёлтый жук»', 'car_rental_service', 'travel_and_transportation', 'site'],
  ['Гостевой дом «Ореховый двор»', 'private_lodging', 'lodging', 'platform'],
  ['Hotel Cocorul Albastru', 'hotel', 'lodging', 'broken'],
  ['Хостел «Ночной трамвай»', 'hostel', 'lodging', 'social'],
  ['Кафе «Тёплый подоконник»', 'cafe', 'food_and_drink', 'social'],
  ['Cafeneaua La Cireșar', 'coffee_shop', 'food_and_drink', 'social'],
  ['Пекарня «Хрустящий угол»', 'bakery', 'food_and_drink', 'likely'],
  ['Ресторан «Старый абрикос»', 'restaurant', 'food_and_drink', 'site'],
  ['Pizzeria Luna Rotundă', 'pizza_restaurant', 'food_and_drink', 'platform'],
  ['Суши «Тихий прилив»', 'sushi_restaurant', 'food_and_drink', 'social'],
  ['Столовая «Полная тарелка»', 'cafeteria', 'food_and_drink', 'unknown'],
  ['Бар «Медный чайник»', 'bar', 'food_and_drink', 'social'],
  ['Кондитерская «Сахарный кот»', 'dessert_shop', 'food_and_drink', 'likely'],
  ['Мебель «Дубовый лист»', 'furniture_store', 'shopping', 'likely'],
  ['Florăria Bujorel', 'flowers_and_gifts_store', 'shopping', 'social'],
  ['Магазин тканей «Нить»', 'fabric_store', 'shopping', 'unknown'],
  ['Зоомагазин «Хвост трубой»', 'pet_store', 'shopping', 'social'],
  ['Обувная лавка «Каблучок»', 'shoe_store', 'shopping', 'unknown'],
  ['Стройдвор «Кирпичик»', 'building_supply_store', 'shopping', 'broken'],
  ['Оптика «Ясный взгляд»', 'eyewear_store', 'shopping', 'site'],
  ['Книжный «Закладка»', 'bookstore', 'shopping', 'platform'],
  ['Одежда «Льняное поле»', 'clothing_store', 'shopping', 'social'],
  ['Ремонт квартир «Ровная стена»', 'building_or_construction_service', 'services_and_business', 'likely'],
  ['Окна «Светлый проём»', 'windows_installation', 'services_and_business', 'unknown'],
  ['Кондиционеры «Северный ветер»', 'hvac_service', 'services_and_business', 'social'],
  ['Дизайн-студия «Мята и графит»', 'interior_design', 'services_and_business', 'site'],
  ['Юрбюро «Весы и перо»', 'legal_service', 'services_and_business', 'unknown'],
  ['Бухгалтерия «Счётная палочка»', 'accountant', 'services_and_business', 'likely'],
  ['Типография «Оттиск 9»', 'printing_service', 'services_and_business', 'broken'],
  ['Фотостудия «Мягкий свет»', 'event_photography_service', 'services_and_business', 'social'],
  ['Ателье «Ровный шов»', 'sewing_and_alterations', 'lifestyle_services', 'likely'],
  ['Химчистка «Белое облако»', 'dry_cleaning', 'lifestyle_services', 'unknown'],
  ['Фитнес «Пятый этаж»', 'gym', 'sports_and_recreation', 'social'],
  ['Йога «Тихая река»', 'yoga_studio', 'sports_and_recreation', 'platform'],
  ['Школа танцев «Каблук и бубен»', 'dance_studio', 'sports_and_recreation', 'social'],
  ['Автошкола «Зелёный сигнал»', 'driving_school', 'education', 'site'],
  ['Языковые курсы «Полиглотик»', 'language_school', 'education', 'social'],
  ['Турагентство «Компас с ракушкой»', 'travel_agent', 'travel_and_transportation', 'broken'],
  // Скрытые по умолчанию: госучреждение, парк и сеть из трёх точек.
  ['Примэрия сектора (выдуманная)', 'government_office', 'community_and_government', 'unknown'],
  ['Сквер Жёлтых Скамеек', 'park', 'cultural_and_historic', 'unknown'],
  ['Минимаркет «Корзинка-Ромашка»', 'convenience_store', 'shopping', 'social'],
  ['Минимаркет «Корзинка-Ромашка»', 'convenience_store', 'shopping', 'social'],
  ['Минимаркет «Корзинка-Ромашка»', 'convenience_store', 'shopping', 'social'],
];

const STREETS = ['ул. Тополиная', 'str. Teiului', 'ул. Каштановая', 'str. Izvoarelor', 'ул. Вишнёвая', 'str. Florilor'];

export const DEMO_PLACES: Place[] = ROWS.map(([name, category, group, kind], i) => {
  const contact = (value: string): Contact => ({ value, source: 'demo' });
  const n = String(i + 1).padStart(2, '0');
  const slug = `demo-${n}`;
  // Ровная, но не регулярная раскладка по городу (низкодискрепантная последовательность).
  const lon = 28.782 + ((i * 0.618034 + 0.13) % 1) * 0.11;
  const lat = 46.974 + ((i * 0.754877 + 0.41) % 1) * 0.082;
  return {
    id: slug,
    aliases: [],
    name,
    altNames: [],
    lat,
    lon,
    category,
    basicCategory: category,
    categoryGroup: group,
    address: { street: `${STREETS[i % STREETS.length]}, ${(i * 7) % 90 + 1}`, locality: 'Кишинёв', region: null, postcode: null, country: 'MD' },
    phones: i % 7 === 3 ? [] : [contact(`+373 00 000 0${n}`)],
    emails:
      i % 3 === 0
        ? [contact(`${slug}@example.com`)]
        : kind === 'site'
          ? [contact(`office.${slug}@example.com`)]
          : [],
    websites:
      kind === 'site' || kind === 'broken'
        ? [contact(`https://${slug}.example/`)]
        : kind === 'platform'
          ? [contact(`https://taplink.cc/${slug}`)]
          : [],
    socials: kind === 'social' || (kind === 'broken' && i % 2 === 0) ? [contact(`https://instagram.com/_${slug.replace('-', '_')}_fiction`)] : [],
    brand: null,
    confidence: 0.62 + ((i * 37) % 38) / 100,
    operatingStatus: null,
    sources: ['demo'],
    osmId: kind === 'likely' ? `demo-osm-${n}` : null,
  };
});

export const DEMO_HISTORY_CHECKS: Map<string, WebsiteCheck[]> = new Map(
  DEMO_PLACES.filter((p) => p.websites.length).map((p) => {
    const url = p.websites[0].value;
    const broken = ROWS[Number(p.id.slice(5)) - 1][3] === 'broken';
    const check = (day: string): WebsiteCheck => ({ url, outcome: broken ? 'dns_fail' : 'ok', detail: null, at: `2026-12-${day}T10:00:00.000Z` });
    return [p.id, broken ? [check('18'), check('20')] : [check('20')]];
  }),
);

export function demoSearch(searchArea: Area): SearchSnapshot {
  const [w, s, e, n] = searchArea.bbox;
  const history: History = { checks: DEMO_HISTORY_CHECKS, marks: new Map() };
  const inside = DEMO_PLACES.filter((p) => p.lon >= w && p.lon <= e && p.lat >= s && p.lat <= n);
  // Три точки выдуманной сети стоят далеко друг от друга и дублями не считаются.
  const leads = evaluateAll(dedupe(inside), history);
  return {
    id: `demo-${Math.round(bboxAreaKm2(searchArea.bbox))}-${searchArea.id}`,
    phase: 'done',
    area: searchArea,
    startedAt: new Date().toISOString(),
    elapsedMs: 0,
    version: 1,
    total: leads.length,
    release: null,
    fetchedAt: null,
    fromCache: false,
    osm: { state: 'skipped', reason: 'off' },
    error: null,
    leads,
  };
}
