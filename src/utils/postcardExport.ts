import { getCoverPresetMeta, getCrayonWash, splitIntoSentences } from '../engine/noteStyling';
import { getPhotoBlob } from '../store/photoVault';
import type { FoldNote } from '../types/fold';

const CATEGORY_LABELS: Record<FoldNote['category'], string> = {
  memo: '随记纸笺',
  todo: '待办纸笺',
  idea: '灵感纸笺',
};

function loadBlobImage(blob: Blob): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.src = url;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, r);
  ctx.clip();
  const imgRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
  const boxRatio = w / h;
  let sx = 0;
  let sy = 0;
  let sw = img.naturalWidth;
  let sh = img.naturalHeight;
  if (imgRatio > boxRatio) {
    sw = img.naturalHeight * boxRatio;
    sx = (img.naturalWidth - sw) / 2;
  } else {
    sh = img.naturalWidth / boxRatio;
    sy = (img.naturalHeight - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  ctx.restore();
}

interface StyledChar {
  ch: string;
  bold: boolean;
  wash?: string;
}

const NO_LINE_START_PUNCT = /^[。！？!?，,、；;：:）】》”’]$/;

function wrapStyledText(
  ctx: CanvasRenderingContext2D,
  chars: StyledChar[],
  maxWidth: number,
  fontSize: number
): StyledChar[][] {
  const lines: StyledChar[][] = [];
  let current: StyledChar[] = [];
  let width = 0;

  for (const item of chars) {
    if (item.ch === '\n') {
      lines.push(current);
      current = [];
      width = 0;
      continue;
    }
    ctx.font = `${item.bold ? 700 : 400} ${fontSize}px "Noto Sans SC", -apple-system, sans-serif`;
    const cw = ctx.measureText(item.ch).width;
    const isForbiddenStart = NO_LINE_START_PUNCT.test(item.ch);
    if (width + cw > maxWidth && current.length > 0 && !isForbiddenStart) {
      lines.push(current);
      current = [item];
      width = cw;
    } else {
      current.push(item);
      width += cw;
    }
  }
  if (current.length > 0) lines.push(current);
  return lines;
}

/**
 * F11 终审定稿：将 N05 封面、衬线标题、7 色蜡笔高光与重墨加粗、插图与落款
 * 渲染为博物馆级高清棉纸明信片 PNG（1080px 宽，自适应高度）。
 */
export async function renderNotePostcardPng(note: FoldNote): Promise<string> {
  const coverImg =
    note.cover?.type === 'photo'
      ? await getPhotoBlob(note.cover.photoId).then((b) => (b ? loadBlobImage(b) : null))
      : null;

  const firstBodyPhotoId = note.photoIds?.[0];
  const bodyImg = firstBodyPhotoId
    ? await getPhotoBlob(firstBodyPhotoId).then((b) => (b ? loadBlobImage(b) : null))
    : null;

  const W = 1080;
  const PAD_OUTER = 72;
  const CARD_X = PAD_OUTER;
  const CARD_W = W - PAD_OUTER * 2; // 936
  const INNER_PAD = 56;
  const TEXT_X = CARD_X + INNER_PAD;
  const TEXT_W = CARD_W - INNER_PAD * 2; // 824

  // Measure layout height first using a scratch canvas
  const measureCanvas = document.createElement('canvas');
  measureCanvas.width = W;
  measureCanvas.height = 100;
  const mctx = measureCanvas.getContext('2d')!;

  const hasCover = Boolean(note.cover);
  const coverH = hasCover ? 248 : 0;

  // Title lines
  const titleLines: string[] = [];
  if (note.title?.trim()) {
    mctx.font = '600 48px "Newsreader", "Noto Serif SC", Georgia, serif';
    let line = '';
    for (const ch of note.title.trim()) {
      if (mctx.measureText(line + ch).width > TEXT_W && line) {
        titleLines.push(line);
        line = ch;
      } else {
        line += ch;
      }
    }
    if (line) titleLines.push(line);
  }

  // Body styled chars (sentences with highlights & bold)
  const boldSet = new Set(note.boldSentences ?? []);
  const sentences = splitIntoSentences(note.content || '');
  const styledChars: StyledChar[] = [];
  sentences.forEach((seg, idx) => {
    const isBold = boldSet.has(idx);
    const hl = note.highlights?.[idx];
    const wash = hl ? getCrayonWash(hl, false) : undefined;
    for (const ch of seg) {
      styledChars.push({ ch, bold: isBold, wash });
    }
  });

  const bodyLines =
    note.category === 'todo' && note.todos.length > 0
      ? []
      : wrapStyledText(mctx, styledChars, TEXT_W, 33);

  const todoCount = note.category === 'todo' ? note.todos.length : 0;
  const bodyBlockH =
    todoCount > 0 ? todoCount * 62 + 12 : Math.max(1, bodyLines.length) * 56;
  const titleBlockH = titleLines.length > 0 ? titleLines.length * 64 + 26 : 0;
  const photoBlockH = bodyImg ? 340 + 36 : 0;
  const tagsBlockH = note.tags && note.tags.length > 0 ? 52 : 0;

  const cardH =
    INNER_PAD +
    coverH +
    (hasCover ? 40 : 8) +
    titleBlockH +
    bodyBlockH +
    photoBlockH +
    tagsBlockH +
    96; // footer + bottom padding

  const H = Math.max(820, cardH + PAD_OUTER * 2);

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  // Warm oat museum mat background
  ctx.fillStyle = '#EFECE2';
  ctx.fillRect(0, 0, W, H);

  // Subtle card elevation shadow
  ctx.save();
  ctx.shadowColor = 'rgba(26, 25, 23, 0.12)';
  ctx.shadowBlur = 44;
  ctx.shadowOffsetY = 18;
  ctx.fillStyle = '#FFFDF8';
  drawRoundedRect(ctx, CARD_X, PAD_OUTER, CARD_W, H - PAD_OUTER * 2, 34);
  ctx.fill();
  ctx.restore();

  // Crisp matte border
  ctx.strokeStyle = '#E4DDD0';
  ctx.lineWidth = 2.5;
  drawRoundedRect(ctx, CARD_X, PAD_OUTER, CARD_W, H - PAD_OUTER * 2, 34);
  ctx.stroke();

  let y = PAD_OUTER + INNER_PAD;

  // 1. N05 Narrow Cover (photo or 5-color matte earth preset with subtle paper stipple)
  if (note.cover) {
    if (note.cover.type === 'photo' && coverImg) {
      drawCoverImage(ctx, coverImg, TEXT_X, y, TEXT_W, coverH, 24);
    } else if (note.cover.type === 'preset') {
      const preset = getCoverPresetMeta(note.cover.presetId);
      ctx.save();
      drawRoundedRect(ctx, TEXT_X, y, TEXT_W, coverH, 24);
      ctx.fillStyle = preset.hex;
      ctx.fill();
      ctx.clip();
      ctx.fillStyle = preset.dotHex;
      for (let gx = TEXT_X + 24; gx < TEXT_X + TEXT_W; gx += 42) {
        for (let gy = y + 24; gy < y + coverH; gy += 42) {
          ctx.beginPath();
          ctx.arc(gx, gy, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }
    y += coverH + 44;
  } else {
    y += 12;
  }

  // 2. Editorial Serif Title
  if (titleLines.length > 0) {
    ctx.fillStyle = '#141413';
    ctx.font = '600 48px "Newsreader", "Noto Serif SC", Georgia, serif';
    ctx.textBaseline = 'top';
    for (const ln of titleLines) {
      ctx.fillText(ln, TEXT_X, y);
      y += 64;
    }
    y += 22;
  }

  // 3. Body or Todos (with real 7-color crayon highlights & heavy ink bold)
  ctx.textBaseline = 'top';
  if (note.category === 'todo' && note.todos.length > 0) {
    for (const td of note.todos) {
      const rowWash = td.highlight ? getCrayonWash(td.highlight, false) : undefined;
      if (rowWash) {
        ctx.fillStyle = rowWash;
        drawRoundedRect(ctx, TEXT_X - 10, y - 6, TEXT_W + 20, 48, 12);
        ctx.fill();
      }
      // Checkbox
      ctx.strokeStyle = td.done ? '#1A1917' : '#A9A091';
      ctx.fillStyle = td.done ? '#1A1917' : 'transparent';
      ctx.lineWidth = 2.6;
      drawRoundedRect(ctx, TEXT_X, y + 4, 28, 28, 8);
      if (td.done) ctx.fill();
      else ctx.stroke();

      if (td.done) {
        ctx.strokeStyle = '#FAF9F5';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(TEXT_X + 7, y + 18);
        ctx.lineTo(TEXT_X + 13, y + 24);
        ctx.lineTo(TEXT_X + 22, y + 12);
        ctx.stroke();
      }

      ctx.fillStyle = td.done ? '#999286' : '#1A1917';
      ctx.font = `${td.bold ? 700 : 400} 32px "Noto Sans SC", -apple-system, sans-serif`;
      const txt = td.text.slice(0, 26);
      ctx.fillText(txt, TEXT_X + 44, y + 1);
      if (td.done) {
        const tw = ctx.measureText(txt).width;
        ctx.strokeStyle = '#A9A091';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(TEXT_X + 44, y + 18);
        ctx.lineTo(TEXT_X + 44 + tw, y + 18);
        ctx.stroke();
      }
      y += 62;
    }
    y += 12;
  } else {
    for (const line of bodyLines) {
      let cx = TEXT_X;
      // First pass: crayon highlights per contiguous wash run
      let runStart = 0;
      let runX = cx;
      while (runStart < line.length) {
        const wash = line[runStart].wash;
        let runW = 0;
        let end = runStart;
        while (end < line.length && line[end].wash === wash) {
          const item = line[end];
          ctx.font = `${item.bold ? 700 : 400} 33px "Noto Sans SC", -apple-system, sans-serif`;
          runW += ctx.measureText(item.ch).width;
          end++;
        }
        if (wash && runW > 0) {
          ctx.fillStyle = wash;
          drawRoundedRect(ctx, runX - 4, y - 2, runW + 8, 42, 9);
          ctx.fill();
        }
        runX += runW;
        runStart = end;
      }

      // Second pass: crisp ink characters
      for (const item of line) {
        ctx.font = `${item.bold ? 700 : 400} 33px "Noto Sans SC", -apple-system, sans-serif`;
        ctx.fillStyle = item.bold ? '#141413' : '#3C3934';
        ctx.fillText(item.ch, cx, y);
        cx += ctx.measureText(item.ch).width;
      }
      y += 56;
    }
  }

  // 4. Optional first inline photo
  if (bodyImg) {
    y += 24;
    drawCoverImage(ctx, bodyImg, TEXT_X, y, TEXT_W, 340, 22);
    y += 352;
  }

  // 5. Optional tags
  if (note.tags && note.tags.length > 0) {
    y += 16;
    ctx.font = '500 22px "Noto Sans SC", Inter, sans-serif';
    ctx.fillStyle = '#7E776B';
    ctx.fillText(note.tags.map((t) => `# ${t}`).join('   '), TEXT_X, y);
    y += 38;
  }

  // 6. Editorial Colophon Footer
  const footerY = H - PAD_OUTER - INNER_PAD - 26;
  ctx.strokeStyle = '#EAE3D6';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(TEXT_X, footerY - 22);
  ctx.lineTo(TEXT_X + TEXT_W, footerY - 22);
  ctx.stroke();

  ctx.fillStyle = '#2A2825';
  ctx.font = '600 24px "Newsreader", "Noto Serif SC", Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText('Fold · 折声', TEXT_X, footerY);

  const dt = new Date(note.createdAt);
  const stamp = `${dt.getFullYear()}.${String(dt.getMonth() + 1).padStart(2, '0')}.${String(dt.getDate()).padStart(2, '0')} · ${CATEGORY_LABELS[note.category]}`;
  ctx.fillStyle = '#928B7E';
  ctx.font = '400 22px Inter, "Noto Sans SC", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(stamp, TEXT_X + TEXT_W, footerY + 2);
  ctx.textAlign = 'left';

  return canvas.toDataURL('image/png');
}

export function downloadDataUrl(dataUrl: string, filename: string): void {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}
