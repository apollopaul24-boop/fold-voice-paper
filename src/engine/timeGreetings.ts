export type TimeGreetingSlot = 'day' | 'evening' | 'lateNight';

export interface TimeGreetingItem {
  id: string;
  slot: TimeGreetingSlot;
  line1: string;
  line2: string;
  punctuation: '?' | '。';
}

const STORAGE_KEY = 'fold_greeting_r1_v1';
const AWAY_ROTATE_MS = 15 * 60 * 1000; // 退到后台满 15 分钟重逢后轮换下一句

/**
 * 3 个本机时区档 × 5 条极简克制文案（零天气假设、零说教抒情）
 * - 白昼 (06:00–17:59，其中 16:00 后自动避开“咖啡时间 / 振奋一下”)
 * - 入夜 (18:00–23:59)
 * - 凌晨 (00:00–05:59)
 */
export const TIME_GREETINGS: Record<TimeGreetingSlot, TimeGreetingItem[]> = {
  day: [
    { id: 'D01', slot: 'day', line1: '咖啡时间，', line2: '冒出什么念头', punctuation: '?' },
    { id: 'D02', slot: 'day', line1: '振奋一下，', line2: '今天先记点什么', punctuation: '?' },
    { id: 'D04', slot: 'day', line1: '刚想到什么，', line2: '趁热说一句', punctuation: '。' },
    { id: 'D07', slot: 'day', line1: '此刻脑子里，', line2: '闪过什么', punctuation: '?' },
    { id: 'D15', slot: 'day', line1: '白纸在这，', line2: '随时开口', punctuation: '。' },
  ],
  evening: [
    { id: 'E01', slot: 'evening', line1: '天色暗了，', line2: '今天留点什么', punctuation: '?' },
    { id: 'E02', slot: 'evening', line1: '忙完一阵，', line2: '此刻在想什么', punctuation: '?' },
    { id: 'E03', slot: 'evening', line1: '慢下来，', line2: '随口记一句', punctuation: '。' },
    { id: 'E10', slot: 'evening', line1: '明天要做的，', line2: '先放这里', punctuation: '?' },
    { id: 'E14', slot: 'evening', line1: '此刻的想法，', line2: '先折起来', punctuation: '。' },
  ],
  lateNight: [
    { id: 'N01', slot: 'lateNight', line1: '夜猫子，', line2: '此刻有什么灵感', punctuation: '?' },
    { id: 'N02', slot: 'lateNight', line1: '过了零点，', line2: '还在想什么', punctuation: '?' },
    { id: 'N08', slot: 'lateNight', line1: '醒着的话，', line2: '随口说一句', punctuation: '。' },
    { id: 'N06', slot: 'lateNight', line1: '这么晚了，', line2: '哪件事在敲门', punctuation: '?' },
    { id: 'N15', slot: 'lateNight', line1: '深夜纸笺，', line2: '随时落笔', punctuation: '。' },
  ],
};

interface PersistedGreetingState {
  lastIndexBySlot: Partial<Record<TimeGreetingSlot, number>>;
  lastVisitedAt: number;
  lastSlot: TimeGreetingSlot;
}

export function getTimeSlot(date: Date = new Date()): TimeGreetingSlot {
  const h = date.getHours();
  if (h >= 6 && h < 18) return 'day';
  if (h >= 18) return 'evening';
  return 'lateNight';
}

function readPersistedState(storage?: Storage | null): PersistedGreetingState | null {
  try {
    const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
    if (!store) return null;
    const raw = store.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as PersistedGreetingState;
  } catch {
    return null;
  }
}

function writePersistedState(state: PersistedGreetingState, storage?: Storage | null) {
  try {
    const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
    if (!store) return;
    store.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage failures
  }
}

/**
 * R1 精简轮换策略：
 * - 每次重开 App（advance = true）自动切到当前时段下一句（循环顺序永不连重）
 * - 从后台切回前台若离开 >= 15 分钟或跨越了时段线，自动轮换到新一句
 * - 停在页面内若未跨时段，安静保持不变
 */
export function pickGreetingForVisit(
  now: Date = new Date(),
  options: { forceAdvance?: boolean; storage?: Storage | null } = {}
): TimeGreetingItem {
  const slot = getTimeSlot(now);
  const rawPool = TIME_GREETINGS[slot];
  // 下午 16:00 之后不再提示“咖啡时间 / 振奋一下”，贴合真实生活作息
  const pool =
    slot === 'day' && now.getHours() >= 16
      ? rawPool.filter((item) => item.id !== 'D01' && item.id !== 'D02')
      : rawPool;
  const prev = readPersistedState(options.storage);
  const nowMs = now.getTime();

  const prevIdx = prev?.lastIndexBySlot?.[slot];
  const awayLongEnough = prev ? nowMs - prev.lastVisitedAt >= AWAY_ROTATE_MS : true;
  const crossedSlot = prev ? prev.lastSlot !== slot : true;
  const shouldAdvance = Boolean(options.forceAdvance) || awayLongEnough || crossedSlot || prevIdx === undefined;

  let nextIdx: number;
  if (prevIdx === undefined) {
    nextIdx = 0;
  } else if (shouldAdvance) {
    nextIdx = (prevIdx + 1) % pool.length;
  } else {
    nextIdx = prevIdx % pool.length;
  }

  writePersistedState(
    {
      lastIndexBySlot: {
        ...(prev?.lastIndexBySlot ?? {}),
        [slot]: nextIdx,
      },
      lastVisitedAt: shouldAdvance ? nowMs : (prev?.lastVisitedAt ?? nowMs),
      lastSlot: slot,
    },
    options.storage
  );

  return pool[nextIdx];
}

export function touchGreetingActivity(now: Date = new Date(), storage?: Storage | null): void {
  const prev = readPersistedState(storage);
  const slot = getTimeSlot(now);
  writePersistedState(
    {
      lastIndexBySlot: prev?.lastIndexBySlot ?? { [slot]: 0 },
      lastVisitedAt: now.getTime(),
      lastSlot: slot,
    },
    storage
  );
}
