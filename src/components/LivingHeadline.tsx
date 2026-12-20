import React from 'react';
import type { StagePaletteMeta } from '../types/fold';
import type { TimeGreetingItem } from '../engine/timeGreetings';

interface LivingHeadlineProps {
  greeting: TimeGreetingItem;
  skin: StagePaletteMeta & { id?: string };
  className?: string;
}

/**
 * 解析 P4「陶土点睛」标点强调色（随皮肤深浅自适应对比度）
 */
function resolveTerracottaPunctColor(skin: StagePaletteMeta & { id?: string }): string {
  if (skin.id === 'M17' || skin.id === 'W17') return '#F0B89C';
  if (skin.id === 'M16' || skin.id === 'W16') return '#A94426';
  if (skin.isDark) return '#E58A6C';
  return '#D97757';
}

/**
 * P4「陶土点睛」纯正衬线活字标点：
 * - 问号 ?：使用真正的 Newsreader 衬线字符（优雅笔锋粗细变化、顶部水滴饰线、底部圆点），
 *   配合紧凑对称盒与精确光学中心 transform-origin，180° 原地翻转绝不跑偏！
 * - 句号 。：使用真正的 Noto Serif SC 衬线空心句号，收紧右侧多余全角留白，锁底原地轻弹。
 */
const LivingPunctuation: React.FC<{ mark: '?' | '。'; color: string }> = ({ mark, color }) => {
  if (mark === '?') {
    return (
      <span
        aria-hidden="true"
        data-testid="living-punct"
        data-punct-kind="question"
        className="fold-punct-anchor fold-punct-question"
        style={{ color }}
      >
        ?
      </span>
    );
  }

  return (
    <span
      aria-hidden="true"
      data-testid="living-punct"
      data-punct-kind="period"
      className="fold-punct-anchor fold-punct-period"
      style={{ color }}
    >
      。
    </span>
  );
};

export const LivingHeadline: React.FC<LivingHeadlineProps> = ({ greeting, skin, className = '' }) => {
  const punctColor = resolveTerracottaPunctColor(skin);

  return (
    <h1
      data-testid="time-greeting-headline"
      data-greeting-id={greeting.id}
      data-greeting-slot={greeting.slot}
      aria-label={`${greeting.line1}${greeting.line2}${greeting.punctuation}`}
      className={`font-editorial text-[26px] sm:text-[28px] leading-[1.32] font-medium tracking-[-0.015em] select-none ${className}`}
      style={{ color: skin.ink }}
    >
      <span>{greeting.line1}</span>
      <br />
      <span className="inline-flex items-baseline">
        <span>{greeting.line2}</span>
        <LivingPunctuation mark={greeting.punctuation} color={punctColor} />
      </span>
    </h1>
  );
};
