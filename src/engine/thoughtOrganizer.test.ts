import { describe, it, expect } from 'vitest';
import {
  buildLocalDualProposals,
  cleanSpokenChinese,
  convertNoteCategory,
  detectLiveHints,
  extractDueLabel,
  extractTimeTrigger,
  resolvePresetDue,
} from './thoughtOrganizer';
import { buildNoteIcsContent, formatDueBadge } from '../utils/icsExport';
import { MIC_SKINS, getSkinMeta } from './micSkins';
import { WRITE_SKINS, getWriteSkinMeta, getWriteFoleyStyle } from './writeSkins';
import { TODO_EMBLEMS, IDEA_EMBLEMS, getTodoEmblemMeta, getIdeaEmblemMeta } from './emblemArt';
import { getTimeSlot, pickGreetingForVisit, TIME_GREETINGS } from './timeGreetings';
import type { IdeaEmblemId, MicSkinId, TodoEmblemId, WriteSkinId } from '../types/fold';

describe('thoughtOrganizer (Tri-State Memo / Todo / Idea & Time Trigger Engine)', () => {
  const FIXED_NOW = new Date(2026, 11, 20, 14, 0, 0, 0).getTime(); // 2026-12-20 14:00:00

  it('removes spoken Chinese filler words cleanly', () => {
    const cleaned = cleanSpokenChinese('呃，那个，明天下午记得去取干洗衣服，嗯就是说别忘了');
    expect(cleaned).not.toMatch(/^(呃|嗯|那个)/);
    expect(cleaned).toContain('明天下午记得去取干洗衣服');
  });

  it('parses relative short spoken reminders ("等一下" -> +5 min, "半小时后" -> +30 min)', () => {
    const soon = extractTimeTrigger('等一下提醒我煮咖啡', FIXED_NOW);
    expect(soon).toBeDefined();
    expect(soon?.dueAt).toBe(FIXED_NOW + 5 * 60_000);
    expect(soon?.dueLabel).toBe('5分钟后 · 14:05');

    const halfHr = extractTimeTrigger('半小时后开产品同步会', FIXED_NOW);
    expect(halfHr?.dueAt).toBe(FIXED_NOW + 30 * 60_000);
    expect(halfHr?.dueLabel).toBe('半小时后 · 14:30');

    const tenMin = extractTimeTrigger('十分钟后记得关火', FIXED_NOW);
    expect(tenMin?.dueAt).toBe(FIXED_NOW + 10 * 60_000);
    expect(tenMin?.dueLabel).toBe('10分钟后 · 14:10');
  });

  it('extracts crisp absolute time pills from spoken Chinese', () => {
    expect(extractDueLabel('明天上午十点记得给房东转水电费', FIXED_NOW)).toBe('明天 10:00');
    expect(extractDueLabel('明天上午 10:00 开会', FIXED_NOW)).toBe('明天 10:00');
    expect(extractDueLabel('明天下午三点半开会', FIXED_NOW)).toBe('明天 15:30');
    expect(extractDueLabel('周五下午去取干洗店大衣', FIXED_NOW)).toBe('周五下午');
    expect(extractDueLabel('周末早起去买肉桂卷', FIXED_NOW)).toBe('周末');
  });

  it('defaults untimed utterances to calm Memo (随记) instead of aggressive Todo', () => {
    const dual = buildLocalDualProposals('楼下拐角新开的烘焙店肉桂卷特别香', 'M11', 'aud_memo_1', 6, FIXED_NOW);

    expect(dual.hasTimeTrigger).toBe(false);
    expect(dual.recommended).toBe('memo');
    expect(dual.primary.category).toBe('memo');
    expect(dual.primary.dueLabel).toBeUndefined();
    expect(dual.primary.dueAt).toBeUndefined();
    expect(dual.primary.todos).toEqual([]);
    expect(dual.primary.audioId).toBe('aud_memo_1');

    expect(dual.idea.category).toBe('idea');
    expect(dual.idea.audioId).toBe('aud_memo_1');
  });

  it('automatically elevates utterances with any time cue to Todo (待办)', () => {
    const dual = buildLocalDualProposals(
      '明天上午十点记得给房东转水电费，别又拖到周末',
      'M11',
      'aud_test_1',
      9,
      FIXED_NOW
    );

    expect(dual.hasTimeTrigger).toBe(true);
    expect(dual.recommended).toBe('todo');
    expect(dual.primary.category).toBe('todo');
    expect(dual.primary.dueLabel).toBe('明天 10:00');
    expect(dual.primary.dueAt).toBe(new Date(2026, 11, 21, 10, 0, 0, 0).getTime());
    expect(dual.primary.content).toBe('给房东转水电费');
    expect(dual.primary.todos.length).toBeGreaterThanOrEqual(1);
    expect(dual.primary.audioId).toBe('aud_test_1');

    const coffeeDual = buildLocalDualProposals('等一下提醒我煮咖啡', 'M11', undefined, undefined, FIXED_NOW);
    expect(coffeeDual.hasTimeTrigger).toBe(true);
    expect(coffeeDual.primary.category).toBe('todo');
    expect(coffeeDual.primary.dueAt).toBe(FIXED_NOW + 5 * 60_000);
    expect(coffeeDual.primary.content).toBe('煮咖啡');
  });

  it('converts freely among memo, idea, and todo without losing content', () => {
    const dual = buildLocalDualProposals('买一束白洋桔梗放在书桌边', 'M11', undefined, undefined, FIXED_NOW);
    expect(dual.primary.category).toBe('memo');

    const asTodo = convertNoteCategory(dual.primary, 'todo', FIXED_NOW);
    expect(asTodo.category).toBe('todo');
    expect(asTodo.todos.length).toBe(1);
    expect(asTodo.todos[0].text).toContain('白洋桔梗');

    const asIdea = convertNoteCategory(asTodo, 'idea', FIXED_NOW);
    expect(asIdea.category).toBe('idea');
    expect(asIdea.todos).toEqual([]);
    expect(asIdea.content).toContain('白洋桔梗');

    const backToMemo = convertNoteCategory(asIdea, 'memo', FIXED_NOW);
    expect(backToMemo.category).toBe('memo');
    expect(backToMemo.todos).toEqual([]);
    expect(backToMemo.dueLabel).toBeUndefined();
    expect(backToMemo.content).toContain('白洋桔梗');
  });

  it('skips redundant title for short reflective lines & distills title for longer reflections', () => {
    const shortDual = buildLocalDualProposals('大风刮过', 'M11', undefined, undefined, FIXED_NOW);
    expect(shortDual.idea.title).toBeUndefined();
    expect(shortDual.idea.content).toBe('大风刮过。');

    const longDual = buildLocalDualProposals(
      '刚才散步突然想到——安静的界面不是什么都不做，而是把注意力还给此刻',
      'M19',
      undefined,
      undefined,
      FIXED_NOW
    );
    expect(longDual.recommended).toBe('idea');
    expect(longDual.idea.title).toContain('安静的界面');
    expect(longDual.primary.category).toBe('memo');
  });

  it('detects live hints for time trigger and idea cues', () => {
    expect(detectLiveHints('等一下提醒我煮咖啡')).toEqual({
      hasTime: true,
      hasIdea: false,
    });
    expect(detectLiveHints('刚才想到一个好设计点子')).toEqual({
      hasTime: false,
      hasIdea: true,
    });
  });

  it('builds valid RFC 5545 .ics calendar payload and countdown badges', () => {
    const preset = resolvePresetDue('5min', FIXED_NOW);
    expect(preset.dueAt).toBe(FIXED_NOW + 5 * 60_000);

    const dual = buildLocalDualProposals('等一下提醒我煮咖啡', 'M11', undefined, undefined, FIXED_NOW);
    const ics = buildNoteIcsContent(dual.primary);
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('BEGIN:VALARM');
    expect(ics).toContain('SUMMARY:煮咖啡');

    const soonBadge = formatDueBadge(dual.primary.dueAt, dual.primary.dueLabel, FIXED_NOW + 60_000, false);
    expect(soonBadge?.text).toBe('4分钟后 · 14:05');
    expect(soonBadge?.overdue).toBe(false);

    const overdueBadge = formatDueBadge(dual.primary.dueAt, dual.primary.dueLabel, FIXED_NOW + 6 * 60_000, false);
    expect(overdueBadge?.overdue).toBe(true);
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

describe('timeGreetings (Timezone Slot & R1 Rotation)', () => {
  const makeMemoryStorage = (): Storage => {
    const map = new Map<string, string>();
    return {
      get length() {
        return map.size;
      },
      clear: () => map.clear(),
      getItem: (k: string) => map.get(k) ?? null,
      key: (i: number) => Array.from(map.keys())[i] ?? null,
      removeItem: (k: string) => {
        map.delete(k);
      },
      setItem: (k: string, v: string) => {
        map.set(k, v);
      },
    };
  };

  it('maps local hours accurately into day, evening (from 18:00), and lateNight slots', () => {
    expect(getTimeSlot(new Date(2026, 11, 20, 5, 59))).toBe('lateNight');
    expect(getTimeSlot(new Date(2026, 11, 20, 6, 0))).toBe('day');
    expect(getTimeSlot(new Date(2026, 11, 20, 17, 59))).toBe('day');
    expect(getTimeSlot(new Date(2026, 11, 20, 18, 0))).toBe('evening');
    expect(getTimeSlot(new Date(2026, 11, 20, 18, 30))).toBe('evening');
    expect(getTimeSlot(new Date(2026, 11, 20, 23, 59))).toBe('evening');
    expect(getTimeSlot(new Date(2026, 11, 21, 0, 0))).toBe('lateNight');
    expect(TIME_GREETINGS.day.length).toBe(5);
    expect(TIME_GREETINGS.evening.length).toBe(5);
    expect(TIME_GREETINGS.lateNight.length).toBe(5);

    // 下午 16:30 绝不再出现“咖啡时间(D01)”或“振奋一下(D02)”
    const lateAfternoonStorage = makeMemoryStorage();
    for (let i = 0; i < 6; i++) {
      const g = pickGreetingForVisit(new Date(2026, 11, 20, 16, 30), {
        forceAdvance: true,
        storage: lateAfternoonStorage,
      });
      expect(g.id).not.toBe('D01');
      expect(g.id).not.toBe('D02');
    }
  });

  it('rotates on fresh open, 15m return, and slot boundary without repeating back-to-back', () => {
    const storage = makeMemoryStorage();
    const t0 = new Date(2026, 11, 20, 10, 0, 0);
    const g1 = pickGreetingForVisit(t0, { forceAdvance: true, storage });
    expect(g1.slot).toBe('day');

    // 5 分钟内重新检查：保持安静不变
    const gSame = pickGreetingForVisit(new Date(t0.getTime() + 5 * 60_000), { storage });
    expect(gSame.id).toBe(g1.id);

    // 离开 16 分钟回来：自动轮换到下一句（不重样）
    const g2 = pickGreetingForVisit(new Date(t0.getTime() + 16 * 60_000), { storage });
    expect(g2.slot).toBe('day');
    expect(g2.id).not.toBe(g1.id);

    // 跨过 19:00 进入入夜档：自动切档
    const gEve = pickGreetingForVisit(new Date(2026, 11, 20, 19, 5, 0), { storage });
    expect(gEve.slot).toBe('evening');

    // 跨过 00:00 进入凌晨档：自动切档
    const gNight = pickGreetingForVisit(new Date(2026, 11, 21, 0, 10, 0), { storage });
    expect(gNight.slot).toBe('lateNight');
  });
});
