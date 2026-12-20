import type { FoldNote } from '../types/fold';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function toIcsUtcStamp(ts: number): string {
  const d = new Date(ts);
  return (
    `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}` +
    `T${pad2(d.getUTCHours())}${pad2(d.getUTCMinutes())}${pad2(d.getUTCSeconds())}Z`
  );
}

function escapeIcsText(str: string): string {
  return str
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

/**
 * 构建标准 RFC 5545 .ics 日历内容（含到点 VALARM 提醒），
 * 可被 iOS Safari / macOS 直接导入「日历」实现系统级原生响铃。
 */
export function buildNoteIcsContent(note: FoldNote, fallbackStartMs = Date.now() + 5 * 60_000): string {
  const startMs = note.dueAt ?? fallbackStartMs;
  const endMs = startMs + 15 * 60_000;
  const summary = escapeIcsText(note.title || note.content.slice(0, 48) || '折声待办提醒');
  const description = escapeIcsText(
    `${note.content}${note.dueLabel ? `\n时间标签：${note.dueLabel}` : ''}\n—— 来自「折声 · Fold」`
  );
  const uid = `${note.id}@fold-voice-paper.local`;

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Fold Voice Paper//CN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${toIcsUtcStamp(Date.now())}`,
    `DTSTART:${toIcsUtcStamp(startMs)}`,
    `DTEND:${toIcsUtcStamp(endMs)}`,
    `SUMMARY:${summary}`,
    `DESCRIPTION:${description}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${summary}`,
    'TRIGGER:PT0M',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}

export function downloadNoteIcs(note: FoldNote): void {
  const content = buildNoteIcsContent(note);
  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `fold-reminder-${note.id.slice(-6)}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1200);
}

/**
 * 面向纸盒待办胶囊的温和倒计时/过期显示文案
 */
export function formatDueBadge(
  dueAt?: number,
  dueLabel?: string,
  nowMs = Date.now(),
  allDone = false
): { text: string; overdue: boolean; soon: boolean } | null {
  if (!dueAt && !dueLabel) return null;
  if (!dueAt || allDone) {
    return { text: dueLabel || '', overdue: false, soon: false };
  }

  const diffMs = dueAt - nowMs;
  const diffMin = Math.max(1, Math.round(diffMs / 60_000));
  const target = new Date(dueAt);
  const hhmm = `${pad2(target.getHours())}:${pad2(target.getMinutes())}`;

  if (diffMs <= 0) {
    const pastMin = Math.floor(-diffMs / 60_000);
    if (pastMin < 1) return { text: `已到点 · ${hhmm}`, overdue: true, soon: true };
    if (pastMin < 60) return { text: `已过 ${pastMin} 分钟 · ${hhmm}`, overdue: true, soon: true };
    return { text: dueLabel ? `已过 · ${dueLabel}` : `已到点 · ${hhmm}`, overdue: true, soon: false };
  }

  if (diffMin <= 60) {
    return { text: `${diffMin}分钟后 · ${hhmm}`, overdue: false, soon: true };
  }

  return { text: dueLabel || hhmm, overdue: false, soon: false };
}
