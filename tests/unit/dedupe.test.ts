import { describe, expect, it } from 'vitest';
import { dedupe, matchOsm } from '@/lib/leads/dedupe.ts';
import { contact, place } from './helpers.ts';

/** Сдвиг на север в метрах. */
const north = (meters: number) => 47.01 + meters / 111_320;
const osm = (patch: object) => place({ id: 'osm:n1', sources: ['OSM'], osmId: 'osm:n1', confidence: null, ...patch });

/** [название, категория, телефон, сайт] */
type Row = [string, string | null, (string | null)?, (string | null)?];
const record = (id: string, [name, category, phone, site]: Row, meters = 0) =>
  place({ id, name, category, lat: north(meters), phones: phone ? [contact(phone)] : [], websites: site ? [contact(site)] : [] });
const merged = (a: Row, b: Row, meters = 20) => dedupe([record('a', a), record('b', b, meters)]).length === 1;

describe('один бизнес', () => {
  it.each<[Row, Row]>([
    [['Kosma Kalina', 'bar', '+37300100009', 'kosmakalina.example'], ['Космая Калина Кишинев', 'gastropub']],
    [['NordAsig', 'insurance_agency', '+37300100038'], ['NordAsig', 'insurance_agency', '+37300100038', 'nordasig.example']],
    [['REDBIRD Barbershop', 'barber', '+37300100010'], ['Red Bird Haircut & Beard', 'hair_salon', '+37300100010']],
    [['Orbita Dance Studio', 'dance_studio', '+37300100035', 'mssg.me/orbita'], ['Orbita Dance Studio', 'dance_studio', '+37300100035']],
    [['Zummy', 'fast_food_restaurant', '+37300100023', 'bit.ly/x'], ['Zummy', 'fast_food_restaurant', '+37300100023']],
    [['Аптека «Мелиция»', 'pharmacy'], ['Farmacia Melicia SRL', 'pharmacy']],
    [['Norbank', 'bank_or_credit_union', null, 'norbank.example'], ['Norbank', 'bank_or_credit_union']],
    [['Ламинта', 'supermarket'], ['Laminta', 'grocery_store']],
    [['Toby’s Pizza', 'restaurant'], ['Tobys Pizza', 'pizza_restaurant']],
    [['S.R.L. „Mărgică”', null], ['Margica', 'dentist']],
    [['SKYFOX BarberShop', 'barber'], ['Sky Fox', 'barber']],
    [['3Nord Fațade', 'building_or_construction_service'], ['Fațade 3Nord', 'building_or_construction_service']],
    [['L’Orvan Studio', 'hair_salon'], ['Studio Lorvan', 'beauty_salon']],
    [['Vek Ferestre', 'windows_installation'], ['Vek Ferestre | Usi glisante', null]],
    [['Menuet restaurant', 'european_restaurant', '+37300100028'], ['Minuet Restaurant', 'restaurant']],
  ])('%j = %j', (a, b) => expect(merged(a, b)).toBe(true));
});

// Все пары из настоящих данных Кишинёва, которые прежнее правило склеивало ошибочно.
describe('разные бизнесы', () => {
  it.each<[Row, Row]>([
    [['Dental Maxima', 'dental_clinic', '+37300100011', 'dentmaxima.example'], ['World Outlet Maxima', null, '+37300100032']],
    [['Chisinau Hostel', 'hotel', '+37300100004', 'chisinau-hostel.example'], ['Chișinău Bistro', 'cafe', '+37300100015']],
    [['Chisinau Hostel', 'hotel'], ['NestStudio Chisinau', 'beauty_salon']],
    [['Mamut', 'shopping_mall', '+37300100003'], ['Spalatorie auto Mamut', 'car_wash', '+37300100025']],
    [['Mamut', 'shopping_mall'], ['Talpa Mamut', 'shoe_store']],
    [['Beauty Salon "Nord Impuls" Mamut', 'beauty_salon', '+37300100024', 'nordimpuls.example'], ['Playstation club Mamut', 'sport_league']],
    [['NAFTOM', 'gas_station', '+37300100022', 'naftom.example'], ['Romnaftol', 'gas_station']],
    [['NAFTOM', 'gas_station', null, 'naftom.example'], ['Peco 148 Naftom Moldova Petricani 86', 'professional_service']],
    [['Deal Cafe', 'turkish_restaurant', '+37300100033', 'dealcafe.example'], ['Deal Magazin', 'butcher_shop']],
    [['Fotolux Studio', 'professional_service', '+37300100006', 'fotolux.example'], ['Foto Studio LUMERs', 'event_photography_service', '+37300100020']],
    [['Yu Bar & Club', 'dance_club', '+37300100014'], ['Studio Club', 'dance_club', '+37300100026', '4sq.com/x']],
    [['Lapki ул. Богдан Воевод 2', 'pet_store', '+37300100036', 'lapki.example'], ['Bogdan Voievod 7', 'historic_site']],
    [['Brândușa', 'clothing_store', '+37300100037'], ['Ana Brandusa', 'commercial_industrial', '+37300100007', 'brandusa.example']],
    [['Bars Fitness', 'gym', '+37300100008', 'barsfitness.example'], ['Bax Fitness', 'gym', '+37300100002', 'baxfitness.example']],
    [['Optica Tundra', 'eyewear_store', '+37300100039', 'nordoptica.example'], ['Farmacia Tundra', 'pharmacy', '+37300100027']],
    [['Kinta', 'electronics_store', '+37300100041', 'kinta.example'], ['Kinta Café', 'cafe', '+37300100013', 'kinta.example']],
    [['Usx Blocul 6', 'college_university'], ['Blocul 5', 'college_university']],
    [['Hotel Cerbul', 'hotel', '+37300100001'], ['Stadionul Cerbul', 'soccer_stadium', '+37300100005']],
    [['Barbershop by VadiMar', 'barber', '+37300100017'], ['VadiMar', 'bakery', '+37300100029']],
    [['VadiMar Sushi', 'sushi_restaurant', '+37300100018', 'vadimarsushi.example'], ['VadiMar', 'bakery']],
    [['Prima Coffee', 'coffee_shop', '+37300100019'], ['Prima Contabil Grup SRL', 'financial_service', '+37300100016', 'primacontabil.example']],
    [['Redchem Moldova', null, '+37300100021', 'redchem.example'], ['Nor Tec Moldova', 'chemical_plant', '+37300100021', 'nor-tec.example']],
    [['Titan Clinic', 'plastic_and_reconstructive_surgery', '+37300100030'], ['Titan Dent', 'dental_clinic', '+37300100031']],
    [['MIRADA', 'jewelry_store', '+37300100012'], ['Miradis', 'jewelry_store']],
    [['Салон Аврора', 'beauty_salon'], ['Салон Ромашка', 'beauty_salon']],
    [['Laminta', 'supermarket'], ['Dulaminta', 'bakery']],
    [['ProVector Bank', 'bank_or_credit_union', null, 'provectorbank.example'], ['EuroVectorBank', 'bank_or_credit_union']],
    [['Oza', 'electronics_store', '+37300100034'], ['Service Centru OZA', 'it_service_and_computer_repair', '+37300100040', 'oza.example/ro/service']],
  ])('%j ≠ %j', (a, b) => expect(merged(a, b)).toBe(false));

  it('цепочка не растёт: третья запись не должна противоречить ни одной из склеенных', () => {
    const list = [
      record('a', ['Aurora', null, '+37322000001']),
      record('b', ['Aurora', 'beauty_salon']),
      record('c', ['Aurora', 'pharmacy'], 10),
    ];
    list[0].confidence = 1;
    list[1].confidence = 0.95;
    expect(dedupe(list).map((p) => p.id)).toEqual(['a', 'c']);
  });
  it('то же правило при сопоставлении с OSM: чужой сайт не переходит', () => {
    const result = matchOsm([record('a', ['Deal Magazin', 'butcher_shop'])], [osm({ name: 'Deal Cafe', category: 'cafe', websites: [contact('dealcafe.example')] })]);
    expect([result.matched, result.places[0].websites.length]).toEqual([0, 0]);
  });
});

describe('дубли и сопоставление', () => {
  it('близкие записи с похожим названием объединяются, контакты складываются', () => {
    const [merged, ...rest] = dedupe([
      place({ id: 'a', confidence: 0.7, phones: [contact('022 12-34-56')] }),
      place({ id: 'b', confidence: 0.9, name: 'Aurora salon', lat: north(30), phones: [contact('+373 22 123456')], websites: [contact('a.example')] }),
    ]);
    expect(rest).toHaveLength(0);
    expect([merged.id, merged.aliases, merged.phones.length, merged.websites.length]).toEqual(['b', ['a'], 1, 1]);
  });
  it('одинаковые названия далеко друг от друга остаются разными', () => {
    expect(dedupe([place({ id: 'a' }), place({ id: 'b', lat: north(500) })])).toHaveLength(2);
  });
  it('пара из OSM находится по кириллице и расстоянию и приносит сайт', () => {
    const result = matchOsm([place({ name: 'Farmacia Melicia' })], [osm({ name: 'Аптека Мелиция', lat: north(90), websites: [contact('melicia.example')] })]);
    expect([result.matched, result.added, result.places.length]).toEqual([1, 0, 1]);
    expect(result.places[0]).toMatchObject({ id: 'p1', osmId: 'osm:n1', sources: ['meta', 'OSM'] });
    expect(result.places[0].websites).toHaveLength(1);
  });
  it('тот же телефон позволяет совпасть чуть дальше', () => {
    const phones = [contact('+373 22 123456')];
    expect(matchOsm([place({ phones })], [osm({ lat: north(250), phones })]).matched).toBe(1);
  });
  it('без пары объект OSM добавляется сам', () => {
    expect(matchOsm([place()], [osm({ name: 'Совсем другое' })])).toMatchObject({ matched: 0, added: 1 });
  });
});
