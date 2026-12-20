import type { FoldNote, FoldSettings, NoteCategory } from '../types/fold';

const NOTES_KEY = 'fold_notes_v1';
const SETTINGS_KEY = 'fold_settings_v1';

export const DEFAULT_SETTINGS: FoldSettings = {
  skinId: 'M11',
  writeSkinId: 'W11',
  todoEmblemId: 'T01',
  ideaEmblemId: 'I01',
  boxViewStyle: 'cards',
  soundEnabled: true,
  hapticsEnabled: true,
  voiceEngine: 'auto',
  accessPasscode: '',
  cloudApiBaseUrl: '',
  aiProvider: 'none',
  aiApiKey: '',
  aiBaseUrl: '',
  aiModel: '',
};

const now = Date.now();
const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;

export const STARTER_NOTES: FoldNote[] = [
  {
    id: 'sample_memo_1',
    createdAt: now - 12 * 60 * 1000,
    category: 'memo',
    content: '楼下拐角新开的烘焙店今天出炉了肉桂卷，路过时暖黄油的香气一路飘到斑马线。',
    todos: [],
    audioDurationSec: 11,
    polishedBy: 'local',
    skinUsed: 'M11',
    isSample: true,
  },
  {
    id: 'sample_todo_1',
    createdAt: now - 48 * 60 * 1000,
    category: 'todo',
    dueLabel: '明天 10:00',
    dueAt: (() => {
      const d = new Date(now + DAY);
      d.setHours(10, 0, 0, 0);
      return d.getTime();
    })(),
    content: '给房东转本月水电费，顺便去取干洗店大衣',
    todos: [
      { id: 'st_1', text: '给房东转本月水电费', done: true },
      { id: 'st_2', text: '去取干洗店大衣', done: false },
    ],
    audioDurationSec: 14,
    polishedBy: 'local',
    skinUsed: 'M11',
    isSample: true,
  },
  {
    id: 'sample_idea_1',
    createdAt: now - 3 * HOUR,
    category: 'idea',
    title: '好工具该像一张等你落笔的白纸',
    content: '好的工具不应该用红点和数字制造焦虑，而是接住你最松弛时的灵光一闪，安静地帮你折好收进纸盒。',
    todos: [],
    audioDurationSec: 22,
    polishedBy: 'local',
    skinUsed: 'M19',
    isSample: true,
  },
  {
    id: 'sample_idea_2',
    createdAt: now - 19 * HOUR,
    category: 'idea',
    title: '《设计中的设计》· 原研哉',
    content: '空不是一无所有，而是容纳无限可能性的器皿。',
    todos: [],
    polishedBy: 'local',
    skinUsed: 'M17',
    isSample: true,
  },
  {
    id: 'sample_old_memory',
    createdAt: now - 32 * DAY,
    category: 'idea',
    title: '关于留下自己的作品',
    content: '其实人并不是怕忙，是怕忙了一整天却没留下一件真正属于自己的小东西。',
    todos: [],
    audioDurationSec: 18,
    polishedBy: 'local',
    skinUsed: 'M14',
    isSample: true,
  },
];

function normalizeNote(raw: FoldNote): FoldNote {
  const category: NoteCategory =
    raw.category === 'todo' || raw.category === 'memo' || raw.category === 'idea'
      ? raw.category
      : 'idea';
  return {
    ...raw,
    category,
    todos: Array.isArray(raw.todos) ? raw.todos : [],
  };
}

export function loadNotes(): FoldNote[] {
  try {
    const raw = localStorage.getItem(NOTES_KEY);
    if (!raw) return STARTER_NOTES;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(normalizeNote) : STARTER_NOTES;
  } catch {
    return STARTER_NOTES;
  }
}

export function saveNotes(notes: FoldNote[]) {
  try {
    localStorage.setItem(NOTES_KEY, JSON.stringify(notes));
  } catch {
    // ignore storage quota errors
  }
}

export function loadSettings(): FoldSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: FoldSettings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}

export function formatRelativeTime(ts: number): string {
  const diff = Date.now() - ts;
  const min = Math.floor(diff / 60000);
  if (min < 1) return '刚刚';
  if (min < 60) return `${min} 分钟前`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} 小时前`;
  const day = Math.floor(hr / 24);
  if (day < 7) return `${day} 天前`;
  const d = new Date(ts);
  return `${d.getMonth() + 1}月${d.getDate()}日`;
}

export function formatDuration(sec?: number): string {
  if (!sec || sec <= 0) return '0:01';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}
