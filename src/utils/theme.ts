export type ThemeMode = 'light' | 'dark' | 'system'

export type AccentId = 'navy' | 'teal' | 'coral' | 'indigo' | 'emerald' | 'plum'

export interface AccentPreset {
  id: AccentId
  label: string
  primary: string
  hover: string
  soft: string
  darkPrimary: string
  darkHover: string
  darkSoft: string
}

export const ACCENT_PRESETS: AccentPreset[] = [
  {
    id: 'navy',
    label: '深蓝色',
    primary: '#1D4E89',
    hover: '#163D6B',
    soft: 'rgba(29, 78, 137, 0.12)',
    darkPrimary: '#4A89DC',
    darkHover: '#629BE6',
    darkSoft: 'rgba(74, 137, 220, 0.2)',
  },
  {
    id: 'teal',
    label: '海岸青',
    primary: '#0F6B66',
    hover: '#0B5450',
    soft: 'rgba(15, 107, 102, 0.11)',
    darkPrimary: '#2BA69E',
    darkHover: '#3EBDB5',
    darkSoft: 'rgba(43, 166, 158, 0.2)',
  },
  {
    id: 'coral',
    label: '落日珊瑚',
    primary: '#C95D3A',
    hover: '#B04D2D',
    soft: 'rgba(201, 93, 58, 0.12)',
    darkPrimary: '#E5805E',
    darkHover: '#EC9578',
    darkSoft: 'rgba(229, 128, 94, 0.2)',
  },
  {
    id: 'indigo',
    label: '靛青蓝',
    primary: '#3B4CCA',
    hover: '#2F3EB0',
    soft: 'rgba(59, 76, 202, 0.12)',
    darkPrimary: '#7686F0',
    darkHover: '#8E9BF5',
    darkSoft: 'rgba(118, 134, 240, 0.22)',
  },
  {
    id: 'emerald',
    label: '松林绿',
    primary: '#1E6F5C',
    hover: '#175849',
    soft: 'rgba(30, 111, 92, 0.11)',
    darkPrimary: '#3DA58B',
    darkHover: '#52BA9F',
    darkSoft: 'rgba(61, 165, 139, 0.2)',
  },
  {
    id: 'plum',
    label: '暮色梅',
    primary: '#8C4A6B',
    hover: '#733B57',
    soft: 'rgba(140, 74, 107, 0.12)',
    darkPrimary: '#C57CA0',
    darkHover: '#D492B2',
    darkSoft: 'rgba(197, 124, 160, 0.2)',
  },
]

const KEY_THEME = 'travelbeaver_theme_mode_v1'
const KEY_ACCENT = 'travelbeaver_accent_id_v1'

export function loadThemeMode(): ThemeMode {
  try {
    const v = localStorage.getItem(KEY_THEME)
    if (v === 'light' || v === 'dark' || v === 'system') return v
  } catch {
    // ignore storage errors
  }
  return 'light'
}

export function loadAccentId(): AccentId {
  try {
    const v = localStorage.getItem(KEY_ACCENT)
    if (ACCENT_PRESETS.some((p) => p.id === v)) return v as AccentId
  } catch {
    // ignore storage errors
  }
  return 'navy'
}

export function resolveEffectiveTheme(mode: ThemeMode): 'light' | 'dark' {
  if (mode === 'system') {
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  }
  return mode
}

export function applyTheme(mode: ThemeMode, accentId: AccentId): void {
  const effective = resolveEffectiveTheme(mode)
  const preset = ACCENT_PRESETS.find((p) => p.id === accentId) || ACCENT_PRESETS[0]
  const root = document.documentElement

  root.dataset.theme = effective
  root.dataset.accent = preset.id

  const primary = effective === 'dark' ? preset.darkPrimary : preset.primary
  const hover = effective === 'dark' ? preset.darkHover : preset.hover
  const soft = effective === 'dark' ? preset.darkSoft : preset.soft

  root.style.setProperty('--accent-terracotta', primary)
  root.style.setProperty('--accent-terracotta-hover', hover)
  root.style.setProperty('--accent-terracotta-soft', soft)

  const metaTheme = document.querySelector('meta[name="theme-color"]')
  if (metaTheme) {
    metaTheme.setAttribute('content', effective === 'dark' ? '#0F1419' : primary)
  }
}

export function saveThemeMode(mode: ThemeMode): void {
  try {
    localStorage.setItem(KEY_THEME, mode)
  } catch {
    // ignore
  }
  applyTheme(mode, loadAccentId())
}

export function saveAccentId(accentId: AccentId): void {
  try {
    localStorage.setItem(KEY_ACCENT, accentId)
  } catch {
    // ignore
  }
  applyTheme(loadThemeMode(), accentId)
}

export function initTheme(): void {
  applyTheme(loadThemeMode(), loadAccentId())
  window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', () => {
    if (loadThemeMode() === 'system') {
      applyTheme('system', loadAccentId())
    }
  })
}
