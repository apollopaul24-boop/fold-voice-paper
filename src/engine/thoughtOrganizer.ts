import type { DualProposals, FoldNote, FoldSettings, MicSkinId, NoteCategory, TodoItem } from '../types/fold';

const FILLER_REGEX = /(?:呃+|嗯+|啊+|那个+|就是说|然后呢|怎么说呢|其实吧|就感觉)[，,、\s]*/g;
const TODO_HINT_REGEX = /(记得|别忘了|待会|明天|后天|周五|周末|下午|上午|晚上|今晚|要去|要买|给.+转|回复|联系|交|取|买|预约|发给|整理|提交)/;
const IDEA_HINT_REGEX = /(灵感|想到|点子|觉得|设计|文案|产品|其实|好工具|应该|不如|可以做|架构|故事|主题|安静|《[^》]+》)/;

const CN_NUM_MAP: Record<string, number> = {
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
  十: 10,
  十一: 11,
  十二: 12,
};

function makeId(prefix = 'n') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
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

export function detectLiveHints(text: string): { hasTodo: boolean; hasIdea: boolean } {
  return {
    hasTodo: TODO_HINT_REGEX.test(text),
    hasIdea: IDEA_HINT_REGEX.test(text),
  };
}

// Extract crisp time pill for Todo proposals (e.g. "明天上午十点" -> "明天 10:00", "周五下午" -> "周五下午")
export function extractDueLabel(text: string): string | undefined {
  const dayMatch = text.match(/(今天|今晚|明天|后天|下周[一二三四五六日天]|周[一二三四五六日天]|周末|待会)/);
  const periodMatch = text.match(/(早上|上午|中午|下午|晚上|傍晚)/);
  const hourMatch = text.match(/([一二两三四五六七八九十]{1,2}|\d{1,2})\s*(?:点|时)(半)?/);

  if (!dayMatch && !hourMatch) return undefined;

  const day = dayMatch ? dayMatch[1] : '今天';
  if (hourMatch) {
    const rawH = hourMatch[1];
    let h = /^\d+$/.test(rawH) ? parseInt(rawH, 10) : (CN_NUM_MAP[rawH] ?? 9);
    const period = periodMatch?.[1];
    if ((period === '下午' || period === '晚上' || period === '傍晚') && h < 12) {
      h += 12;
    }
    const min = hourMatch[2] ? '30' : '00';
    return `${day} ${String(h).padStart(2, '0')}:${min}`;
  }

  if (periodMatch && !day.includes('晚')) {
    return `${day}${periodMatch[1]}`;
  }
  return day;
}

// Distill spoken sentence into crisp actionable phrasing for the Todo proposal
export function buildActionPhrase(cleaned: string, dueLabel?: string): string {
  let phrase = cleaned
    .replace(/^(刚才想到|突然想到|我想到|我觉得|记得|别忘了|别忘记|一定要|要去|要|今晚|今天|明天|后天|周末|周[一二三四五六日天])+/g, '')
    .replace(/^(早上|上午|中午|下午|晚上|傍晚)?([一二两三四五六七八九十]{1,2}|\d{1,2})点半?/g, '')
    .replace(/^(记得|别忘了|去|要)+/g, '')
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
    .split(/[，,；;和、]\s*(?=记得|还要|再去|顺便|顺路|买|取|给|回复|交|逛)/)
    .map((s) => s.replace(/^(记得|别忘了|顺便|顺路|还要|再去|要)/, '').replace(/[。！？!?]+$/, '').trim())
    .filter((s) => s.length >= 2);
  const list = taskParts.length > 0 ? taskParts : [clause.replace(/[。！？!?]+$/, '').trim()].filter(Boolean);
  return list.map((t, ti) => ({ id: makeId(`td${ti}`), text: t, done: false }));
}

export function buildLocalDualProposals(
  rawText: string,
  skinUsed: MicSkinId,
  audioId?: string,
  audioDurationSec?: number
): DualProposals {
  const cleaned = cleanSpokenChinese(rawText);
  const now = Date.now();
  const dueLabel = extractDueLabel(cleaned);
  const actionPhrase = buildActionPhrase(cleaned, dueLabel);
  const todos = extractTodosFromClause(actionPhrase);
  const ideaTitle = buildIdeaTitle(cleaned);
  const urlMatch = cleaned.match(/https?:\/\/[^\s]+/);

  const todoScore = (TODO_HINT_REGEX.test(cleaned) ? 2 : 0) + (dueLabel ? 1 : 0);
  const ideaScore = IDEA_HINT_REGEX.test(cleaned) ? 2 : 0;
  const recommended: NoteCategory = todoScore >= ideaScore && todoScore > 0 ? 'todo' : 'idea';

  const todoNote: FoldNote = {
    id: makeId('prop_todo'),
    createdAt: now,
    category: 'todo',
    dueLabel: dueLabel ?? '今天',
    content: actionPhrase,
    rawTranscript: cleaned,
    todos: todos.length > 0 ? todos : [{ id: makeId('td0'), text: actionPhrase, done: false }],
    sourceUrl: urlMatch ? urlMatch[0] : undefined,
    audioId,
    audioDurationSec,
    polishedBy: 'local',
    skinUsed,
  };

  const ideaBody = cleaned.replace(/[。]+$/, '') + (/[！？!?。]$/.test(cleaned) ? '' : '。');
  const ideaNote: FoldNote = {
    id: makeId('prop_idea'),
    createdAt: now + 1,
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

  return { todo: todoNote, idea: ideaNote, recommended };
}

// Primary S2 entry: turn one voice utterance into Dual Proposals (Todo vs Idea) so the user picks one!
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

  const prompt = `你是「折声 Fold」的编辑引擎。把用户刚说的一段话，同时改写成两种截然不同的纸签提案供用户二选一，严格返回纯 JSON 对象：
{"recommended":"todo"|"idea","todo":{"dueLabel":"可选极短时间标签如 明天 10:00 或 今天","content":"干脆利落的行动句","todos":["1-2条具体行动子项"]},"idea":{"title":"杂志短标题(不超过14字)","content":"凝练温润的中文引文句子"}}
原文：${rawText}`;

  try {
    let rawJsonText = '';
    if (settings.aiProvider === 'gemini') {
      const model = settings.aiModel.trim() || 'gemini-2.5-flash';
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
          temperature: 0.35,
        }),
      });
      if (!res.ok) throw new Error('OpenAI API error');
      const data = await res.json();
      rawJsonText = data?.choices?.[0]?.message?.content ?? '';
    }

    const stripped = rawJsonText.replace(/```json|```/g, '').trim();
    const parsed = JSON.parse(stripped) as {
      recommended?: NoteCategory;
      todo?: { dueLabel?: string; content?: string; todos?: string[] };
      idea?: { title?: string; content?: string };
    };

    const todoContent = parsed.todo?.content?.trim() || local.todo.content;
    const todoItems: TodoItem[] = (parsed.todo?.todos ?? [])
      .filter((t) => typeof t === 'string' && t.trim().length > 0)
      .map((t, idx) => ({ id: makeId(`aitd${idx}`), text: t.trim(), done: false }));

    return {
      recommended: parsed.recommended === 'todo' || parsed.recommended === 'idea' ? parsed.recommended : local.recommended,
      todo: {
        ...local.todo,
        dueLabel: parsed.todo?.dueLabel?.trim() || local.todo.dueLabel,
        content: todoContent,
        todos: todoItems.length > 0 ? todoItems : [{ id: makeId('aitd0'), text: todoContent, done: false }],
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

// Direct single-note organizer for keyboard modal input
export function organizeLocally(rawText: string, skinUsed: MicSkinId): FoldNote[] {
  const trimmed = rawText.trim();
  if (!trimmed) return [];
  const dual = buildLocalDualProposals(trimmed, skinUsed);
  return [dual.recommended === 'todo' ? dual.todo : dual.idea];
}

export async function organizeThought(rawText: string, settings: FoldSettings): Promise<FoldNote[]> {
  const trimmed = rawText.trim();
  if (!trimmed) return [];
  const dual = await generateDualProposals(trimmed, settings);
  return [dual.recommended === 'todo' ? dual.todo : dual.idea];
}
