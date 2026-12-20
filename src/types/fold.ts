export type MicSkinId =
  | 'M11'
  | 'M12'
  | 'M13'
  | 'M14'
  | 'M15'
  | 'M16'
  | 'M17'
  | 'M18'
  | 'M19'
  | 'M20';

export type WriteSkinId =
  | 'W11'
  | 'W12'
  | 'W13'
  | 'W14'
  | 'W15'
  | 'W16'
  | 'W17'
  | 'W18'
  | 'W19'
  | 'W20';

export type TodoEmblemId =
  | 'T01'
  | 'T02'
  | 'T03'
  | 'T04'
  | 'T05'
  | 'T06'
  | 'T07'
  | 'T08'
  | 'T09'
  | 'T10';

export type IdeaEmblemId =
  | 'I01'
  | 'I02'
  | 'I03'
  | 'I04'
  | 'I05'
  | 'I06'
  | 'I07'
  | 'I08'
  | 'I09'
  | 'I10';

export type EmblemId = TodoEmblemId | IdeaEmblemId;

export type CatchInputMode = 'voice' | 'write';

/** 三态纸笺：随记（默认零压力） / 待办（时间契约触发） / 灵感（松烟沉淀） */
export type NoteCategory = 'memo' | 'todo' | 'idea';

export type BoxViewStyle = 'cards' | 'digest';

export type AppTab = 'catch' | 'box';

export type VoiceEngineChoice = 'auto' | 'gemini' | 'sensevoice' | 'local';

export type CoverPresetId = 'terracotta' | 'sage' | 'slate' | 'sand' | 'obsidian';

export type NoteCover =
  | { type: 'preset'; presetId: CoverPresetId }
  | { type: 'photo'; photoId: string };

export type CrayonColorId = 'terracotta' | 'sage' | 'amber' | 'slate' | 'lotus' | 'plum' | 'ochre';

export interface NoteVoiceAppendix {
  id: string;
  audioId?: string;
  durationSec?: number;
  transcript: string;
  createdAt: number;
}

export interface TodoItem {
  id: string;
  text: string;
  done: boolean;
  bold?: boolean;
  highlight?: CrayonColorId;
}

export interface FoldNote {
  id: string;
  createdAt: number;
  updatedAt?: number;
  category: NoteCategory;
  title?: string;
  dueLabel?: string;
  /** 精确目标时间戳（毫秒），用于倒计时、到点页内提醒与 .ics 导出 */
  dueAt?: number;
  /** 已触发过页内到点提醒的时间戳，避免重复打扰 */
  remindedAt?: number;
  content: string;
  rawTranscript?: string;
  todos: TodoItem[];
  sourceUrl?: string;
  audioId?: string;
  audioDurationSec?: number;
  polishedBy?: 'local' | 'ai';
  skinUsed: MicSkinId;
  isSample?: boolean;
  /** N05 杂志窄封面（5 色大地纯色预设或本机相册照片） */
  cover?: NoteCover;
  /** 封面是否已折起为 22px 细彩带 */
  coverCollapsed?: boolean;
  /** 正文离线插图 ID 列表（最多 3 张，存本机 IndexedDB） */
  photoIds?: string[];
  /** 手工 #标签 列表 */
  tags?: string[];
  /** 按分句下标记录 7 色矿物蜡笔高光 */
  highlights?: Record<number, CrayonColorId>;
  /** 按分句下标记录重墨加粗（可与高光自由叠加） */
  boldSentences?: number[];
  /** 语音续录追记记录 */
  appendices?: NoteVoiceAppendix[];
}

export interface DualProposals {
  /** 正面卡：无时间词时为 'memo'（随记），识别到时间时自动升格为 'todo'（待办） */
  primary: FoldNote;
  /** 背面卡：始终为 'idea'（灵感） */
  idea: FoldNote;
  recommended: NoteCategory;
  hasTimeTrigger: boolean;
}

export interface FoldSettings {
  skinId: MicSkinId;
  writeSkinId: WriteSkinId;
  todoEmblemId: TodoEmblemId;
  ideaEmblemId: IdeaEmblemId;
  boxViewStyle: BoxViewStyle;
  soundEnabled: boolean;
  hapticsEnabled: boolean;
  voiceEngine: VoiceEngineChoice;
  accessPasscode: string;
  cloudApiBaseUrl: string;
  aiProvider: 'none' | 'gemini' | 'openai';
  aiApiKey: string;
  aiBaseUrl: string;
  aiModel: string;
}

export interface StagePaletteMeta {
  name: string;
  subtitle: string;
  motionNote: string;
  bg: string;
  surface: string;
  surfaceBorder: string;
  ink: string;
  muted: string;
  accent: string;
  accentSoft: string;
  isDark: boolean;
  swatchPrimary: string;
  swatchSecondary: string;
}

export interface MicSkinMeta extends StagePaletteMeta {
  id: MicSkinId;
}

export interface WriteSkinMeta extends StagePaletteMeta {
  id: WriteSkinId;
}
