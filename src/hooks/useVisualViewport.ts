import { useEffect, useState } from 'react';

export interface VisualViewportState {
  height: number;
  offsetTop: number;
  keyboardInset: number;
  keyboardOpen: boolean;
}

export function useVisualViewport(): VisualViewportState {
  const [vp, setVp] = useState<VisualViewportState>(() => {
    const h = typeof window !== 'undefined' ? window.visualViewport?.height ?? window.innerHeight : 844;
    return {
      height: Math.round(h),
      offsetTop: 0,
      keyboardInset: 0,
      keyboardOpen: false,
    };
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let baselineHeight = Math.max(window.innerHeight, window.visualViewport?.height ?? window.innerHeight);
    let lastWidth = Math.round(window.visualViewport?.width ?? window.innerWidth);

    const update = () => {
      const vv = window.visualViewport;
      const height = Math.round(vv ? vv.height : window.innerHeight);
      const width = Math.round(vv ? vv.width : window.innerWidth);
      const offsetTop = Math.round(vv ? vv.offsetTop : 0);

      // Reset baseline on orientation / viewport width change or when keyboard closes
      if (Math.abs(width - lastWidth) > 40) {
        lastWidth = width;
        baselineHeight = Math.max(window.innerHeight, height);
      } else if (height > baselineHeight - 24) {
        baselineHeight = Math.max(window.innerHeight, height);
      }

      // Keyboard inset is pure visual viewport shrinkage (do NOT subtract offsetTop on iOS!)
      const rawInset = Math.max(0, baselineHeight - height);
      const keyboardOpen = rawInset > 105;

      setVp((prev) => {
        if (
          prev.height === height &&
          prev.offsetTop === offsetTop &&
          prev.keyboardOpen === keyboardOpen &&
          Math.abs(prev.keyboardInset - rawInset) < 3
        ) {
          return prev;
        }
        return {
          height,
          offsetTop,
          keyboardInset: keyboardOpen ? Math.round(rawInset) : 0,
          keyboardOpen,
        };
      });
    };

    update();
    window.addEventListener('resize', update);
    window.visualViewport?.addEventListener('resize', update);
    window.visualViewport?.addEventListener('scroll', update);
    return () => {
      window.removeEventListener('resize', update);
      window.visualViewport?.removeEventListener('resize', update);
      window.visualViewport?.removeEventListener('scroll', update);
    };
  }, []);

  return vp;
}
