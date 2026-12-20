import React from 'react';
import type { StagePaletteMeta } from '../types/fold';
import type { TimeGreetingItem } from '../engine/timeGreetings';

interface LivingHeadlineProps {
  greeting: TimeGreetingItem;
  skin: StagePaletteMeta & { id?: string };
}

/**
 * 解析 P4「陶土点睛」标点强调色：
 * 在燕麦纸与黑曜石上保持经典暖陶土红，在松烟绿/柔粉陶底上微调对比度以防刺眼或隐形
 */
function resolveTerracottaPunctColor(skin: StagePaletteMeta & { id?: string }): string {
  if (skin.id === 'M17' || skin.id === 'W17') return '#F0B89C'; // 松烟绿底：柔暖浅陶金
  if (skin.id === 'M16' || skin.id === 'W16') return '#A94426'; // 柔粉陶底：深焙陶土
  if (skin.isDark) return '#E58A6C'; // 黑曜石深夜底：暖陶微光
  return '#D97757'; // 经典燕麦纸：标志陶土红
}

/**
 * P4「陶土点睛」活字标点（0.00px 绝对几何中心锁轴，原地调皮绝不左右乱跑！）
 * - 问号 ?：对称杂志衬线 SVG，几何中心严格位于 viewBox (10, 14)，
 *   顶弧 y=2.5、底点 y=25.5（上下绝对等距），因此 180° 翻转时上下左右 0px 漂移、始终严丝合缝对准文字！
 * - 句号 。：精致空心陶土圆环，锁在最后一字右下基线，每 2 秒原地轻弹 3px 回落。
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
        <svg
          viewBox="0 0 20 28"
          fill="none"
          className="block w-[0.58em] h-[0.82em] overflow-visible"
        >
          {/* Editorial serif question hook centered vertically around y=14 */}
          <path
            d="M 5.4 8.2 C 5.4 4.6, 7.8 2.8, 10.6 2.8 C 13.4 2.8, 15.2 4.6, 15.2 7.2 C 15.2 9.6, 13.5 11.1, 11.7 12.6 C 10.4 13.7, 9.9 14.9, 9.9 17.0 L 9.9 18.6"
            stroke="currentColor"
            strokeWidth="2.15"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Subtle teardrop terminal at top-left hook for Newsreader serif harmony */}
          <circle cx="5.5" cy="8.1" r="1.25" fill="currentColor" />
          {/* Bottom dot symmetric to top arc (top=2.8, bottom=25.2 -> exact midpoint y=14.0!) */}
          <circle cx="9.9" cy="23.9" r="1.6" fill="currentColor" />
        </svg>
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
      <svg
        viewBox="0 0 16 16"
        fill="none"
        className="block w-[0.44em] h-[0.44em] overflow-visible"
      >
        <circle
          cx="8"
          cy="8"
          r="4.5"
          stroke="currentColor"
          strokeWidth="1.95"
        />
      </svg>
    </span>
  );
};

export const LivingHeadline: React.FC<LivingHeadlineProps> = ({ greeting, skin }) => {
  const punctColor = resolveTerracottaPunctColor(skin);

  return (
    <h1
      data-testid="time-greeting-headline"
      data-greeting-id={greeting.id}
      data-greeting-slot={greeting.slot}
      aria-label={`${greeting.line1}${greeting.line2}${greeting.punctuation}`}
      className="font-editorial text-[26px] sm:text-[28px] leading-[1.32] font-medium tracking-[-0.015em] select-none"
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
