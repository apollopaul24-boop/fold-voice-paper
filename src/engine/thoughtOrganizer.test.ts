import { describe, it, expect } from 'vitest';
import {
  buildLocalDualProposals,
  cleanSpokenChinese,
  detectLiveHints,
  extractDueLabel,
} from './thoughtOrganizer';
import { MIC_SKINS, getSkinMeta } from './micSkins';
import { WRITE_SKINS, getWriteSkinMeta, getWriteFoleyStyle } from './writeSkins';
import { TODO_EMBLEMS, IDEA_EMBLEMS, getTodoEmblemMeta, getIdeaEmblemMeta } from './emblemArt';
import type { IdeaEmblemId, MicSkinId, TodoEmblemId, WriteSkinId } from '../types/fold';

describe('thoughtOrganizer (Dual Proposal Engine)', () => {
  it('removes spoken Chinese filler words cleanly', () => {
    const cleaned = cleanSpokenChinese('呃，那个，明天下午记得去取干洗衣服，嗯就是说别忘了');
    expect(cleaned).not.toMatch(/^(呃|嗯|那个)/);
    expect(cleaned).toContain('明天下午记得去取干洗衣服');
  });

  it('extracts crisp time pills from spoken Chinese', () => {
    expect(extractDueLabel('明天上午十点记得给房东转水电费')).toBe('明天 10:00');
    expect(extractDueLabel('明天下午三点半开会')).toBe('明天 15:30');
    expect(extractDueLabel('周五下午去取干洗店大衣')).toBe('周五下午');
    expect(extractDueLabel('周末早起去买肉桂卷')).toBe('周末');
  });

  it('generates two distinctly structured proposals (Todo vs Idea) from one utterance', () => {
    const dual = buildLocalDualProposals(
      '明天上午十点记得给房东转水电费，别又拖到周末',
      'M11',
      'aud_test_1',
      9
    );

    expect(dual.recommended).toBe('todo');
    expect(dual.todo.category).toBe('todo');
    expect(dual.todo.dueLabel).toBe('明天 10:00');
    expect(dual.todo.content).toBe('给房东转水电费');
    expect(dual.todo.todos.length).toBeGreaterThanOrEqual(1);
    expect(dual.todo.audioId).toBe('aud_test_1');

    expect(dual.idea.category).toBe('idea');
    expect(dual.idea.title).toBeTruthy();
    expect(dual.idea.todos).toEqual([]);
    expect(dual.idea.audioId).toBe('aud_test_1');
  });

  it('skips redundant title for short reflective lines', () => {
    const shortDual = buildLocalDualProposals('大风刮过', 'M11');
    expect(shortDual.idea.title).toBeUndefined();
    expect(shortDual.idea.content).toBe('大风刮过。');
  });

  it('distills an editorial title for reflective utterances', () => {
    const dual = buildLocalDualProposals(
      '刚才散步突然想到——安静的界面不是什么都不做，而是把注意力还给此刻',
      'M19'
    );
    expect(dual.recommended).toBe('idea');
    expect(dual.idea.title).toContain('安静的界面');
    expect(dual.todo.category).toBe('todo');
  });

  it('detects live hints for todo and idea', () => {
    expect(detectLiveHints('明天记得买咖啡豆')).toEqual({
      hasTodo: true,
      hasIdea: false,
    });
    expect(detectLiveHints('刚才想到一个好设计点子')).toEqual({
      hasTodo: false,
      hasIdea: true,
    });
  });
});

describe('MIC_SKINS (M11-M20)', () => {
  it('provides all 10 Claude-style microphone skins from M11 to M20', () => {
    const expectedIds: MicSkinId[] = ['M11', 'M12', 'M13', 'M14', 'M15', 'M16', 'M17', 'M18', 'M19', 'M20'];
    expect(MIC_SKINS.map((s) => s.id)).toEqual(expectedIds);

    for (const skin of MIC_SKINS) {
      expect(skin.name.length).toBeGreaterThan(2);
      expect(skin.bg).toMatch(/^#/);
      expect(getSkinMeta(skin.id).id).toBe(skin.id);
    }
  });
});

describe('WRITE_SKINS (W11-W20)', () => {
  it('provides all 10 Claude-style stationery skins from W11 to W20', () => {
    const expectedIds: WriteSkinId[] = ['W11', 'W12', 'W13', 'W14', 'W15', 'W16', 'W17', 'W18', 'W19', 'W20'];
    expect(WRITE_SKINS.map((s) => s.id)).toEqual(expectedIds);

    for (const skin of WRITE_SKINS) {
      expect(skin.name.length).toBeGreaterThan(2);
      expect(skin.bg).toMatch(/^#/);
      expect(getWriteSkinMeta(skin.id).id).toBe(skin.id);
    }

    expect(getWriteSkinMeta('W16').bg).toBe('#E3BEB2');
    expect(getWriteSkinMeta('W17').bg).toBe('#788B75');
    expect(getWriteSkinMeta('W19').isDark).toBe(true);
    expect(getWriteFoleyStyle('W20')).toBe('typewriter');
    expect(getWriteFoleyStyle('W12')).toBe('pencil');
    expect(getWriteFoleyStyle('W11')).toBe('pen');
  });
});

describe('EMBLEMS (T01-T10 & I01-I10)', () => {
  it('provides all 10 Todo and 10 Idea hand-drawn emblems', () => {
    const expectedTodo: TodoEmblemId[] = ['T01', 'T02', 'T03', 'T04', 'T05', 'T06', 'T07', 'T08', 'T09', 'T10'];
    const expectedIdea: IdeaEmblemId[] = ['I01', 'I02', 'I03', 'I04', 'I05', 'I06', 'I07', 'I08', 'I09', 'I10'];
    expect(TODO_EMBLEMS.map((e) => e.id)).toEqual(expectedTodo);
    expect(IDEA_EMBLEMS.map((e) => e.id)).toEqual(expectedIdea);
    expect(getTodoEmblemMeta('T01').name).toBeTruthy();
    expect(getIdeaEmblemMeta('I01').name).toBeTruthy();
  });
});
