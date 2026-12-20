import type { CoverPresetId, CrayonColorId, StagePaletteMeta } from '../types/fold';

export interface CoverPresetMeta {
  id: CoverPresetId;
  name: string;
  hex: string;
  /** Soft secondary tint for subtle organic paper-dot stippling */
  dotHex: string;
}

/**
 * F04 终审定稿：参考 Notion 的 5 款高级大地纯色预设封面
 */
export const COVER_PRESETS: CoverPresetMeta[] = [
  { id: 'terracotta', name: '暖陶土', hex: '#D47C5E', dotHex: 'rgba(255, 250, 242, 0.16)' },
  { id: 'sage', name: '松烟绿', hex: '#788B75', dotHex: 'rgba(255, 250, 242, 0.14)' },
  { id: 'slate', name: '青黛蓝', hex: '#5C758A', dotHex: 'rgba(255, 250, 242, 0.14)' },
  { id: 'sand', name: '暖沙褐', hex: '#CBBBA4', dotHex: 'rgba(255, 252, 247, 0.22)' },
  { id: 'obsidian', name: '炭黑曜', hex: '#3A3530', dotHex: 'rgba(255, 250, 242, 0.12)' },
];

export function getCoverPresetMeta(id: CoverPresetId): CoverPresetMeta {
  return COVER_PRESETS.find((c) => c.id === id) ?? COVER_PRESETS[0];
}

export interface CrayonColorMeta {
  id: CrayonColorId;
  name: string;
  /** Solid swatch dot color for V3 pill & 7-dot popover */
  swatch: string;
  /** Translucent hand-drawn crayon wash on light paper (燕麦 / 柔粉陶) */
  lightWash: string;
  /** Translucent luminous wash on dark skins (黑曜石 M19 / 松烟 M17) */
  darkWash: string;
}

/**
 * F07 终审定稿：7 款哑光矿物大地蜡笔高光色（V3 单色豆折叠 + 向上展开 7 色圆豆泡）
 */
export const CRAYON_COLORS: CrayonColorMeta[] = [
  {
    id: 'terracotta',
    name: '陶土',
    swatch: '#D97757',
    lightWash: 'rgba(217, 119, 87, 0.24)',
    darkWash: 'rgba(217, 119, 87, 0.34)',
  },
  {
    id: 'sage',
    name: '松烟',
    swatch: '#7B9478',
    lightWash: 'rgba(123, 148, 120, 0.26)',
    darkWash: 'rgba(143, 174, 140, 0.32)',
  },
  {
    id: 'amber',
    name: '琥珀',
    swatch: '#E1C568',
    lightWash: 'rgba(225, 197, 104, 0.36)',
    darkWash: 'rgba(225, 197, 104, 0.30)',
  },
  {
    id: 'slate',
    name: '青黛',
    swatch: '#6B8CA3',
    lightWash: 'rgba(107, 140, 163, 0.24)',
    darkWash: 'rgba(125, 162, 188, 0.32)',
  },
  {
    id: 'lotus',
    name: '藕荷',
    swatch: '#C99AA0',
    lightWash: 'rgba(201, 154, 160, 0.28)',
    darkWash: 'rgba(212, 162, 169, 0.32)',
  },
  {
    id: 'plum',
    name: '暮紫',
    swatch: '#9D8FB2',
    lightWash: 'rgba(157, 143, 178, 0.26)',
    darkWash: 'rgba(173, 158, 196, 0.32)',
  },
  {
    id: 'ochre',
    name: '赭石',
    swatch: '#BC8C69',
    lightWash: 'rgba(188, 140, 105, 0.26)',
    darkWash: 'rgba(204, 154, 118, 0.32)',
  },
];

export function getCrayonMeta(id: CrayonColorId): CrayonColorMeta {
  return CRAYON_COLORS.find((c) => c.id === id) ?? CRAYON_COLORS[0];
}

export function getCrayonWash(id: CrayonColorId, isDark: boolean): string {
  const meta = getCrayonMeta(id);
  return isDark ? meta.darkWash : meta.lightWash;
}

/**
 * 精准中英文分句引擎：把文本切分为独立的句子片段（100% 保留原始标点与换行符），
 * 供「笔触」模式大拇指轻点单句施加加粗 / 7 色高光。
 */
export function splitIntoSentences(text: string): string[] {
  if (!text) return [];
  const pieces: string[] = [];
  const regex = /[^。！？!?\n]+[。！？!?]*|\n+/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    pieces.push(match[0]);
  }
  return pieces.length > 0 ? pieces : [text];
}

export interface EditorPalette {
  isDark: boolean;
  paperBg: string;
  cardBg: string;
  cardBorder: string;
  ink: string;
  muted: string;
  subtleBg: string;
  pillBg: string;
  pillBorder: string;
  primaryBtnBg: string;
  primaryBtnText: string;
  accent: string;
  backdrop: string;
  handleBg: string;
  divider: string;
  dangerText: string;
  todoCheckBg: string;
  todoCheckText: string;
  quoteWatermark: string;
}

/**
 * 严格遵循审美红线：精修台底色 100% 同步当前主舞台皮肤（燕麦 / 柔粉陶 / 松烟绿 / 黑曜石等），
 * 绝不擅自换底色！
 */
export function buildEditorPalette(skin: StagePaletteMeta): EditorPalette {
  if (skin.bg === '#181715') {
    // M19 / W19 黑曜石深夜皮肤（对齐 F12 终审图）
    return {
      isDark: true,
      paperBg: '#181715',
      cardBg: '#23211E',
      cardBorder: 'rgba(244, 242, 236, 0.12)',
      ink: '#F4F2EC',
      muted: 'rgba(244, 242, 236, 0.54)',
      subtleBg: '#262420',
      pillBg: 'rgba(244, 242, 236, 0.08)',
      pillBorder: 'rgba(244, 242, 236, 0.14)',
      primaryBtnBg: '#F4F2EC',
      primaryBtnText: '#181715',
      accent: '#D97757',
      backdrop: 'rgba(8, 7, 6, 0.68)',
      handleBg: 'rgba(244, 242, 236, 0.24)',
      divider: 'rgba(244, 242, 236, 0.10)',
      dangerText: '#E57A6B',
      todoCheckBg: '#F4F2EC',
      todoCheckText: '#181715',
      quoteWatermark: 'rgba(244, 242, 236, 0.14)',
    };
  }

  if (skin.bg === '#788B75') {
    // M17 / W17 松烟鼠尾草深绿皮肤
    return {
      isDark: true,
      paperBg: '#788B75',
      cardBg: '#6B7E68',
      cardBorder: 'rgba(250, 249, 245, 0.20)',
      ink: '#FAF9F5',
      muted: 'rgba(250, 249, 245, 0.72)',
      subtleBg: 'rgba(250, 249, 245, 0.11)',
      pillBg: 'rgba(250, 249, 245, 0.14)',
      pillBorder: 'rgba(250, 249, 245, 0.22)',
      primaryBtnBg: '#FAF9F5',
      primaryBtnText: '#2A3529',
      accent: '#FAF9F5',
      backdrop: 'rgba(24, 30, 23, 0.56)',
      handleBg: 'rgba(250, 249, 245, 0.35)',
      divider: 'rgba(250, 249, 245, 0.16)',
      dangerText: '#FFD0C4',
      todoCheckBg: '#FAF9F5',
      todoCheckText: '#2A3529',
      quoteWatermark: 'rgba(250, 249, 245, 0.18)',
    };
  }

  if (skin.bg === '#E3BEB2') {
    // M16 / W16 柔粉陶皮肤
    return {
      isDark: false,
      paperBg: '#E8C7BC',
      cardBg: '#F6E8E2',
      cardBorder: 'rgba(31, 30, 29, 0.13)',
      ink: '#1A1917',
      muted: '#66524B',
      subtleBg: 'rgba(250, 249, 245, 0.48)',
      pillBg: 'rgba(250, 249, 245, 0.62)',
      pillBorder: 'rgba(31, 30, 29, 0.12)',
      primaryBtnBg: '#1A1917',
      primaryBtnText: '#FAF9F5',
      accent: '#B64F31',
      backdrop: 'rgba(28, 22, 20, 0.38)',
      handleBg: 'rgba(31, 30, 29, 0.20)',
      divider: 'rgba(31, 30, 29, 0.10)',
      dangerText: '#B5402E',
      todoCheckBg: '#1A1917',
      todoCheckText: '#FAF9F5',
      quoteWatermark: 'rgba(31, 30, 29, 0.14)',
    };
  }

  // 默认燕麦纸（M11–M15, M18, M20 / W11–W15, W18, W20 — 对齐 F01–F11 终审图）
  return {
    isDark: false,
    paperBg: '#F1EDE4',
    cardBg: '#FAF9F5',
    cardBorder: '#E2DCCE',
    ink: '#1A1917',
    muted: '#7B7469',
    subtleBg: '#EAE4D7',
    pillBg: '#FAF9F5',
    pillBorder: '#DDD6C7',
    primaryBtnBg: '#1A1917',
    primaryBtnText: '#FAF9F5',
    accent: '#D97757',
    backdrop: 'rgba(24, 23, 21, 0.42)',
    handleBg: 'rgba(26, 25, 23, 0.16)',
    divider: '#E4DEC9',
    dangerText: '#C24D3A',
    todoCheckBg: '#1A1917',
    todoCheckText: '#FAF9F5',
    quoteWatermark: 'rgba(94, 124, 99, 0.22)',
  };
}
