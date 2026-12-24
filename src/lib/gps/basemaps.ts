// The map backgrounds on offer.
type Box = [west: number, south: number, east: number, north: number];

export interface Basemap {
  id: string;
  label: string;
  kind: 'photo' | 'map';
  /** Tile address, or for a vector map the address of its style. */
  url: string;
  vector?: boolean;
  credit: string;
  maxzoom: number;
  /** Rough outline of the area covered; worldwide when left out. */
  covers?: Box[];
}

const link = (href: string, text: string) => `<a href="${href}" target="_blank" rel="noopener">${text}</a>`;
const OSM = `© ${link('https://www.openstreetmap.org/copyright', 'OpenStreetMap contributors')}`;
const CC_BY = link('https://creativecommons.org/licenses/by/4.0/', 'CC BY 4.0');
const ign = (service: string, layer: string) =>
  `https://www.ign.es/wmts/${service}?service=WMTS&request=GetTile&version=1.0.0&layer=${layer}&style=default&format=image/jpeg&tilematrixset=GoogleMapsCompatible&tilematrix={z}&tilerow={y}&tilecol={x}`;
const SPAIN: Box[] = [
  [-9.5, 35.8, 4.5, 43.9],
  [-18.3, 27.5, -13.3, 29.5],
];
const FRANCE: Box[] = [[-5.3, 41.3, 9.7, 51.2]];
const SWITZERLAND: Box[] = [[5.9, 45.8, 10.6, 47.9]];
const USA: Box[] = [
  [-125, 24.4, -66.9, 49.4],
  [-170, 51, -129.9, 71.5],
  [-160.4, 18.8, -154.7, 22.3],
];

/**
 * Only providers that allow this use without a key. Aerial photos come from national mapping agencies,
 * because none of the worldwide ones do.
 */
export const BASEMAPS: Basemap[] = [
  {
    id: 'photo-es',
    label: 'Aerial photo, Spain',
    kind: 'photo',
    covers: SPAIN,
    maxzoom: 19,
    url: ign('pnoa-ma', 'OI.OrthoimageCoverage'),
    credit: `PNOA ${CC_BY} ${link('https://www.scne.es/', 'scne.es')}`,
  },
  {
    id: 'photo-fr',
    label: 'Aerial photo, France',
    kind: 'photo',
    covers: FRANCE,
    maxzoom: 19,
    credit: `© ${link('https://cartes.gouv.fr/', 'IGN-F/Géoplateforme')}`,
    url: 'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&FORMAT=image/jpeg&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}',
  },
  {
    id: 'photo-ch',
    label: 'Aerial photo, Switzerland',
    kind: 'photo',
    covers: SWITZERLAND,
    maxzoom: 19,
    url: 'https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/default/current/3857/{z}/{x}/{y}.jpeg',
    credit: `© ${link('https://www.swisstopo.admin.ch/', 'swisstopo')}`,
  },
  {
    id: 'photo-us',
    label: 'Aerial photo, United States',
    kind: 'photo',
    covers: USA,
    maxzoom: 16,
    url: 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}',
    credit: link('https://www.usgs.gov/', 'USGS The National Map, USDA'),
  },
  {
    id: 'streets',
    label: 'Streets',
    kind: 'map',
    vector: true,
    maxzoom: 20,
    url: 'https://tiles.openfreemap.org/styles/liberty',
    credit: '',
  },
  {
    id: 'topo',
    label: 'Topographic',
    kind: 'map',
    maxzoom: 17,
    url: 'https://tile.opentopomap.org/{z}/{x}/{y}.png',
    credit: `${OSM}, SRTM | © ${link('https://opentopomap.org/', 'OpenTopoMap')} (${link('https://creativecommons.org/licenses/by-sa/3.0/', 'CC-BY-SA')})`,
  },
  {
    id: 'cycling',
    label: 'Cycling and paths',
    kind: 'map',
    maxzoom: 19,
    url: 'https://a.tile-cyclosm.openstreetmap.fr/cyclosm/{z}/{x}/{y}.png',
    credit: `${OSM} | ${link('https://www.cyclosm.org/', 'CyclOSM')}, hosted by ${link('https://www.openstreetmap.fr/', 'OpenStreetMap France')}`,
  },
  {
    id: 'topo-es',
    label: 'Official map, Spain',
    kind: 'map',
    covers: SPAIN,
    maxzoom: 17,
    url: ign('mapa-raster', 'MTN'),
    credit: `MTN ${CC_BY} ${link('https://www.ign.es/', 'ign.es')}`,
  },
  {
    id: 'topo-ch',
    label: 'Official map, Switzerland',
    kind: 'map',
    covers: SWITZERLAND,
    maxzoom: 18,
    url: 'https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.pixelkarte-farbe/default/current/3857/{z}/{x}/{y}.jpeg',
    credit: `© ${link('https://www.swisstopo.admin.ch/', 'swisstopo')}`,
  },
];

/** Backgrounds that cover a place. Boxes are rough, so near a border both countries are offered. */
export const basemapsAt = (at: readonly [lat: number, lon: number] | null | undefined) =>
  BASEMAPS.filter(
    (b) =>
      !b.covers ||
      (at && b.covers.some(([w, s, e, n]) => at[1] >= w && at[1] <= e && at[0] >= s && at[0] <= n)),
  );

/** Tile address typed by the user, or null when it cannot work. */
export function readTileAddress(text: string): string | null {
  const url = text.trim();
  return /^https:\/\/[^\s"<>]+$/.test(url) && ['{z}', '{x}', '{y}'].every((k) => url.includes(k))
    ? url
    : null;
}

const KEY = 'u-analyzer.tiles';
export function loadTileAddress(): string {
  try {
    return readTileAddress(localStorage.getItem(KEY) ?? '') ?? '';
  } catch {
    return '';
  }
}
export function saveTileAddress(url: string) {
  try {
    if (url) localStorage.setItem(KEY, url);
    else localStorage.removeItem(KEY);
  } catch {
    /* It still works until the page is closed. */
  }
}
