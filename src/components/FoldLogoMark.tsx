import React, { useId } from 'react';

interface FoldLogoMarkProps {
  size?: number;
  className?: string;
  clayColor?: string;
  sageColor?: string;
}

/**
 * Q02「叠纸负空间引」— Fold · 折声官方品牌标识
 * viewBox 紧贴手剪纸片真实墨迹边界 (12.8 14.8 74.4 72.4)，彻底消除四周虚白，
 * 确保左缘与下方正文严格共垂直黄金对齐线、纵向中心严格共水平黄金中线。
 */
export const FoldLogoMark: React.FC<FoldLogoMarkProps> = ({
  size = 21,
  className = '',
  clayColor = '#D97757',
  sageColor = '#5E7C63',
}) => {
  const maskId = useId();
  const height = Number((size * (72.4 / 74.4)).toFixed(2));

  return (
    <svg
      width={size}
      height={height}
      viewBox="12.8 14.8 74.4 72.4"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`block shrink-0 ${className}`}
      aria-hidden="true"
    >
      <defs>
        <mask id={maskId}>
          <rect x="0" y="0" width="100" height="100" fill="#FFFFFF" />
          {/* Left sculpted quote cutout */}
          <g transform="translate(35 51) rotate(1.7) scale(0.8)">
            <path
              d="M 11 -33 C -9 -25 -16 -6 -15 14 C -14 28 -2 34 8 28 C 17 22 17 8 8 3 C 0 -1 1 -15 13 -27 Z"
              fill="#000000"
            />
          </g>
          {/* Right sculpted quote cutout */}
          <g transform="translate(64 51) rotate(1.7) scale(0.8)">
            <path
              d="M 11 -33 C -9 -25 -16 -6 -15 14 C -14 28 -2 34 8 28 C 17 22 17 8 8 3 C 0 -1 1 -15 13 -27 Z"
              fill="#000000"
            />
          </g>
        </mask>
      </defs>

      <g mask={`url(#${maskId})`}>
        {/* Left hand-cut matte terracotta sheet */}
        <path
          d="M 18.6 16.5 L 46.5 15.1 Q 52.0 14.9 51.8 24.7 L 50.3 75.2 Q 50.0 85.0 44.8 84.8 L 19.2 83.4 Q 13.9 83.1 13.7 73.7 L 13.1 26.3 Q 13.0 16.9 18.6 16.5 Z"
          fill={clayColor}
        />
        {/* Right hand-cut matte sage sheet slightly offset vertically for tactile folded rhythm */}
        <path
          d="M 53.5 18.6 L 81.4 17.2 Q 87.0 17.0 86.9 26.5 L 86.1 75.4 Q 86.0 85.0 80.5 85.3 L 52.5 86.8 Q 47.0 87.0 47.1 77.5 L 47.9 28.5 Q 48.0 18.9 53.5 18.6 Z"
          fill={sageColor}
        />
      </g>
    </svg>
  );
};

interface FoldBrandLockupProps {
  subtitle: string;
  inkColor: string;
  mutedColor: string;
  isDark?: boolean;
  onClick?: () => void;
}

/**
 * 折声 Fold 顶栏黄金中线光学对齐锁字组
 * - Logo / Fold / 折声 三者视觉中心严格锁定在同一条水平黄金中轴（h-8 = 32px，与右侧画室胶囊等高共轴）
 * - Newsreader "Fold" 无下伸字母 (F/o/l/d)，补偿 +1.5px 抵消字形盒底部 descender 虚白，使其字帽中点精准落轴
 */
export const FoldBrandLockup: React.FC<FoldBrandLockupProps> = ({
  subtitle,
  inkColor,
  mutedColor,
  isDark = false,
  onClick,
}) => {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group h-8 inline-flex items-center gap-[8px] text-left cursor-pointer focus:outline-none select-none"
      aria-label={`Fold ${subtitle}`}
    >
      <span className="inline-flex items-center justify-center transition-transform duration-200 group-active:scale-92">
        <FoldLogoMark
          size={21}
          clayColor={isDark ? '#E18466' : '#D97757'}
          sageColor={isDark ? '#6D8D73' : '#5E7C63'}
        />
      </span>
      <span
        className="font-editorial text-[21px] font-semibold tracking-[-0.025em] leading-none translate-y-[1.5px]"
        style={{ color: inkColor }}
      >
        Fold
      </span>
      <span
        className="text-[12.5px] font-normal leading-none tracking-[0.02em] translate-y-[0.5px]"
        style={{ color: mutedColor }}
      >
        {subtitle}
      </span>
    </button>
  );
};
