import type { AudienceTag, ExplorePlace, PlaceCategory } from '../types/travel'
import { haversineKm } from './format'

export const AUDIENCE_META: Record<AudienceTag, { label: string; emoji: string }> = {
  all: { label: '全部人群', emoji: '✦' },
  family: { label: '亲子家庭', emoji: '👨‍👩‍👧' },
  couple: { label: '情侣约会', emoji: '♡' },
  solo: { label: '独行慢旅', emoji: '☕' },
  senior: { label: '长辈休闲', emoji: '🌿' },
  photo: { label: '摄影出片', emoji: '📷' },
  foodie: { label: '美食老饕', emoji: '🍜' },
}

export const CURATED_EXPLORE_PLACES: ExplorePlace[] = [
  // Kyoto & Kansai curated
  {
    id: 'exp-ky-1',
    title: '一兰 / 祇园鸭肉拉面 麺屋 猪一',
    subtitle: '米其林必比登推荐 · 清透柚子高汤',
    category: 'food',
    lat: 35.0029,
    lng: 135.7687,
    address: '京都市下京区惠美须之町528',
    cuisine: '和风拉面',
    rating: 4.7,
    audiences: ['foodie', 'solo', 'couple'],
    notes: '招牌白酱油和牛拉面搭配现磨山椒与柚子皮，建议避开饭点或提前取号。',
    source: 'curated',
  },
  {
    id: 'exp-ky-2',
    title: '菊乃井露庵 · 京怀石午餐',
    subtitle: '四季旬味与静谧木格包间',
    category: 'food',
    lat: 35.0046,
    lng: 135.7702,
    address: '京都市下京区木屋町通四条下る',
    cuisine: '京怀石',
    rating: 4.8,
    audiences: ['couple', 'senior', 'foodie'],
    notes: '适合长辈或纪念日约会，食材随京都四季更替，需提前预约。',
    source: 'curated',
  },
  {
    id: 'exp-ky-3',
    title: '京都铁路博物馆',
    subtitle: '蒸汽机车与互动驾驶体验馆',
    category: 'sight',
    lat: 34.987,
    lng: 135.7429,
    address: '京都市下京区观喜寺町',
    rating: 4.6,
    audiences: ['family', 'senior', 'photo'],
    notes: '室内外平缓宽敞，小孩可以体验蒸汽小火车，长辈也能悠闲参观复古车厢。',
    source: 'curated',
  },
  {
    id: 'exp-ky-4',
    title: '京都水族馆 · 梅小路公园',
    subtitle: '巨型大鲵水槽与草坪野餐',
    category: 'nature',
    lat: 34.9877,
    lng: 135.7478,
    address: '京都市下京区观喜寺町35-1',
    rating: 4.5,
    audiences: ['family', 'couple'],
    notes: '全馆无障碍动线极佳，出来就是梅小路公园大片草坪，适合带娃慢逛半天。',
    source: 'curated',
  },
  {
    id: 'exp-ky-5',
    title: 'Kurasu Kyoto 独立手冲咖啡',
    subtitle: '京都站旁的极简烘焙名店',
    category: 'food',
    lat: 34.9882,
    lng: 135.7544,
    address: '京都市下京区东油小路町552',
    cuisine: '精品咖啡',
    rating: 4.7,
    audiences: ['solo', 'photo', 'foodie'],
    notes: ' matcha espresso tonic 与手冲浅烘拼配非常出色，适合出发前买一杯。',
    source: 'curated',
  },
  {
    id: 'exp-ky-6',
    title: '鸭川三角洲 · 跳乌龟石',
    subtitle: '夕阳野餐与当地人散步河岸',
    category: 'nature',
    lat: 35.0299,
    lng: 135.7721,
    address: '京都市左京区下鸭宫河町',
    rating: 4.8,
    audiences: ['family', 'couple', 'solo', 'senior', 'photo'],
    notes: '视野开阔平坦，黄昏时常有学生弹吉他，是体验京都日常感最棒的角落。',
    source: 'curated',
  },
  {
    id: 'exp-ky-7',
    title: '中村藤吉平等院店 / 宇治川',
    subtitle: '临水百年抹茶甜品老铺',
    category: 'food',
    lat: 34.8902,
    lng: 135.8087,
    address: '京都府宇治市宇治莲华5-1',
    cuisine: '抹茶甜品',
    rating: 4.7,
    audiences: ['couple', 'senior', 'foodie', 'photo'],
    notes: '窗外正对宇治川缓流，生茶果冻与抹茶荞麦面都很值得一试。',
    source: 'curated',
  },
  {
    id: 'exp-ky-8',
    title: '京都 BAL · 丸善书店与买手层',
    subtitle: '复古爵士氛围与设计百货',
    category: 'shop',
    lat: 35.0076,
    lng: 135.7689,
    address: '京都市中京区河原町通三条下る',
    rating: 4.6,
    audiences: ['solo', 'couple', 'photo'],
    notes: '雨天备案首选，地下丸善书店藏书极丰，楼上还有优雅的咖啡角。',
    source: 'curated',
  },
  // Iceland curated
  {
    id: 'exp-ic-1',
    title: 'Brauð & Co 肉桂卷烘焙店',
    subtitle: '雷克雅未克彩绘屋人气面包房',
    category: 'food',
    lat: 64.1456,
    lng: 21.9301 * -1,
    address: 'Frakkastígur 16, Reykjavík',
    cuisine: '北欧烘焙',
    rating: 4.8,
    audiences: ['foodie', 'family', 'solo', 'photo'],
    notes: '清晨刚出炉的香草肉桂卷外酥内软，是冰岛公路出发前的幸福补给。',
    source: 'curated',
  },
  {
    id: 'exp-ic-2',
    title: 'Sky Lagoon 天空地热温泉',
    subtitle: '北大西洋海崖无边际温泉',
    category: 'stay',
    lat: 64.1157,
    lng: -21.9544,
    address: 'Vesturvör 44-48, Kópavogur',
    rating: 4.9,
    audiences: ['couple', 'senior', 'photo'],
    notes: '七步北欧冷热仪式配海景落地窗桑拿，人比蓝湖少且极具质感。',
    source: 'curated',
  },
  // Tokyo curated
  {
    id: 'exp-tk-1',
    title: '上野动物园 & 国立西洋美术馆',
    subtitle: '柯布西耶世界遗产建筑与绿荫大道',
    category: 'sight',
    lat: 35.7154,
    lng: 139.7758,
    address: '东京都台东区上野公园',
    rating: 4.7,
    audiences: ['family', 'senior', 'photo', 'solo'],
    notes: '园内平缓绿树成荫，既适合亲子游览也适合长辈散步看展。',
    source: 'curated',
  },
  {
    id: 'exp-tk-2',
    title: 'Bills 七里滨 · 海景松饼',
    subtitle: '俯瞰湘南海岸的早午餐名店',
    category: 'food',
    lat: 35.3052,
    lng: 139.5086,
    address: '神奈川县镰仓市七里ガ浜1-1-1',
    cuisine: '海景早午餐',
    rating: 4.6,
    audiences: ['couple', 'foodie', 'photo'],
    notes: '里科塔松饼搭配窗外江之岛海天一色，推荐靠海露台位。',
    source: 'curated',
  },
]

function guessAudience(category: PlaceCategory, tags: Record<string, string>): AudienceTag[] {
  const res: AudienceTag[] = []
  if (category === 'food') res.push('foodie', 'solo')
  if (category === 'nature') res.push('family', 'senior', 'photo')
  if (category === 'sight') res.push('photo', 'couple')
  if (category === 'shop') res.push('solo', 'couple')
  if (tags.wheelchair === 'yes') {
    if (!res.includes('senior')) res.push('senior')
    if (!res.includes('family')) res.push('family')
  }
  return res.length ? res : ['solo', 'couple']
}

/**
 * Live OpenStreetMap Overpass API query for real nearby restaurants, cafes, sights, parks & shops.
 */
export async function searchNearbyPlacesOverpass(
  lat: number,
  lng: number,
  category: PlaceCategory | 'all',
  radiusMeters = 3500,
): Promise<ExplorePlace[]> {
  const clauses: string[] = []
  if (category === 'all' || category === 'food') {
    clauses.push(
      `node["amenity"~"restaurant|cafe|bakery"](around:${radiusMeters},${lat},${lng});`,
    )
  }
  if (category === 'all' || category === 'sight') {
    clauses.push(
      `node["tourism"~"attraction|museum|viewpoint|gallery"](around:${radiusMeters},${lat},${lng});`,
    )
  }
  if (category === 'all' || category === 'nature') {
    clauses.push(`node["leisure"~"park|garden"](around:${radiusMeters},${lat},${lng});`)
  }
  if (category === 'all' || category === 'shop') {
    clauses.push(`node["shop"~"books|gift|department_store|mall"](around:${radiusMeters},${lat},${lng});`)
  }

  if (!clauses.length) return []

  const query = `[out:json][timeout:10];(${clauses.join('')});out body 24;`

  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 8000)
    const res = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      body: `data=${encodeURIComponent(query)}`,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      signal: controller.signal,
    })
    clearTimeout(timer)
    if (!res.ok) return []
    const data = await res.json()
    const elements = Array.isArray(data?.elements) ? data.elements : []

    return elements
      .filter((el: { tags?: Record<string, string> }) => el.tags?.name || el.tags?.['name:zh'] || el.tags?.['name:en'])
      .slice(0, 18)
      .map((el: { id: number; lat: number; lon: number; tags: Record<string, string> }) => {
        const t = el.tags
        const cat: PlaceCategory = t.amenity
          ? 'food'
          : t.leisure
            ? 'nature'
            : t.shop
              ? 'shop'
              : 'sight'
        const name = t['name:zh'] || t.name || t['name:en']
        const dist = Math.round(haversineKm(lat, lng, el.lat, el.lon) * 10) / 10
        return {
          id: `osm-${el.id}`,
          title: name,
          subtitle: t.cuisine || t.tourism || t.amenity || t.leisure || '周边实景地点',
          category: cat,
          lat: el.lat,
          lng: el.lon,
          cuisine: t.cuisine,
          openingHours: t.opening_hours,
          address: [t['addr:city'], t['addr:street'], t['addr:housenumber']].filter(Boolean).join(' ') || undefined,
          audiences: guessAudience(cat, t),
          notes: t.description || (t.opening_hours ? `营业时间：${t.opening_hours}` : '来自 OpenStreetMap 实时周边检索。'),
          source: 'osm_live' as const,
          distanceKm: dist,
        }
      })
  } catch {
    return []
  }
}

/**
 * Live geocoding search via OpenStreetMap Nominatim for Route Finder & place search.
 */
export async function searchGeocodeNominatim(query: string): Promise<
  {
    title: string
    subtitle: string
    lat: number
    lng: number
    bounds?: [[number, number], [number, number]]
  }[]
> {
  const q = query.trim()
  if (!q) return []
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&limit=6&q=${encodeURIComponent(q)}`,
      { headers: { 'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8' } },
    )
    if (!res.ok) return []
    const items = await res.json()
    return (Array.isArray(items) ? items : []).map(
      (it: {
        display_name: string
        lat: string
        lon: string
        boundingbox?: [string, string, string, string]
      }) => {
        const parts = it.display_name.split(',')
        let bounds: [[number, number], [number, number]] | undefined
        if (it.boundingbox && it.boundingbox.length === 4) {
          const [south, north, west, east] = it.boundingbox.map(Number)
          if (![south, north, west, east].some(isNaN)) {
            bounds = [
              [south, west],
              [north, east],
            ]
          }
        }
        return {
          title: parts[0].trim(),
          subtitle: parts.slice(1, 3).join(' · ').trim(),
          lat: parseFloat(it.lat),
          lng: parseFloat(it.lon),
          bounds,
        }
      },
    )
  } catch {
    return []
  }
}
