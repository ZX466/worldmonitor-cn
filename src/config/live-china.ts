/**
 * 中国本土化直播源配置
 * China-specific Live Streaming Configuration
 *
 * 本文件包含中国本土直播源配置，用于替代需要VPN访问的YouTube直播
 * This file contains configurations for Chinese live streaming sources,
 * replacing YouTube streams that require VPN access
 */

import type { LiveChannel } from '@/components/LiveNewsPanel'

// ============================================
// 中国直播源类型定义
// ============================================

export interface ChinaLiveChannel extends LiveChannel {
  /** 直播源类型 */
  sourceType: 'cctv' | 'satellite' | 'local' | 'web' | 'custom'

  /** HLS直播流地址（国内可直接访问） */
  hlsUrl?: string

  /** FLV直播流地址（部分平台使用） */
  flvUrl?: string

  /** 平台标识 */
  platform?: 'cctv' | 'btv' | 'smg' | 'hunan' | 'zhejiang' | 'jiangsu' | 'custom'

  /** 清晰度选项 */
  qualities?: {
    hd?: string // 高清
    sd?: string // 标清
    uhd?: string // 超高清（4K）
  }

  /** 是否需要代理 */
  needsProxy?: boolean

  /** 备用源 */
  backupUrls?: string[]
}

// ============================================
// CCTV 中央电视台直播源
// ============================================

/**
 * CCTV 官方直播源
 * 使用阿里云CDN piccpndali.v.myalicdn.com，稳定性高
 *
 * 数据来源：各地IPTV
 * 注意：部分源可能需要更新
 */
export const CCTV_CHANNELS: ChinaLiveChannel[] = [
  {
    id: 'cctv1',
    name: 'CCTV-1 综合',
    handle: '@cctv1',
    sourceType: 'cctv',
    platform: 'cctv',
    hlsUrl: 'https://piccpndali.v.myalicdn.com/audio/cctv1_2.m3u8',
    qualities: {
      hd: 'https://piccpndali.v.myalicdn.com/audio/cctv1_2.m3u8',
    },
    backupUrls: [
      'https://112.27.235.94:8000/hls/1/index.m3u8',
      'https://112.46.85.60:8009/hls/501/index.m3u8',
    ],
  },
  {
    id: 'cctv13',
    name: 'CCTV-13 新闻',
    handle: '@cctv13',
    sourceType: 'cctv',
    platform: 'cctv',
    hlsUrl: 'https://piccpndali.v.myalicdn.com/audio/cctv13_2.m3u8',
    qualities: {
      hd: 'https://piccpndali.v.myalicdn.com/audio/cctv13_2.m3u8',
    },
    backupUrls: [
      'https://112.27.235.94:8000/hls/14/index.m3u8',
      'https://61.136.172.236:9901/tsfile/live/0013_1.m3u8',
    ],
  },
  {
    id: 'cctv2',
    name: 'CCTV-2 财经',
    handle: '@cctv2',
    sourceType: 'cctv',
    platform: 'cctv',
    hlsUrl: 'https://piccpndali.v.myalicdn.com/audio/cctv2_2.m3u8',
    qualities: {
      hd: 'https://piccpndali.v.myalicdn.com/audio/cctv2_2.m3u8',
    },
    backupUrls: [
      'https://112.27.235.94:8000/hls/2/index.m3u8',
      'https://61.136.172.236:9901/tsfile/live/0002_1.m3u8',
    ],
  },
  {
    id: 'cctv4',
    name: 'CCTV-4 中文国际',
    handle: '@cctv4',
    sourceType: 'cctv',
    platform: 'cctv',
    hlsUrl: 'https://piccpndali.v.myalicdn.com/audio/cctv4_2.m3u8',
    qualities: {
      hd: 'https://piccpndali.v.myalicdn.com/audio/cctv4_2.m3u8',
    },
    backupUrls: [
      'https://112.27.235.94:8000/hls/4/index.m3u8',
      'https://global.cgtn.cicc.media.caton.cloud/master/cgtn-america.m3u8',
    ],
  },
  {
    id: 'cctv5',
    name: 'CCTV-5 体育',
    handle: '@cctv5',
    sourceType: 'cctv',
    platform: 'cctv',
    hlsUrl: 'https://piccpndali.v.myalicdn.com/audio/cctv5_2.m3u8',
    qualities: {
      hd: 'https://piccpndali.v.myalicdn.com/audio/cctv5_2.m3u8',
    },
    backupUrls: [
      'https://112.27.235.94:8000/hls/5/index.m3u8',
      'https://112.46.85.60:8009/hls/503/index.m3u8',
    ],
  },
  {
    id: 'cctv9',
    name: 'CCTV-9 纪录',
    handle: '@cctv9',
    sourceType: 'cctv',
    platform: 'cctv',
    hlsUrl: 'https://piccpndali.v.myalicdn.com/audio/cctv9_2.m3u8',
    qualities: {
      hd: 'https://piccpndali.v.myalicdn.com/audio/cctv9_2.m3u8',
    },
    backupUrls: [
      'https://112.27.235.94:8000/hls/10/index.m3u8',
      'https://61.136.172.236:9901/tsfile/live/0009_1.m3u8',
    ],
  },
  {
    id: 'cgtn',
    name: 'CGTN 中国国际',
    handle: '@cgtn',
    sourceType: 'cctv',
    platform: 'cctv',
    hlsUrl: 'https://0472.org/hls/cgtn.m3u8',
    qualities: {
      hd: 'https://0472.org/hls/cgtn.m3u8',
    },
    backupUrls: ['https://english-livetx.cgtn.com/hls/yypdyyctzb_hd.m3u8'],
  },
]

// ============================================
// 卫星电视台直播源
// ============================================

/**
 * 省级卫视直播源
 * Provincial Satellite TV Live Streams
 */
export const SATELLITE_CHANNELS: ChinaLiveChannel[] = [
  // 湖南卫视
  {
    id: 'hunantv',
    name: '湖南卫视',
    handle: '@hunantv',
    sourceType: 'satellite',
    platform: 'hunan',
    hlsUrl: 'https://124.116.183.146:9901/tsfile/live/0128_1.m3u8',
    backupUrls: [
      'https://112.27.235.94:8000/hls/31/index.m3u8',
      'https://61.136.172.236:9901/tsfile/live/0128_1.m3u8',
    ],
  },

  // 浙江卫视
  {
    id: 'zjtv',
    name: '浙江卫视',
    handle: '@zjtv',
    sourceType: 'satellite',
    platform: 'zhejiang',
    hlsUrl: 'https://ali-m-l.cztv.com/channels/lantian/channel001/1080p.m3u8',
    backupUrls: [
      'https://ali-m-l.cztv.com:80/channels/lantian/channel001/1080p.m3u8',
      'https://ali-m-l.cztv.com/channels/lantian/channel001/1080p.m3u8',
    ],
  },

  // 江苏卫视
  {
    id: 'jstv',
    name: '江苏卫视',
    handle: '@jstv',
    sourceType: 'satellite',
    platform: 'jiangsu',
    hlsUrl: 'https://112.27.235.94:8000/hls/32/index.m3u8',
    backupUrls: [
      'https://112.46.85.60:8009/hls/33/index.m3u8',
      'https://61.136.172.236:9901/tsfile/live/0129_1.m3u8',
    ],
  },

  // 东方卫视
  {
    id: 'dragon',
    name: '东方卫视',
    handle: '@dragon',
    sourceType: 'satellite',
    platform: 'smg',
    hlsUrl: 'https://36.32.174.67:60080/newlive/live/hls/24/live.m3u8',
    backupUrls: [
      'https://bp-resource-dfl.bestv.cn/148/3/video.m3u8',
      'https://bp-resource-dfl.bestv.cn/155/3/video.m3u8',
    ],
  },

  // 北京卫视
  {
    id: 'btv',
    name: '北京卫视',
    handle: '@btv',
    sourceType: 'satellite',
    platform: 'btv',
    hlsUrl: 'https://satellitepull.cnr.cn/live/wxbtv/playlist.m3u8',
    backupUrls: [
      'https://112.27.235.94:8000/hls/27/index.m3u8',
      'https://124.116.183.146:9901/tsfile/live/0122_1.m3u8',
    ],
  },

  // 深圳卫视
  {
    id: 'sztv',
    name: '深圳卫视',
    handle: '@sztv',
    sourceType: 'satellite',
    hlsUrl: 'https://112.27.235.94:8000/hls/33/index.m3u8',
    backupUrls: [
      'https://61.136.172.236:9901/tsfile/live/0126_1.m3u8',
      'https://183.11.239.36:808/hls/45/index.m3u8',
    ],
  },

  // 广东卫视
  {
    id: 'gdtv',
    name: '广东卫视',
    handle: '@gdtv',
    sourceType: 'satellite',
    hlsUrl: 'https://124.116.183.146:9901/tsfile/live/0125_1.m3u8',
    backupUrls: [
      'https://61.136.172.236:9901/tsfile/live/0125_1.m3u8',
      'https://112.27.235.94:8000/hls/30/index.m3u8',
    ],
  },

  // 凤凰卫视资讯台
  {
    id: 'phoenix_info',
    name: '凤凰资讯',
    handle: '@phoenix',
    sourceType: 'satellite',
    hlsUrl: 'https://0472.org/hls/fhzx.m3u8',
    backupUrls: ['https://php.jdshipin.com:8880/TVOD/iptv.php?id=fhzx'],
  },
]

// ============================================
// 新闻直播源（24小时）
// ============================================

/**
 * 24小时新闻直播源
 * 24/7 News Live Streams
 */
export const NEWS_CHANNELS_24_7: ChinaLiveChannel[] = [
  {
    id: 'cgtn_news',
    name: 'CGTN 国际新闻',
    handle: '@cgtn',
    sourceType: 'cctv',
    platform: 'cctv',
    hlsUrl: 'https://0472.org/hls/cgtn.m3u8',
    backupUrls: ['https://english-livetx.cgtn.com/hls/yypdyyctzb_hd.m3u8'],
  },
  {
    id: 'cctv13_news',
    name: 'CCTV-13 新闻',
    handle: '@cctv13',
    sourceType: 'cctv',
    platform: 'cctv',
    hlsUrl: 'https://piccpndali.v.myalicdn.com/audio/cctv13_2.m3u8',
    backupUrls: [
      'https://112.27.235.94:8000/hls/14/index.m3u8',
      'https://61.136.172.236:9901/tsfile/live/0013_1.m3u8',
    ],
  },
  {
    id: 'cctv4_news',
    name: 'CCTV-4 中文国际',
    handle: '@cctv4',
    sourceType: 'cctv',
    platform: 'cctv',
    hlsUrl: 'https://piccpndali.v.myalicdn.com/audio/cctv4_2.m3u8',
    backupUrls: [
      'https://112.27.235.94:8000/hls/4/index.m3u8',
      'https://global.cgtn.cicc.media.caton.cloud/master/cgtn-america.m3u8',
    ],
  },
  {
    id: 'phoenix_info_news',
    name: '凤凰资讯',
    handle: '@phoenix',
    sourceType: 'satellite',
    hlsUrl: 'https://0472.org/hls/fhzx.m3u8',
    backupUrls: ['https://php.jdshipin.com:8880/TVOD/iptv.php?id=fhzx'],
  },
  {
    id: 'xinhua',
    name: '新华社',
    handle: '@xinhua',
    sourceType: 'web',
    hlsUrl: 'https://live.xinhua.net/tvworld/playlist.m3u8',
    backupUrls: ['https://live.xinhuanet.com/live/playlist.m3u8'],
  },
]

// ============================================
// 财经直播源
// ============================================

/**
 * 财经直播源
 * Finance/Business Live Streams
 */
export const FINANCE_CHANNELS: ChinaLiveChannel[] = [
  {
    id: 'cctv2_finance',
    name: 'CCTV-2 财经',
    handle: '@cctv2',
    sourceType: 'cctv',
    platform: 'cctv',
    hlsUrl: 'https://piccpndali.v.myalicdn.com/audio/cctv2_2.m3u8',
    backupUrls: [
      'https://112.27.235.94:8000/hls/2/index.m3u8',
      'https://61.136.172.236:9901/tsfile/live/0002_1.m3u8',
    ],
  },
  {
    id: 'cctv13_finance',
    name: 'CCTV-13 新闻',
    handle: '@cctv13',
    sourceType: 'cctv',
    platform: 'cctv',
    hlsUrl: 'https://piccpndali.v.myalicdn.com/audio/cctv13_2.m3u8',
    backupUrls: [
      'https://112.27.235.94:8000/hls/14/index.m3u8',
      'https://61.136.172.236:9901/tsfile/live/0013_1.m3u8',
    ],
  },
  {
    id: 'shanghai_finance',
    name: '上海第一财经',
    handle: '@yicai',
    sourceType: 'local',
    platform: 'smg',
    hlsUrl: 'https://satellitepull.cnr.cn/live/wx32dycjgb/playlist.m3u8',
    backupUrls: ['https://ls.qingting.fm/live/276.m3u8'],
  },
]

// ============================================
// 科技直播源
// ============================================

/**
 * 科技相关直播源
 * Technology-related Live Streams
 */
export const TECH_CHANNELS: ChinaLiveChannel[] = [
  {
    id: 'cctv9_doc',
    name: 'CCTV-9 纪录',
    handle: '@cctv9',
    sourceType: 'cctv',
    platform: 'cctv',
    hlsUrl: 'https://piccpndali.v.myalicdn.com/audio/cctv9_2.m3u8',
    backupUrls: [
      'https://112.27.235.94:8000/hls/10/index.m3u8',
      'https://61.136.172.236:9901/tsfile/live/0009_1.m3u8',
    ],
  },
  {
    id: 'cctv10_science',
    name: 'CCTV-10 科教',
    handle: '@cctv10',
    sourceType: 'cctv',
    platform: 'cctv',
    hlsUrl: 'https://piccpndali.v.myalicdn.com/audio/cctv10_2.m3u8',
    backupUrls: [
      'https://112.27.235.94:8000/hls/11/index.m3u8',
      'https://61.136.172.236:9901/tsfile/live/0010_1.m3u8',
    ],
  },
]

// ============================================
// 娱乐直播源
// ============================================

/**
 * 娱乐直播源
 * Entertainment Live Streams
 */
export const ENTERTAINMENT_CHANNELS: ChinaLiveChannel[] = [
  {
    id: 'hunantv_ent',
    name: '湖南卫视',
    handle: '@hunantv',
    sourceType: 'satellite',
    platform: 'hunan',
    hlsUrl: 'https://124.116.183.146:9901/tsfile/live/0128_1.m3u8',
    backupUrls: [
      'https://112.27.235.94:8000/hls/31/index.m3u8',
      'https://61.136.172.236:9901/tsfile/live/0128_1.m3u8',
    ],
  },
  {
    id: 'zjtv_ent',
    name: '浙江卫视',
    handle: '@zjtv',
    sourceType: 'satellite',
    platform: 'zhejiang',
    hlsUrl: 'https://ali-m-l.cztv.com/channels/lantian/channel001/1080p.m3u8',
    backupUrls: [
      'https://ali-m-l.cztv.com:80/channels/lantian/channel001/1080p.m3u8',
      'https://ali-m-l.cztv.com/channels/lantian/channel001/1080p.m3u8',
    ],
  },
  {
    id: 'jstv_ent',
    name: '江苏卫视',
    handle: '@jstv',
    sourceType: 'satellite',
    platform: 'jiangsu',
    hlsUrl: 'https://112.27.235.94:8000/hls/32/index.m3u8',
    backupUrls: [
      'https://112.46.85.60:8009/hls/33/index.m3u8',
      'https://61.136.172.236:9901/tsfile/live/0129_1.m3u8',
    ],
  },
]

// ============================================
// IPTV 源地址列表
// ============================================

// ============================================
// 频道区域分组
// ============================================

/**
 * 频道区域分组
 * Channel Region Groups
 */
export const CHINA_CHANNEL_REGIONS = [
  {
    key: 'cctv',
    labelKey: 'components.liveNews.regionCctv',
    channelIds: CCTV_CHANNELS.map((c) => c.id),
  },
  {
    key: 'satellite',
    labelKey: 'components.liveNews.regionSatellite',
    channelIds: SATELLITE_CHANNELS.map((c) => c.id),
  },
  {
    key: 'news',
    labelKey: 'components.liveNews.regionNews',
    channelIds: NEWS_CHANNELS_24_7.map((c) => c.id),
  },
  {
    key: 'finance',
    labelKey: 'components.liveNews.regionFinance',
    channelIds: FINANCE_CHANNELS.map((c) => c.id),
  },
  {
    key: 'tech',
    labelKey: 'components.liveNews.regionTech',
    channelIds: TECH_CHANNELS.map((c) => c.id),
  },
  {
    key: 'entertainment',
    labelKey: 'components.liveNews.regionEntertainment',
    channelIds: ENTERTAINMENT_CHANNELS.map((c) => c.id),
  },
]

// ============================================
// 变体配置
// ============================================

/**
 * 根据项目变体返回默认直播频道
 * Get Default Live Channels by Variant
 */
export function getDefaultChinaLiveChannels(variant: string): ChinaLiveChannel[] {
  switch (variant) {
    case 'tech':
      return [...TECH_CHANNELS, ...NEWS_CHANNELS_24_7.slice(0, 2)]
    case 'finance':
      return [...FINANCE_CHANNELS, ...NEWS_CHANNELS_24_7.slice(0, 2)]
    case 'happy':
      return [...ENTERTAINMENT_CHANNELS.slice(0, 3)]
    case 'full':
    default:
      return [...NEWS_CHANNELS_24_7, ...SATELLITE_CHANNELS.slice(0, 3)]
  }
}

/**
 * 获取所有可选的中国直播频道
 * Get All Optional China Live Channels
 */
export function getAllOptionalChinaLiveChannels(): ChinaLiveChannel[] {
  return [
    ...CCTV_CHANNELS,
    ...SATELLITE_CHANNELS,
    ...NEWS_CHANNELS_24_7,
    ...FINANCE_CHANNELS,
    ...TECH_CHANNELS,
    ...ENTERTAINMENT_CHANNELS,
  ]
}

export default {
  CCTV_CHANNELS,
  SATELLITE_CHANNELS,
  NEWS_CHANNELS_24_7,
  FINANCE_CHANNELS,
  TECH_CHANNELS,
  ENTERTAINMENT_CHANNELS,
  CHINA_CHANNEL_REGIONS,
  getDefaultChinaLiveChannels,
  getAllOptionalChinaLiveChannels,
}
