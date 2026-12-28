// Чьи данные видит пользователь. Подписи и ссылки нужны лицензиям.
export const SOURCES = [
  { name: 'OpenStreetMap', credit: '© OpenStreetMap contributors', url: 'https://www.openstreetmap.org/copyright', license: 'ODbL' },
  { name: 'OpenMapTiles', credit: '© OpenMapTiles', url: 'https://openmaptiles.org/', license: 'BSD 3-Clause / CC BY 4.0' },
  { name: 'OpenFreeMap', credit: 'OpenFreeMap', url: 'https://openfreemap.org/', license: 'OpenMapTiles + OSM' },
  { name: 'Overture Maps', credit: 'Overture Maps Foundation', url: 'https://docs.overturemaps.org/attribution/', license: 'CDLA Permissive 2.0, Apache 2.0, CC0' },
] as const;
