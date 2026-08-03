import { STORAGE_KEYS, SITE_VARIANT } from '@/config'
import {
  getDefaultChinaLiveChannels,
  getAllOptionalChinaLiveChannels,
  CHINA_CHANNEL_REGIONS,
} from '@/config/live-china'
import { loadFromStorage, saveToStorage } from '@/utils'

// ---- Types ----

export interface LiveChannel {
  id: string
  name: string
  handle: string
  fallbackVideoId?: string
  videoId?: string
  isLive?: boolean
  hlsUrl?: string
  useFallbackOnly?: boolean
  geoAvailability?: string[]
  backupUrls?: string[]
  currentSourceIndex?: number
}

export interface StoredLiveChannels {
  order: string[]
  custom?: LiveChannel[]
  displayNameOverrides?: Record<string, string>
}

// ---- Channel lists ----

export const FULL_LIVE_CHANNELS: LiveChannel[] = [
  { id: 'bloomberg', name: 'Bloomberg', handle: '@markets', fallbackVideoId: 'iEpJwprxDdk' },
  { id: 'sky', name: 'SkyNews', handle: '@SkyNews', fallbackVideoId: 'uvviIF4725I' },
  { id: 'euronews', name: 'Euronews', handle: '@euronews', fallbackVideoId: 'pykpO5kQJ98' },
  { id: 'dw', name: 'DW', handle: '@DWNews', fallbackVideoId: 'LuKwFajn37U' },
  { id: 'cnbc', name: 'CNBC', handle: '@CNBC', fallbackVideoId: '9NyxcX3rhQs' },
  { id: 'cnn', name: 'CNN', handle: '@CNN', fallbackVideoId: 'w_Ma8oQLmSM' },
  { id: 'france24', name: 'France 24', handle: '@FRANCE24', fallbackVideoId: 'u9foWyMSETk' },
  {
    id: 'alarabiya',
    name: 'AlArabiya',
    handle: '@AlArabiya',
    fallbackVideoId: 'n7eQejkXbnM',
    useFallbackOnly: true,
  },
  {
    id: 'aljazeera',
    name: 'AlJazeera',
    handle: '@AlJazeeraEnglish',
    fallbackVideoId: 'gCNeDWCI0vo',
    useFallbackOnly: true,
  },
]

export const TECH_LIVE_CHANNELS: LiveChannel[] = [
  { id: 'bloomberg', name: 'Bloomberg', handle: '@markets', fallbackVideoId: 'iEpJwprxDdk' },
  { id: 'yahoo', name: 'Yahoo Finance', handle: '@YahooFinance', fallbackVideoId: 'KQp-e_XQnDE' },
  { id: 'cnbc', name: 'CNBC', handle: '@CNBC', fallbackVideoId: '9NyxcX3rhQs' },
  {
    id: 'nasa',
    name: 'Sen Space Live',
    handle: '@NASA',
    fallbackVideoId: 'aB1yRz0HhdY',
    useFallbackOnly: true,
  },
]

export const OPTIONAL_LIVE_CHANNELS: LiveChannel[] = [
  // North America
  { id: 'bloomberg', name: 'Bloomberg', handle: '@markets', fallbackVideoId: 'iEpJwprxDdk' },
  { id: 'cnbc', name: 'CNBC', handle: '@CNBC', fallbackVideoId: '9NyxcX3rhQs' },
  { id: 'yahoo', name: 'Yahoo Finance', handle: '@YahooFinance', fallbackVideoId: 'KQp-e_XQnDE' },
  { id: 'cnn', name: 'CNN', handle: '@CNN', fallbackVideoId: 'w_Ma8oQLmSM' },
  { id: 'fox-news', name: 'Fox News', handle: '@FoxNews', fallbackVideoId: 'QaftgYkG-ek' },
  {
    id: 'newsmax',
    name: 'Newsmax',
    handle: '@NEWSMAX',
    fallbackVideoId: 'S-lFBzloL2Y',
    useFallbackOnly: true,
  },
  { id: 'abc-news', name: 'ABC News', handle: '@ABCNews' },
  { id: 'cbs-news', name: 'CBS News', handle: '@CBSNews', fallbackVideoId: 'R9L8sDK8iEc' },
  { id: 'nbc-news', name: 'NBC News', handle: '@NBCNews', fallbackVideoId: 'yMr0neQhu6c' },
  { id: 'cbc-news', name: 'CBC News', handle: '@CBCNews', fallbackVideoId: 'jxP_h3V-Dv8' },
  {
    id: 'nasa',
    name: 'Sen Space Live',
    handle: '@NASA',
    fallbackVideoId: 'aB1yRz0HhdY',
    useFallbackOnly: true,
  },
  // Europe
  { id: 'sky', name: 'SkyNews', handle: '@SkyNews', fallbackVideoId: 'uvviIF4725I' },
  { id: 'euronews', name: 'Euronews', handle: '@euronews', fallbackVideoId: 'pykpO5kQJ98' },
  { id: 'dw', name: 'DW', handle: '@DWNews', fallbackVideoId: 'LuKwFajn37U' },
  { id: 'france24', name: 'France 24', handle: '@FRANCE24', fallbackVideoId: 'u9foWyMSETk' },
  { id: 'bbc-news', name: 'BBC News', handle: '@BBCNews', fallbackVideoId: 'bjgQzJzCZKs' },
  {
    id: 'france24-en',
    name: 'France 24 English',
    handle: '@France24_en',
    fallbackVideoId: 'Ap-UM1O9RBU',
  },
  { id: 'rtve', name: 'RTVE 24H', handle: '@RTVENoticias', fallbackVideoId: '7_srED6k0bE' },
  { id: 'trt-haber', name: 'TRT Haber', handle: '@trthaber', fallbackVideoId: '3XHebGJG0bc' },
  { id: 'ntv-turkey', name: 'NTV', handle: '@NTV', fallbackVideoId: 'pqq5c6k70kk' },
  { id: 'cnn-turk', name: 'CNN TURK', handle: '@cnnturk', fallbackVideoId: 'lsY4GFoj_xY' },
  { id: 'tv-rain', name: 'TV Rain', handle: '@tvrain' },
  { id: 'rt', name: 'RT', handle: '' },
  { id: 'tvp-info', name: 'TVP Info', handle: '@tvpinfo', fallbackVideoId: '3jKb-uThfrg' },
  {
    id: 'telewizja-republika',
    name: 'Telewizja Republika',
    handle: '@Telewizja_Republika',
    fallbackVideoId: 'dzntyCTgJMQ',
  },
  // Latin America & Portuguese
  { id: 'cnn-brasil', name: 'CNN Brasil', handle: '@CNNbrasil', fallbackVideoId: 'qcTn899skkc' },
  { id: 'jovem-pan', name: 'Jovem Pan News', handle: '@jovempannews' },
  { id: 'record-news', name: 'Record News', handle: '@RecordNews' },
  { id: 'band-jornalismo', name: 'Band Jornalismo', handle: '@BandJornalismo' },
  {
    id: 'tn-argentina',
    name: 'TN (Todo Noticias)',
    handle: '@todonoticias',
    fallbackVideoId: 'cb12KmMMDJA',
  },
  { id: 'c5n', name: 'C5N', handle: '@c5n', fallbackVideoId: 'SF06Qy1Ct6Y' },
  { id: 'milenio', name: 'MILENIO', handle: '@MILENIO' },
  { id: 'noticias-caracol', name: 'Noticias Caracol', handle: '@NoticiasCaracol' },
  { id: 'ntn24', name: 'NTN24', handle: '@NTN24' },
  { id: 't13', name: 'T13', handle: '@Teletrece' },
  // Asia
  { id: 'tbs-news', name: 'TBS NEWS DIG', handle: '@tbsnewsdig', fallbackVideoId: 'aUDm173E8k8' },
  { id: 'ann-news', name: 'ANN News', handle: '@ANNnewsCH' },
  { id: 'ntv-news', name: 'NTV News (Japan)', handle: '@ntv_news' },
  { id: 'cti-news', name: 'CTI News (Taiwan)', handle: '@中天新聞CtiNews' },
  { id: 'wion', name: 'WION', handle: '@WION' },
  { id: 'ndtv', name: 'NDTV 24x7', handle: '@NDTV' },
  {
    id: 'cna-asia',
    name: 'CNA (NewsAsia)',
    handle: '@channelnewsasia',
    fallbackVideoId: 'XWq5kBlakcQ',
  },
  {
    id: 'nhk-world',
    name: 'NHK World Japan',
    handle: '@NHKWORLDJAPAN',
    fallbackVideoId: 'f0lYfG_vY_U',
  },
  { id: 'arirang-news', name: 'Arirang News', handle: '@ArirangCoKrArirangNEWS' },
  { id: 'india-today', name: 'India Today', handle: '@indiatoday', fallbackVideoId: 'sYZtOFzM78M' },
  { id: 'abp-news', name: 'ABP News', handle: '@ABPNews' },
  // Middle East
  {
    id: 'alarabiya',
    name: 'AlArabiya',
    handle: '@AlArabiya',
    fallbackVideoId: 'n7eQejkXbnM',
    useFallbackOnly: true,
  },
  {
    id: 'aljazeera',
    name: 'AlJazeera',
    handle: '@AlJazeeraEnglish',
    fallbackVideoId: 'gCNeDWCI0vo',
    useFallbackOnly: true,
  },
  {
    id: 'al-hadath',
    name: 'Al Hadath',
    handle: '@AlHadath',
    fallbackVideoId: 'xWXpl7azI8k',
    useFallbackOnly: true,
  },
  {
    id: 'sky-news-arabia',
    name: 'Sky News Arabia',
    handle: '@skynewsarabia',
    fallbackVideoId: 'U--OjmpjF5o',
  },
  { id: 'trt-world', name: 'TRT World', handle: '@TRTWorld', fallbackVideoId: 'ABfFhWzWs0s' },
  { id: 'iran-intl', name: 'Iran International', handle: '@IranIntl' },
  { id: 'cgtn-arabic', name: 'CGTN Arabic', handle: '@CGTNArabic' },
  { id: 'kan-11', name: 'Kan 11', handle: '@KAN11NEWS', fallbackVideoId: 'TCnaIE_SAtM' },
  {
    id: 'asharq-news',
    name: 'Asharq News',
    handle: '@asharqnews',
    fallbackVideoId: 'f6VpkfV7m4Y',
    useFallbackOnly: true,
  },
  // Africa
  { id: 'africanews', name: 'Africanews', handle: '@africanews' },
  { id: 'channels-tv', name: 'Channels TV', handle: '@ChannelsTelevision' },
  { id: 'ktn-news', name: 'KTN News', handle: '@ktnnews_kenya', fallbackVideoId: 'RmHtsdVb3mo' },
  { id: 'enca', name: 'eNCA', handle: '@encanews' },
  { id: 'sabc-news', name: 'SABC News', handle: '@SABCDigitalNews' },
  {
    id: 'arise-news',
    name: 'Arise News',
    handle: '@AriseNewsChannel',
    fallbackVideoId: '4uHZdlX-DT4',
  },
  // Europe (additional)
  {
    id: 'welt',
    name: 'WELT',
    handle: '@WELTVideoTV',
    fallbackVideoId: 'L-TNmYmaAKQ',
    geoAvailability: ['DE', 'AT', 'CH'],
  },
  {
    id: 'tagesschau24',
    name: 'Tagesschau24',
    handle: '@tagesschau',
    fallbackVideoId: 'fC_q9TkO1uU',
  },
  { id: 'tv5monde-info', name: 'TV5 Monde Info', handle: '@TV5MONDEInfo' },
  { id: 'nrk1', name: 'NRK1', handle: '@nrk' },
  { id: 'aljazeera-balkans', name: 'Al Jazeera Balkans', handle: '@AlJazeeraBalkans' },
  // Oceania
  {
    id: 'abc-news-au',
    name: 'ABC News Australia',
    handle: '@abcnewsaustralia',
    fallbackVideoId: 'vOTiJkg1voo',
  },
]

// ---- Region groupings ----

const _REGION_ENTRIES: { key: string; labelKey: string; channelIds: string[] }[] = [
  {
    key: 'na',
    labelKey: 'components.liveNews.regionNorthAmerica',
    channelIds: [
      'bloomberg',
      'cnbc',
      'yahoo',
      'cnn',
      'fox-news',
      'newsmax',
      'abc-news',
      'cbs-news',
      'nbc-news',
      'cbc-news',
      'nasa',
    ],
  },
  {
    key: 'eu',
    labelKey: 'components.liveNews.regionEurope',
    channelIds: [
      'sky',
      'euronews',
      'dw',
      'france24',
      'bbc-news',
      'france24-en',
      'welt',
      'rtve',
      'trt-haber',
      'ntv-turkey',
      'cnn-turk',
      'tv-rain',
      'rt',
      'tvp-info',
      'telewizja-republika',
      'tagesschau24',
      'tv5monde-info',
      'nrk1',
      'aljazeera-balkans',
    ],
  },
  {
    key: 'latam',
    labelKey: 'components.liveNews.regionLatinAmerica',
    channelIds: [
      'cnn-brasil',
      'jovem-pan',
      'record-news',
      'band-jornalismo',
      'tn-argentina',
      'c5n',
      'milenio',
      'noticias-caracol',
      'ntn24',
      't13',
    ],
  },
  {
    key: 'asia',
    labelKey: 'components.liveNews.regionAsia',
    channelIds: [
      'tbs-news',
      'ann-news',
      'ntv-news',
      'cti-news',
      'wion',
      'ndtv',
      'cna-asia',
      'nhk-world',
      'arirang-news',
      'india-today',
      'abp-news',
    ],
  },
  {
    key: 'me',
    labelKey: 'components.liveNews.regionMiddleEast',
    channelIds: [
      'alarabiya',
      'aljazeera',
      'al-hadath',
      'sky-news-arabia',
      'trt-world',
      'iran-intl',
      'cgtn-arabic',
      'kan-11',
      'asharq-news',
    ],
  },
  {
    key: 'africa',
    labelKey: 'components.liveNews.regionAfrica',
    channelIds: ['africanews', 'channels-tv', 'ktn-news', 'enca', 'sabc-news', 'arise-news'],
  },
  { key: 'oc', labelKey: 'components.liveNews.regionOceania', channelIds: ['abc-news-au'] },
]

export const OPTIONAL_CHANNEL_REGIONS: { key: string; labelKey: string; channelIds: string[] }[] = [
  {
    key: 'all',
    labelKey: 'components.liveNews.regionAll',
    channelIds: _REGION_ENTRIES.flatMap((r) => r.channelIds),
  },
  ..._REGION_ENTRIES,
]

export { CHINA_CHANNEL_REGIONS }

// ---- Variant defaults ----

const USE_CHINA_LIVE = import.meta.env.VITE_USE_CHINA_LIVE === 'true'
const DEFAULT_LIVE_CHANNELS = USE_CHINA_LIVE
  ? getDefaultChinaLiveChannels(SITE_VARIANT)
  : SITE_VARIANT === 'tech'
    ? TECH_LIVE_CHANNELS
    : SITE_VARIANT === 'happy'
      ? []
      : FULL_LIVE_CHANNELS

export function getDefaultLiveChannels(): LiveChannel[] {
  return [...DEFAULT_LIVE_CHANNELS]
}

export function getFilteredOptionalChannels(userCountry: string | null): LiveChannel[] {
  if (!userCountry) return OPTIONAL_LIVE_CHANNELS
  const uc = userCountry.toUpperCase()
  return OPTIONAL_LIVE_CHANNELS.filter((c) => !c.geoAvailability || c.geoAvailability.includes(uc))
}

export function getFilteredChannelRegions(
  userCountry: string | null,
): typeof OPTIONAL_CHANNEL_REGIONS {
  if (!userCountry) return OPTIONAL_CHANNEL_REGIONS
  const filtered = getFilteredOptionalChannels(userCountry)
  const allowedIds = new Set(filtered.map((c) => c.id))
  return OPTIONAL_CHANNEL_REGIONS.map((r) => ({
    ...r,
    channelIds: r.channelIds.filter((id) => allowedIds.has(id)),
  }))
}

// ---- HLS maps ----

export const DIRECT_HLS_MAP: Readonly<Record<string, string>> = {
  sky: 'https://linear901-oo-hls0-prd-gtm.delivery.skycdp.com/17501/sde-fast-skynews/master.m3u8',
  euronews: 'https://dash4.antik.sk/live/test_euronews/playlist.m3u8',
  dw: 'https://dwamdstream103.akamaized.net/hls/live/2015526/dwstream103/master.m3u8',
  france24:
    'https://amg00106-france24-france24-samsunguk-qvpp8.amagi.tv/playlist/amg00106-france24-france24-samsunguk/playlist.m3u8',
  alarabiya: 'https://live.alarabiya.net/alarabiapublish/alarabiya.smil/playlist.m3u8',
  'cbs-news':
    'https://cbsn-us.cbsnstream.cbsnews.com/out/v1/55a8648e8f134e82a470f83d562deeca/master.m3u8',
  'trt-world': 'https://tv-trtworld.medya.trt.com.tr/master.m3u8',
  'sky-news-arabia':
    'https://live-stream.skynewsarabia.com/c-horizontal-channel/horizontal-stream/index.m3u8',
  'al-hadath': 'https://av.alarabiya.net/alarabiapublish/alhadath.smil/playlist.m3u8',
  rt: 'https://rt-glb.rttv.com/dvr/rtnews/playlist.m3u8',
  'abc-news-au':
    'https://abc-iview-mediapackagestreams-2.akamaized.net/out/v1/6e1cc6d25ec0480ea099a5399d73bc4b/index.m3u8',
  'bbc-news':
    'https://vs-hls-push-uk.live.fastly.md.bbci.co.uk/x=4/i=urn:bbc:pips:service:bbc_news_channel_hd/iptv_hd_abr_v1.m3u8',
  tagesschau24:
    'https://tagesschau.akamaized.net/hls/live/2020115/tagesschau/tagesschau_1/master.m3u8',
  'india-today':
    'https://indiatodaylive.akamaized.net/hls/live/2014320/indiatoday/indiatodaylive/playlist.m3u8',
  'kan-11': 'https://kan11.media.kan.org.il/hls/live/2024514/2024514/master.m3u8',
  'tv5monde-info': 'https://ott.tv5monde.com/Content/HLS/Live/channel(info)/index.m3u8',
  'arise-news':
    'https://liveedge-arisenews.visioncdn.com/live-hls/arisenews/arisenews/arisenews_web/master.m3u8',
  'nhk-world': 'https://nhkwlive-ojp.akamaized.net/hls/live/2003459/nhkwlive-ojp-en/index_4M.m3u8',
  'cbc-news': 'https://cbcnewshd-f.akamaihd.net/i/cbcnews_1@8981/index_2500_av-p.m3u8',
  'record-news': 'https://stream.ads.ottera.tv/playlist.m3u8?network_id=2116',
  'abp-news': 'https://abplivetv.pc.cdn.bitgravity.com/httppush/abp_livetv/abp_abpnews/master.m3u8',
  nrk1: 'https://nrk-nrk1.akamaized.net/21/0/hls/nrk_1/playlist.m3u8',
  'aljazeera-balkans': 'https://live-hls-web-ajb.getaj.net/AJB/index.m3u8',
  'sabc-news':
    'https://sabconetanw.cdn.mangomolo.com/news/smil:news.stream.smil/chunklist_b250000_t64MjQwcA==.m3u8',
  'arirang-news':
    'https://amdlive-ch01-ctnd-com.akamaized.net/arirang_1ch/smil:arirang_1ch.smil/playlist.m3u8',
  'fox-news': 'https://247preview.foxnews.com/hls/live/2020027/fncv3preview/primary.m3u8',
}

export interface ProxiedHlsEntry {
  url: string
  referer: string
}

export const PROXIED_HLS_MAP: Readonly<Record<string, ProxiedHlsEntry>> = {
  cnbc: {
    url: 'https://cdn-ca2-na.lncnetworks.host/hls/cnbc_live/index.m3u8',
    referer: 'https://livenewschat.eu/',
  },
}

// ---- Built-in IDs ----

const CHINA_CHANNELS_ALL = USE_CHINA_LIVE ? getAllOptionalChinaLiveChannels() : []

export const BUILTIN_IDS = new Set([
  ...FULL_LIVE_CHANNELS.map((c) => c.id),
  ...TECH_LIVE_CHANNELS.map((c) => c.id),
  ...OPTIONAL_LIVE_CHANNELS.map((c) => c.id),
  ...CHINA_CHANNELS_ALL.map((c) => c.id),
])

// ---- Storage ----

const DEFAULT_STORED: StoredLiveChannels = {
  order: DEFAULT_LIVE_CHANNELS.map((c) => c.id),
}

export function loadChannelsFromStorage(): LiveChannel[] {
  const stored = loadFromStorage<StoredLiveChannels>(STORAGE_KEYS.liveChannels, DEFAULT_STORED)
  const order = stored.order?.length ? stored.order : DEFAULT_STORED.order
  const channelMap = new Map<string, LiveChannel>()
  for (const c of FULL_LIVE_CHANNELS) channelMap.set(c.id, { ...c })
  for (const c of TECH_LIVE_CHANNELS) channelMap.set(c.id, { ...c })
  for (const c of OPTIONAL_LIVE_CHANNELS) channelMap.set(c.id, { ...c })
  if (USE_CHINA_LIVE) {
    for (const c of getAllOptionalChinaLiveChannels()) channelMap.set(c.id, { ...c })
  }
  for (const c of stored.custom ?? []) {
    if (c.id && c.handle) channelMap.set(c.id, { ...c })
  }
  const overrides = stored.displayNameOverrides ?? {}
  for (const [id, name] of Object.entries(overrides)) {
    const ch = channelMap.get(id)
    if (ch) ch.name = name
  }
  const result: LiveChannel[] = []
  for (const id of order) {
    const ch = channelMap.get(id)
    if (ch) result.push(ch)
  }
  return result
}

export function saveChannelsToStorage(channels: LiveChannel[]): void {
  const order = channels.map((c) => c.id)
  const custom = channels.filter((c) => !BUILTIN_IDS.has(c.id))
  const builtinNames = new Map<string, string>()
  const allBuiltin = USE_CHINA_LIVE
    ? [
        ...FULL_LIVE_CHANNELS,
        ...TECH_LIVE_CHANNELS,
        ...OPTIONAL_LIVE_CHANNELS,
        ...CHINA_CHANNELS_ALL,
      ]
    : [...FULL_LIVE_CHANNELS, ...TECH_LIVE_CHANNELS, ...OPTIONAL_LIVE_CHANNELS]
  for (const c of allBuiltin) builtinNames.set(c.id, c.name)
  const displayNameOverrides: Record<string, string> = {}
  for (const c of channels) {
    if (builtinNames.has(c.id) && c.name !== builtinNames.get(c.id)) {
      displayNameOverrides[c.id] = c.name
    }
  }
  saveToStorage(STORAGE_KEYS.liveChannels, { order, custom, displayNameOverrides })
}

// Dev validation
if (import.meta.env.DEV) {
  const allChannels = [...FULL_LIVE_CHANNELS, ...TECH_LIVE_CHANNELS, ...OPTIONAL_LIVE_CHANNELS]
  for (const id of Object.keys(DIRECT_HLS_MAP)) {
    const ch = allChannels.find((c) => c.id === id)
    if (!ch) console.error(`[LiveNews] DIRECT_HLS_MAP key '${id}' has no matching channel`)
    else if (!ch.fallbackVideoId)
      console.error(`[LiveNews] Channel '${id}' in DIRECT_HLS_MAP lacks fallbackVideoId`)
  }
}
