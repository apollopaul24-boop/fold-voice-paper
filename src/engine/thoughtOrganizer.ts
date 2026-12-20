import type { DualProposals, FoldNote, FoldSettings, MicSkinId, NoteCategory, TodoItem } from '../types/fold';

const FILLER_REGEX = /(?:呃+|嗯+|啊+|那个+|就是说|然后呢|怎么说呢|其实吧|就感觉)[，,、\s]*/g;
const IDEA_HINT_REGEX =
  /(灵感|想到|点子|觉得|设计|文案|产品|其实|好工具|应该|不如|可以做|架构|故事|主题|安静|温柔|灵魂|瞬间|哲学|《[^》]+》)/;

const SHORT_SOON_REGEX = /(等一下|等下|一会儿|一会|待会儿|待会|过会儿|过会|稍后|马上)/;
const RELATIVE_MIN_REGEX =
  /(?:过|再过)?\s*([一二两三四五六七八九十半]{1,3}|\d{1,3})\s*(?:个)?\s*(分钟|分|小时|钟头)(?:后|之后|以后)?/;
const DAY_REGEX =
  /(今天|今晚|今早|明早|明天|明晚|后天|大后天|下周[一二三四五六日天]|周[一二三四五六日天]|星期[一二三四五六日天]|周末|(\d{1,2})月(\d{1,2})[日号])/;
const PERIOD_REGEX = /(凌晨|早上|清晨|上午|中午|下午|傍晚|晚上|今晚|明晚|今早|明早)/;
const COLON_TIME_REGEX = /(\d{1,2})\s*[:：]\s*(\d{2})/;
const CN_HOUR_REGEX = /([一二两三四五六七八九十]{1,3}|\d{1,2})\s*(?:点|时)(半|([一二三四五六七八九十]{1,3}|\d{1,2})分?)?/;

const CN_WEEKDAY_MAP: Record<string, number> = {
  日: 0,
  天: 0,
  一: 1,
  二: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
};

export interface TimeTriggerResult {
  dueLabel: string;
  dueAt?: number;
  isRelativeShort?: boolean;
}

export type QuickDuePreset = '5min' | '30min' | 'today' | 'tomorrow' | 'weekend' | 'none';

function makeId(prefix = 'n') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function parseChineseNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (/^\d+$/.test(trimmed)) return parseInt(trimmed, 10);
  if (trimmed === '半') return 0.5;
  const digits: Record<string, number> = {
    零: 0,
    一: 1,
    二: 2,
    两: 2,
    三: 3,
    四: 4,
    五: 5,
    六: 6,
    七: 7,
    八: 8,
    九: 9,
  };
  if (trimmed === '十') return 10;
  if (trimmed.startsWith('十') && trimmed.length === 2 && digits[trimmed[1]] !== undefined) {
    return 10 + digits[trimmed[1]];
  }
  if (trimmed.endsWith('十') && trimmed.length === 2 && digits[trimmed[0]] !== undefined) {
    return digits[trimmed[0]] * 10;
  }
  if (trimmed.length === 3 && trimmed[1] === '十' && digits[trimmed[0]] !== undefined && digits[trimmed[2]] !== undefined) {
    return digits[trimmed[0]] * 10 + digits[trimmed[2]];
  }
  if (trimmed.length === 1 && digits[trimmed] !== undefined) {
    return digits[trimmed];
  }
  return null;
}

export function cleanSpokenChinese(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(FILLER_REGEX, '')
    .replace(/\s+/g, ' ')
    .replace(/^[，,。.\s]+/, '')
    .trim();
  return cleaned || raw.trim();
}

/**
 * 精准识别中文口语与书写中的任意时间表达：
 * - 口语模糊短时：「等一下 / 一会儿 / 待会 / 稍后 / 马上」→ 默认 +5 分钟
 * - 相对分钟/小时：「10分钟后 / 半小时后 / 两小时后」→ 基于当前时间推算目标时间戳
 * - 绝对日期/时刻：「明天上午 10:00 / 周五下午 / 今晚八点半 / 周末 / 12月25日」
 */
export function extractTimeTrigger(text: string, nowMs = Date.now()): TimeTriggerResult | undefined {
  const now = new Date(nowMs);

  // 1. 相对分钟/小时（如「10分钟后」「半小时后」「过二十分钟」）
  const relMatch = text.match(RELATIVE_MIN_REGEX);
  if (relMatch) {
    const val = parseChineseNumber(relMatch[1]);
    const unit = relMatch[2];
    const hasRelativeCue = /(?:后|之后|以后)$/.test(relMatch[0]) || /^(?:过|再过)/.test(relMatch[0]) || relMatch[1] === '半';
    if (val !== null && val > 0 && hasRelativeCue) {
      const totalMinutes = unit.includes('小时') || unit.includes('钟头') ? Math.round(val * 60) : Math.round(val);
      if (totalMinutes > 0 && totalMinutes <= 24 * 60) {
        const dueAt = nowMs + totalMinutes * 60_000;
        const target = new Date(dueAt);
        const hhmm = `${pad2(target.getHours())}:${pad2(target.getMinutes())}`;
        const span =
          totalMinutes === 30
            ? '半小时后'
            : totalMinutes % 60 === 0
              ? `${totalMinutes / 60}小时后`
              : `${totalMinutes}分钟后`;
        return {
          dueLabel: `${span} · ${hhmm}`,
          dueAt,
          isRelativeShort: totalMinutes <= 60,
        };
      }
    }
  }

  // 2. 口语模糊短时（用户明确约定：「等一下 / 一会儿 / 待会」默认 5 分钟！）
  const hasExplicitDayOrClock =
    DAY_REGEX.test(text) || COLON_TIME_REGEX.test(text) || CN_HOUR_REGEX.test(text);
  if (SHORT_SOON_REGEX.test(text) && !hasExplicitDayOrClock) {
    const dueAt = nowMs + 5 * 60_000;
    const target = new Date(dueAt);
    const hhmm = `${pad2(target.getHours())}:${pad2(target.getMinutes())}`;
    return {
      dueLabel: `5分钟后 · ${hhmm}`,
      dueAt,
      isRelativeShort: true,
    };
  }

  // 3. 绝对日期 / 时段 / 时刻
  const dayMatch = text.match(DAY_REGEX);
  const periodMatch = text.match(PERIOD_REGEX);
  const colonMatch = text.match(COLON_TIME_REGEX);
  const cnHourMatch = text.match(CN_HOUR_REGEX);

  if (!dayMatch && !colonMatch && !cnHourMatch && !periodMatch) {
    return undefined;
  }

  // 避免孤立的「早上」「晚上」出现在纯感叹句里误判？但用户明确说“只要用户提及到任何关于时间的东西，都直接显示为待办”，因此时段词也一并纳入！
  const target = new Date(nowMs);
  target.setSeconds(0, 0);

  let dayLabel = '今天';
  if (dayMatch) {
    const rawDay = dayMatch[1];
    if (rawDay === '今天' || rawDay === '今早') {
      dayLabel = rawDay === '今早' ? '今早' : '今天';
    } else if (rawDay === '今晚') {
      dayLabel = '今晚';
    } else if (rawDay === '明天' || rawDay === '明早' || rawDay === '明晚') {
      target.setDate(target.getDate() + 1);
      dayLabel = rawDay;
    } else if (rawDay === '后天') {
      target.setDate(target.getDate() + 2);
      dayLabel = '后天';
    } else if (rawDay === '大后天') {
      target.setDate(target.getDate() + 3);
      dayLabel = '大后天';
    } else if (rawDay === '周末') {
      const dow = now.getDay();
      const delta = dow === 6 ? 0 : dow === 0 ? 6 : 6 - dow;
      target.setDate(target.getDate() + delta);
      dayLabel = '周末';
    } else if (rawDay.startsWith('下周')) {
      const wd = CN_WEEKDAY_MAP[rawDay[2]] ?? 1;
      const dow = now.getDay();
      const daysUntilMon = ((1 - dow + 7) % 7) || 7;
      const offsetFromMon = wd === 0 ? 6 : wd - 1;
      target.setDate(target.getDate() + daysUntilMon + offsetFromMon);
      dayLabel = rawDay;
    } else if (rawDay.startsWith('周') || rawDay.startsWith('星期')) {
      const ch = rawDay.slice(-1);
      const wd = CN_WEEKDAY_MAP[ch] ?? 1;
      const dow = now.getDay();
      let delta = (wd - dow + 7) % 7;
      if (delta === 0) delta = 7;
      target.setDate(target.getDate() + delta);
      dayLabel = `周${ch}`;
    } else if (dayMatch[2] && dayMatch[3]) {
      const month = parseInt(dayMatch[2], 10);
      const day = parseInt(dayMatch[3], 10);
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
        target.setMonth(month - 1, day);
        if (target.getTime() < nowMs - 12 * 3600_000) {
          target.setFullYear(target.getFullYear() + 1);
        }
        dayLabel = `${month}月${day}日`;
      }
    }
  }

  const period = periodMatch?.[1];
  let hour: number | null = null;
  let minute = 0;

  if (colonMatch) {
    hour = parseInt(colonMatch[1], 10);
    minute = parseInt(colonMatch[2], 10);
  } else if (cnHourMatch) {
    const parsedH = parseChineseNumber(cnHourMatch[1]);
    if (parsedH !== null) {
      hour = Math.floor(parsedH);
      if (cnHourMatch[2] === '半') {
        minute = 30;
      } else if (cnHourMatch[3]) {
        const parsedM = parseChineseNumber(cnHourMatch[3]);
        if (parsedM !== null) minute = Math.min(59, Math.floor(parsedM));
      }
    }
  }

  if (hour !== null && hour >= 0 && hour <= 24) {
    if (
      (period === '下午' || period === '傍晚' || period === '晚上' || period === '今晚' || period === '明晚') &&
      hour < 12
    ) {
      hour += 12;
    }
    if (hour === 24) hour = 0;
    target.setHours(hour, minute, 0, 0);
    // 若用户只说了「10点」未指定明天且今天该时刻已过，顺延到明天
    if (!dayMatch && target.getTime() <= nowMs) {
      target.setDate(target.getDate() + 1);
      dayLabel = '明天';
    }
    const baseDay = dayLabel === '今早' ? '今天' : dayLabel === '明早' ? '明天' : dayLabel;
    return {
      dueLabel: `${baseDay} ${pad2(hour)}:${pad2(minute)}`,
      dueAt: target.getTime(),
      isRelativeShort: target.getTime() - nowMs <= 60 * 60_000,
    };
  }

  // 有日期或时段但未说具体几点 -> 给出合理的默认触发时刻（上午9:00 / 中午12:00 / 下午14:00 / 晚上20:00）
  if (period === '早上' || period === '清晨' || period === '今早' || period === '明早') {
    target.setHours(8, 30, 0, 0);
  } else if (period === '上午') {
    target.setHours(10, 0, 0, 0);
  } else if (period === '中午') {
    target.setHours(12, 0, 0, 0);
  } else if (period === '下午') {
    target.setHours(14, 0, 0, 0);
  } else if (period === '傍晚') {
    target.setHours(18, 0, 0, 0);
  } else if (period === '晚上' || period === '今晚' || period === '明晚') {
    target.setHours(20, 0, 0, 0);
  } else if (period === '凌晨') {
    target.setHours(1, 0, 0, 0);
  } else {
    target.setHours(10, 0, 0, 0);
  }

  if (!dayMatch && period) {
    if (target.getTime() <= nowMs) {
      target.setDate(target.getDate() + 1);
      return { dueLabel: `明天${period}`, dueAt: target.getTime() };
    }
    return { dueLabel: `今天${period}`, dueAt: target.getTime() };
  }

  if (period && !dayLabel.includes('晚') && !dayLabel.includes('早')) {
    return { dueLabel: `${dayLabel}${period}`, dueAt: target.getTime() };
  }
  return { dueLabel: dayLabel, dueAt: target.getTime() };
}

export function extractDueLabel(text: string, nowMs = Date.now()): string | undefined {
  return extractTimeTrigger(text, nowMs)?.dueLabel;
}

export function resolvePresetDue(
  preset: QuickDuePreset,
  nowMs = Date.now()
): { dueLabel?: string; dueAt?: number } {
  if (preset === 'none') return { dueLabel: undefined, dueAt: undefined };
  if (preset === '5min') {
    const dueAt = nowMs + 5 * 60_000;
    const t = new Date(dueAt);
    return { dueLabel: `5分钟后 · ${pad2(t.getHours())}:${pad2(t.getMinutes())}`, dueAt };
  }
  if (preset === '30min') {
    const dueAt = nowMs + 30 * 60_000;
    const t = new Date(dueAt);
    return { dueLabel: `半小时后 · ${pad2(t.getHours())}:${pad2(t.getMinutes())}`, dueAt };
  }
  const t = new Date(nowMs);
  t.setSeconds(0, 0);
  if (preset === 'today') {
    if (t.getHours() < 18) {
      t.setHours(18, 0, 0, 0);
    } else {
      t.setTime(nowMs + 60 * 60_000);
    }
    return { dueLabel: '今天', dueAt: t.getTime() };
  }
  if (preset === 'tomorrow') {
    t.setDate(t.getDate() + 1);
    t.setHours(10, 0, 0, 0);
    return { dueLabel: '明天 10:00', dueAt: t.getTime() };
  }
  // weekend
  const dow = t.getDay();
  const delta = dow === 6 ? 0 : dow === 0 ? 6 : 6 - dow;
  t.setDate(t.getDate() + delta);
  t.setHours(10, 0, 0, 0);
  return { dueLabel: '周末', dueAt: t.getTime() };
}

export function detectLiveHints(text: string): { hasTime: boolean; hasIdea: boolean } {
  return {
    hasTime: Boolean(extractTimeTrigger(text)),
    hasIdea: IDEA_HINT_REGEX.test(text),
  };
}

// Distill spoken sentence into crisp actionable phrasing when elevated to Todo
export function buildActionPhrase(cleaned: string, dueLabel?: string): string {
  let phrase = cleaned
    .replace(
      /^(刚才想到|突然想到|我想到|我觉得|记得|别忘了|别忘记|一定要|要去|要|今晚|今早|今天|明早|明天|明晚|后天|大后天|周末|下?周[一二三四五六日天]|星期[一二三四五六日天])+/g,
      ''
    )
    .replace(
      /^(?:过|再过)?\s*(?:[一二两三四五六七八九十半]{1,3}|\d{1,3})\s*(?:个)?(?:分钟|分|小时|钟头)(?:后|之后|以后)?/g,
      ''
    )
    .replace(/^(等一下|等下|一会儿|一会|待会儿|待会|过会儿|过会|稍后|马上)[，,\s]*/g, '')
    .replace(/^(凌晨|早上|清晨|上午|中午|下午|傍晚|晚上)?(\d{1,2}\s*[:：]\s*\d{2}|([一二两三四五六七八九十]{1,3}|\d{1,2})\s*(?:点|时)(?:半|(?:[一二三四五六七八九十]{1,3}|\d{1,2})分?)?)/g, '')
    .replace(/^(提醒我|叫我|记得|别忘了|去|要)+/g, '')
    .replace(/[，,]\s*(别再|别又|不然).*$/, '')
    .replace(/[。！？!?]+$/, '')
    .trim();

  if (phrase.length < 3) {
    phrase = cleaned.replace(/[。！？!?]+$/, '').trim();
  }
  if (!dueLabel && phrase.length > 26) {
    phrase = `${phrase.slice(0, 24)}…`;
  }
  return phrase;
}

// Distill editorial short title for the Idea proposal (skip redundant title for crisp short lines!)
export function buildIdeaTitle(cleaned: string): string | undefined {
  const book = cleaned.match(/《[^》]+》/);
  if (book) return book[0];

  const dashSplit = cleaned.split(/——|—|：|:/);
  if (dashSplit.length > 1) {
    const tail = dashSplit[dashSplit.length - 1].replace(/[“”"「」。！？!?]/g, '').trim();
    if (tail.length >= 4) return tail.length <= 16 ? tail : `${tail.slice(0, 15)}…`;
  }

  const stripped = cleaned.replace(/[，,。！？!?；;“”"「」\s]/g, '');
  if (stripped.length <= 16) {
    return undefined;
  }

  const clauses = cleaned
    .replace(/^(刚才散步|散步时|刚才|突然|今天|记得|明天上午十点|周末早起)+/g, '')
    .replace(/^(想到一句|想到|觉得|看到一句话|看到|别忘了)+[，,：:\s]*/g, '')
    .split(/[，,。！？!?；;]/);

  const best = clauses.map((c) => c.trim()).find((c) => c.length >= 4) || cleaned;
  const clean = best.replace(/[“”"「」]/g, '').trim();
  return clean.length <= 14 ? clean : `${clean.slice(0, 13)}…`;
}

export function extractTodosFromClause(clause: string): TodoItem[] {
  const taskParts = clause
    .split(/[，,；;和、]\s*(?=记得|还要|再去|顺便|顺路|买|取|给|回复|交|逛|煮|泡|发|打)/)
    .map((s) => s.replace(/^(记得|别忘了|顺便|顺路|还要|再去|要)/, '').replace(/[。！？!?]+$/, '').trim())
    .filter((s) => s.length >= 2);
  const list = taskParts.length > 0 ? taskParts : [clause.replace(/[。！？!?]+$/, '').trim()].filter(Boolean);
  return list.map((t, ti) => ({ id: makeId(`td${ti}`), text: t, done: false }));
}

/**
 * 在纸盒中自由互切「随记 ↔ 灵感 ↔ 待办」的无损转换函数
 */
export function convertNoteCategory(
  note: FoldNote,
  target: NoteCategory,
  nowMs = Date.now()
): FoldNote {
  if (note.category === target) return note;

  if (target === 'todo') {
    const existingText = note.content || note.title || '';
    const detected = !note.dueLabel ? extractTimeTrigger(existingText, nowMs) : undefined;
    const todos =
      note.todos.length > 0 ? note.todos : extractTodosFromClause(existingText);
    return {
      ...note,
      category: 'todo',
      dueLabel: note.dueLabel ?? detected?.dueLabel,
      dueAt: note.dueAt ?? detected?.dueAt,
      remindedAt: undefined,
      todos: todos.length > 0 ? todos : [{ id: makeId('td0'), text: existingText, done: false }],
    };
  }

  if (target === 'memo') {
    const merged =
      note.content.trim() ||
      note.todos.map((t) => t.text).join('，') ||
      note.title ||
      '';
    return {
      ...note,
      category: 'memo',
      dueLabel: undefined,
      dueAt: undefined,
      remindedAt: undefined,
      title: undefined,
      content: merged,
      todos: [],
    };
  }

  // target === 'idea'
  const merged =
    note.rawTranscript?.trim() ||
    note.content.trim() ||
    note.todos.map((t) => t.text).join('，') ||
    '';
  const body = merged.replace(/[。]+$/, '') + (/[！？!?。]$/.test(merged) ? '' : '。');
  return {
    ...note,
    category: 'idea',
    dueLabel: undefined,
    dueAt: undefined,
    remindedAt: undefined,
    title: note.title ?? buildIdeaTitle(merged),
    content: body,
    todos: [],
  };
}

export function buildLocalDualProposals(
  rawText: string,
  skinUsed: MicSkinId,
  audioId?: string,
  audioDurationSec?: number,
  nowMs = Date.now()
): DualProposals {
  const cleaned = cleanSpokenChinese(rawText);
  const timeTrigger = extractTimeTrigger(cleaned, nowMs);
  const hasTimeTrigger = Boolean(timeTrigger);
  const ideaTitle = buildIdeaTitle(cleaned);
  const urlMatch = cleaned.match(/https?:\/\/[^\s]+/);

  const primaryCategory: NoteCategory = hasTimeTrigger ? 'todo' : 'memo';
  const primaryContent = hasTimeTrigger
    ? buildActionPhrase(cleaned, timeTrigger?.dueLabel)
    : cleaned.replace(/[。]+$/, '').trim() || cleaned;

  const todos = hasTimeTrigger ? extractTodosFromClause(primaryContent) : [];

  // 时间触发 -> 强推荐待办；无时间 -> 明显灵感语境推灵感，否则默认推零压力「随记」
  const recommended: NoteCategory = hasTimeTrigger
    ? 'todo'
    : IDEA_HINT_REGEX.test(cleaned)
      ? 'idea'
      : 'memo';

  const primaryNote: FoldNote = {
    id: makeId(hasTimeTrigger ? 'prop_todo' : 'prop_memo'),
    createdAt: nowMs,
    category: primaryCategory,
    dueLabel: timeTrigger?.dueLabel,
    dueAt: timeTrigger?.dueAt,
    content: primaryContent,
    rawTranscript: cleaned,
    todos: hasTimeTrigger
      ? todos.length > 0
        ? todos
        : [{ id: makeId('td0'), text: primaryContent, done: false }]
      : [],
    sourceUrl: urlMatch ? urlMatch[0] : undefined,
    audioId,
    audioDurationSec,
    polishedBy: 'local',
    skinUsed,
  };

  const ideaBody = cleaned.replace(/[。]+$/, '') + (/[！？!?。]$/.test(cleaned) ? '' : '。');
  const ideaNote: FoldNote = {
    id: makeId('prop_idea'),
    createdAt: nowMs + 1,
    category: 'idea',
    title: ideaTitle,
    content: ideaBody,
    rawTranscript: cleaned,
    todos: [],
    sourceUrl: urlMatch ? urlMatch[0] : undefined,
    audioId,
    audioDurationSec,
    polishedBy: 'local',
    skinUsed,
  };

  return {
    primary: primaryNote,
    idea: ideaNote,
    recommended,
    hasTimeTrigger,
  };
}

export async function generateDualProposals(
  rawText: string,
  settings: FoldSettings,
  audioId?: string,
  audioDurationSec?: number
): Promise<DualProposals> {
  const local = buildLocalDualProposals(rawText, settings.skinId, audioId, audioDurationSec);
  if (settings.aiProvider === 'none' || !settings.aiApiKey.trim()) {
    return local;
  }

  const prompt = `你是「折声 Fold」的编辑引擎。把用户刚说的一段话整理为正面卡（有时间词为 todo 待办，无时间词为 memo 随记）和背面卡（idea 灵感），严格返回纯 JSON：
{"recommended":"memo"|"todo"|"idea","primary":{"dueLabel":"若原话提到任何时间表达（如明天 10:00、等一下、半小时后）则填入，否则填 null","content":"克制忠实的正文"},"idea":{"title":"超过16字时提炼4-10字短标题，否则 null","content":"凝练忠实的灵感句"}}
原文：${rawText}`;

  try {
    let rawJsonText = '';
    if (settings.aiProvider === 'gemini') {
      const model = settings.aiModel.trim() || 'gemini-3.5-flash-lite';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(settings.aiApiKey.trim())}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json' },
        }),
      });
      if (!res.ok) throw new Error('Gemini API error');
      const data = await res.json();
      rawJsonText = data?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    } else if (settings.aiProvider === 'openai') {
      const base = (settings.aiBaseUrl.trim() || 'https://api.openai.com/v1').replace(/\/$/, '');
      const model = settings.aiModel.trim() || 'gpt-4o-mini';
      const res = await fetch(`${base}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${settings.aiApiKey.trim()}`,
        },
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.3,
        }),
      });
      if (!res.ok) throw new Error('OpenAI API error');
      const data = await res.json();
      rawJsonText = data?.choices?.[0]?.message?.content ?? '';
    }

    const stripped = rawJsonText.replace(/```json|```/g, '').trim();
    const parsed = JSON.parse(stripped) as {
      recommended?: NoteCategory;
      primary?: { dueLabel?: string | null; content?: string };
      idea?: { title?: string | null; content?: string };
    };

    const aiDue = parsed.primary?.dueLabel?.trim() || undefined;
    const localTime = local.hasTimeTrigger
      ? { dueLabel: local.primary.dueLabel!, dueAt: local.primary.dueAt }
      : aiDue
        ? extractTimeTrigger(aiDue) ?? { dueLabel: aiDue, dueAt: undefined }
        : undefined;

    const hasTime = Boolean(localTime);
    const primaryContent = parsed.primary?.content?.trim() || local.primary.content;
    const primaryTodos = hasTime ? extractTodosFromClause(primaryContent) : [];

    return {
      hasTimeTrigger: hasTime,
      recommended: hasTime
        ? 'todo'
        : parsed.recommended === 'idea'
          ? 'idea'
          : 'memo',
      primary: {
        ...local.primary,
        category: hasTime ? 'todo' : 'memo',
        dueLabel: localTime?.dueLabel,
        dueAt: localTime?.dueAt,
        content: primaryContent,
        todos: primaryTodos,
        polishedBy: 'ai',
      },
      idea: {
        ...local.idea,
        title: parsed.idea?.title?.trim() || local.idea.title,
        content: parsed.idea?.content?.trim() || local.idea.content,
        polishedBy: 'ai',
      },
    };
  } catch {
    return local;
  }
}

export function organizeLocally(rawText: string, skinUsed: MicSkinId): FoldNote[] {
  const trimmed = rawText.trim();
  if (!trimmed) return [];
  const dual = buildLocalDualProposals(trimmed, skinUsed);
  return [dual.recommended === 'idea' ? dual.idea : dual.primary];
}

export async function organizeThought(rawText: string, settings: FoldSettings): Promise<FoldNote[]> {
  const trimmed = rawText.trim();
  if (!trimmed) return [];
  const dual = await generateDualProposals(trimmed, settings);
  return [dual.recommended === 'idea' ? dual.idea : dual.primary];
}
