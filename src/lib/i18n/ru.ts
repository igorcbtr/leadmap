// Все строки интерфейса. Для английской версии достаточно добавить словарь того же вида (тип Dictionary).
import type { Evidence, HiddenReason, ManualMark, SiteStatus } from '../types.ts';

const date = (iso?: string) => (iso ? new Date(iso).toLocaleDateString('ru-RU') : '');

export function plural(n: number, one: string, few: string, many: string): string {
  const d = n % 10;
  const h = n % 100;
  return d === 1 && h !== 11 ? one : d >= 2 && d <= 4 && (h < 12 || h > 14) ? few : many;
}

export const businesses = (n: number) =>
  `${n.toLocaleString('ru-RU')} ${plural(n, 'бизнес', 'бизнеса', 'бизнесов')}`;

const p = (e: Evidence, key: string) => String(e.params?.[key] ?? '');

const EVIDENCE: Record<string, (e: Evidence) => string> = {
  manualNoSite: (e) => `Вы отметили ${date(e.at)}: сайта нет.`,
  manualHasSite: (e) => `Вы отметили ${date(e.at)}: сайт есть${p(e, 'url') ? ` (${p(e, 'url')})` : ''}.`,
  siteListed: (e) => `Указан сайт ${p(e, 'host')}${p(e, 'source') ? ` (источник: ${p(e, 'source')})` : ''}.`,
  check_alive: (e) => `${p(e, 'host')} отвечает, проверено ${date(e.at)}.`,
  check_broken: (e) => `${p(e, 'host')} не открылся в двух проверках с разницей не меньше суток, последняя ${date(e.at)}.`,
  check_failed_once: (e) =>
    `${p(e, 'host')} не открылся ${date(e.at)}. Чтобы считать сайт нерабочим, проверьте ещё раз не раньше чем через сутки.`,
  check_unverified: (e) => `${p(e, 'host')} не удалось проверить ${date(e.at)}. Это не значит, что сайта нет.`,
  emailSiteAlive: (e) => `На домене почты ${p(e, 'host')} работает сайт, проверено ${date(e.at)}.`,
  emailSiteDead: (e) => `На домене почты ${p(e, 'host')} сайт не открылся (${date(e.at)}).`,
  emailSiteUnverified: (e) => `Домен почты ${p(e, 'host')} не удалось проверить (${date(e.at)}).`,
  emailDomain: (e) => `Почта на своём домене ${p(e, 'host')}: возможно, там есть сайт. Нажмите «Проверить сайт».`,
  nameSiteAlive: (e) => `По домену из названия ${p(e, 'host')} работает сайт, проверено ${date(e.at)}.`,
  nameSiteDead: (e) => `Домен из названия ${p(e, 'host')}: сайт не открылся (${date(e.at)}).`,
  nameSiteUnverified: (e) => `Домен из названия ${p(e, 'host')} не удалось проверить (${date(e.at)}).`,
  nameDomain: (e) => `В названии есть домен ${p(e, 'host')}: возможно, там есть сайт. Нажмите «Проверить сайт».`,
  onlySocial: (e) => `Своего сайта не найдено, есть только страницы: ${p(e, 'hosts')}.`,
  noSiteField: () => 'В данных источника сайт не указан.',
  osmNoSite: () => 'В OpenStreetMap у этого бизнеса сайт тоже не указан.',
  osmOnly: () => 'Бизнес есть только в OpenStreetMap: этого мало, чтобы судить о сайте.',
  osmNotMatched: () => 'Пара в OpenStreetMap не найдена, перепроверить не с чем.',
};

export const ru = {
  appName: 'LeadMap',
  tagline: 'Бизнесы, у которых не найден сайт',
  demoBadge: 'Демо: все бизнесы выдуманы',
  search: {
    label: 'Город, район или адрес',
    placeholder: 'Например: Кишинёв, Ботаника или ул. Пушкина 22',
    demoPlaceholder: 'Демо: Кишинёв, Центр, Ботаника…',
    submit: 'Найти',
    searching: 'Ищу место…',
    choose: 'Найдено несколько мест. Какое нужно?',
    nothing: 'Такое место не найдено. Уточните название или добавьте страну.',
    thisArea: 'Искать в этой области',
    mapArea: 'Область на карте',
    attribution: 'Поиск мест: Nominatim, данные OpenStreetMap',
  },
  phase: {
    queued: 'В очереди: идёт другой поиск…',
    overture: 'Загружаю бизнесы из Overture Maps. Обычно 15–60 секунд…',
    osm: 'Сверяю с OpenStreetMap. Список уже можно смотреть…',
    cancel: 'Отменить',
    cancelled: 'Поиск отменён.',
    seconds: (n: number) => `${n} с`,
  },
  results: {
    title: 'Результаты',
    shown: (shown: number, total: number) => `Показано ${shown.toLocaleString('ru-RU')} из ${total.toLocaleString('ru-RU')}`,
    start: 'Введите город, район или адрес либо подвиньте карту и нажмите «Искать в этой области».',
    emptyArea: 'В этой области бизнесы не нашлись. Попробуйте область побольше.',
    emptyFilter: 'Под фильтры ничего не подходит.',
    reset: 'Сбросить фильтры',
    fromCache: (when: string) => `Из кэша от ${when}`,
    fetched: (when: string) => `Загружено ${when}`,
    release: (release: string) => `выпуск Overture ${release}`,
    refresh: 'Обновить',
    checkVisible: (n: number) => `Проверить сайты по списку (${n})`,
    checking: 'Проверяю сайты…',
    checked: (n: number) => (n ? `Проверено: ${businesses(n)}.` : 'Проверять нечего.'),
    osmOk: (matched: number, added: number) =>
      `OpenStreetMap: совпало ${matched.toLocaleString('ru-RU')}, добавлено ${added.toLocaleString('ru-RU')}.`,
    osmPartial: (reason: string) => `Сверка с OpenStreetMap неполная: ${reason}`,
    osmFailed: (reason: string) => `Без сверки с OpenStreetMap: ${reason}`,
    listView: 'Список',
    mapView: 'Карта',
  },
  filters: {
    title: 'Фильтры',
    status: 'Статус сайта',
    group: 'Вид деятельности',
    anyGroup: 'Все виды',
    phone: 'Есть телефон',
    email: 'Есть почта',
    minScore: 'Минимальный балл',
    text: 'Поиск по названию и адресу',
    showHidden: 'Показать скрытые',
  },
  status: {
    CONFIRMED_NO_SITE: 'Сайта нет (проверено вами)',
    LIKELY_NO_SITE: 'Вероятно, сайта нет',
    SITE_BROKEN: 'Сайт не работает',
    SOCIAL_ONLY: 'Только соцсети',
    UNKNOWN: 'Сайт не найден',
    HAS_SITE: 'Есть сайт',
  } satisfies Record<SiteStatus, string>,
  hidden: {
    government: 'Госучреждения и вузы',
    nonbusiness: 'Не бизнес (парки, церкви…)',
    chain: 'Сети',
    closed: 'Закрытые',
  } satisfies Record<HiddenReason, string>,
  marks: {
    no_site: 'Сайта нет',
    has_site: 'Сайт есть',
    closed: 'Закрыто',
  } satisfies Record<ManualMark, string>,
  card: {
    close: 'Закрыть карточку',
    score: 'Оценка',
    scoreOf: (n: number) => `${n} из 100`,
    why: 'Почему такой статус',
    scoreWhy: 'Из чего складывается оценка',
    phone: 'Телефон',
    email: 'Почта',
    website: 'Сайт',
    social: 'Соцсети и площадки',
    address: 'Адрес',
    category: 'Вид деятельности',
    none: 'не найдено',
    source: (s: string) => `источник: ${s}`,
    sources: 'Источники записи',
    google: 'Открыть в Google Картах',
    check: 'Проверить сайт',
    checking: 'Проверяю…',
    nothingToCheck: 'Проверять нечего: нет ни сайта, ни своего домена почты.',
    manual: 'Проверили сами? Отметьте итог',
    siteUrl: 'Адрес найденного сайта (необязательно)',
    clearMark: 'Снять отметку',
    fakeLink: 'В демо ссылки вымышленные и не открываются.',
    law: 'Подсказка, а не юридическая консультация: в ряде стран, в том числе в Молдове, рекламные письма и звонки требуют согласия получателя.',
  },
  score: {
    status_CONFIRMED_NO_SITE: 'Сайта точно нет',
    status_LIKELY_NO_SITE: 'Вероятно, сайта нет',
    status_SITE_BROKEN: 'Сайт не работает',
    status_SOCIAL_ONLY: 'Только соцсети',
    status_UNKNOWN: 'Сайт не найден',
    status_HAS_SITE: 'Сайт есть',
    phone: 'Есть телефон',
    email: 'Есть почта',
    social: 'Есть соцсети',
    categoryHigh: 'Сфере особенно нужен сайт',
    categoryMedium: 'Сфере полезен сайт',
    confidenceHigh: 'Запись надёжная',
    confidenceMedium: 'Запись довольно надёжная',
    chain: 'Похоже на сеть',
    government: 'Госучреждение',
    nonbusiness: 'Не бизнес',
    closed: 'Закрыто',
  } as Record<string, string>,
  map: {
    label: 'Карта бизнесов',
    unavailable: 'Карта недоступна в этом браузере. Список работает.',
  },
  theme: { toDark: 'Тёмная тема', toLight: 'Светлая тема' },
  auth: {
    logout: 'Выйти',
    loginTitle: 'Вход',
    setupTitle: 'Придумайте пароль',
    setupHint: 'Он хранится только на этом компьютере в виде хэша. Не короче 8 знаков.',
    password: 'Пароль',
    repeat: 'Пароль ещё раз',
    enter: 'Войти',
    create: 'Сохранить и войти',
    mismatch: 'Пароли не совпадают.',
    short: 'Пароль должен быть не короче 8 знаков.',
    wrong: 'Неверный пароль.',
    locked: (minutes: number) => `Слишком много попыток. Повторите через ${minutes} мин.`,
    onlyLocal: 'Первый пароль задаётся только на самом компьютере: откройте http://127.0.0.1:3000.',
  },
  errors: {
    generic: 'Что-то пошло не так. Попробуйте ещё раз.',
    network: 'Нет связи с приложением.',
    unauthorized: 'Нужно войти заново.',
    demoReadonly: 'В демо это недоступно.',
    areaTooLarge: (km2: number, max: number) =>
      `Область слишком большая (${km2.toLocaleString('ru-RU')} км², предел ${max.toLocaleString('ru-RU')} км²). Уточните район или приблизьте карту.`,
    geocoderBusy: 'Сервис поиска мест занят или недоступен. Повторите через минуту.',
    overture: 'Не удалось загрузить данные Overture. Проверьте интернет и повторите.',
    osmBusy: 'сервер Overpass занят.',
    osmDown: 'сервер Overpass недоступен.',
    osmOff: 'она отключена в настройках.',
    osmTooLarge: (max: number) => `область больше ${max} км².`,
  },
};

export type Dictionary = typeof ru;

export function evidenceText(evidence: Evidence): string {
  return EVIDENCE[evidence.code]?.(evidence) ?? evidence.code;
}
