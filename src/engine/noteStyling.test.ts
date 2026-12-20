import { describe, expect, it } from 'vitest';
import {
  buildEditorPalette,
  COVER_PRESETS,
  CRAYON_COLORS,
  getCoverPresetMeta,
  getCrayonWash,
  splitIntoSentences,
} from './noteStyling';
import { buildLocalPolishPreview } from './cloudPolish';
import { getSkinMeta } from './micSkins';

describe('noteStyling (N05 Cover Presets, 7 Crayon Colors, Sentence Splitter & Skin Sync)', () => {
  it('provides exactly 5 Notion-style matte earth cover presets', () => {
    expect(COVER_PRESETS.map((p) => p.id)).toEqual(['terracotta', 'sage', 'slate', 'sand', 'obsidian']);
    expect(getCoverPresetMeta('sage').hex).toBe('#788B75');
    expect(getCoverPresetMeta('terracotta').name).toBe('暖陶土');
  });

  it('provides 7 matte mineral crayon colors with distinct light and dark washes', () => {
    expect(CRAYON_COLORS.map((c) => c.id)).toEqual([
      'terracotta',
      'sage',
      'amber',
      'slate',
      'lotus',
      'plum',
      'ochre',
    ]);
    for (const c of CRAYON_COLORS) {
      const light = getCrayonWash(c.id, false);
      const dark = getCrayonWash(c.id, true);
      expect(light).toMatch(/^rgba\(/);
      expect(dark).toMatch(/^rgba\(/);
      expect(light).not.toBe(dark);
    }
  });

  it('splits Chinese & multiline text into tappable sentences without losing a single character', () => {
    const sample = '前段柑橘与白花香一下子打开了，尾韵干净不涩。周末一定要早起再试一次 1:15 粉水比！\n下次试试冰手冲？';
    const pieces = splitIntoSentences(sample);
    expect(pieces.length).toBeGreaterThanOrEqual(3);
    expect(pieces.join('')).toBe(sample);
  });

  it('strictly synchronizes editor background with active stage skin (Oat, Blush, Sage, Obsidian)', () => {
    const oat = buildEditorPalette(getSkinMeta('M11'));
    expect(oat.isDark).toBe(false);
    expect(oat.paperBg).toBe('#F1EDE4');

    const blush = buildEditorPalette(getSkinMeta('M16'));
    expect(blush.isDark).toBe(false);
    expect(blush.paperBg).toBe('#E8C7BC');

    const sage = buildEditorPalette(getSkinMeta('M17'));
    expect(sage.isDark).toBe(true);
    expect(sage.paperBg).toBe('#788B75');

    const obsidian = buildEditorPalette(getSkinMeta('M19'));
    expect(obsidian.isDark).toBe(true);
    expect(obsidian.paperBg).toBe('#181715');
  });

  it('builds restrained offline fallback previews for condense, steps, and title actions', () => {
    const condensed = buildLocalPolishPreview(
      'condense',
      '呃那个就是说我觉得下午开会其实不用做那么多PPT，直接把三个核心问题写纸上聊就行'
    );
    expect(condensed.source).toBe('local');
    expect(condensed.content).toContain('下午开会');
    expect(condensed.content).not.toMatch(/^呃/);

    const steps = buildLocalPolishPreview('steps', '给房东转水电费，顺便去裁缝铺取冬天大衣，再去买两个肉桂卷');
    expect(steps.todos && steps.todos.length).toBeGreaterThanOrEqual(2);

    const titled = buildLocalPolishPreview('title', '留白才是界面真正让人喘口气的呼吸感所在');
    expect(titled.title).toBeTruthy();
    expect((titled.title ?? '').length).toBeLessThanOrEqual(16);
  });
});
