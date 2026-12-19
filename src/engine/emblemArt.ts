import type { EmblemId, IdeaEmblemId, TodoEmblemId } from '../types/fold';

export interface EmblemMeta<T extends EmblemId = EmblemId> {
  id: T;
  name: string;
  desc: string;
}

export const TODO_EMBLEMS: EmblemMeta<TodoEmblemId>[] = [
  { id: 'T01', name: '破框干笔勾', desc: '陶土方片 + 豪爽破框炭墨大勾' },
  { id: 'T02', name: '墨框陶土核', desc: '空心干笔方框包住陶土鹅卵石' },
  { id: 'T03', name: '折角小纸笺', desc: '带白折角的陶土便签 + 两道墨横' },
  { id: 'T04', name: '手绘单圈钟', desc: '陶土圆盘 + 干笔表针，贴合时间' },
  { id: 'T05', name: '插旗立项', desc: '陶土三角小旗 + 粗墨旗杆' },
  { id: 'T06', name: '结绳记事', desc: '圆润干笔丝带结绕住陶土核' },
  { id: 'T07', name: '温润小铃铛', desc: '陶土小铃身 + 墨舌与轻振微弧' },
  { id: 'T08', name: '竖块清单条', desc: '陶土竖块配三道干笔墨横' },
  { id: 'T09', name: '朱砂圆勾印', desc: '手剪陶土圆印 + 留白负形干笔勾' },
  { id: 'T10', name: '纸角大头针', desc: '斜插纸面的陶土圆头图钉' },
];

export const IDEA_EMBLEMS: EmblemMeta<IdeaEmblemId>[] = [
  { id: 'I01', name: '四芒灵光核', desc: '松烟圆核轻绽四笔炭墨短芒' },
  { id: 'I02', name: '手剪双引号', desc: '厚实松烟前引号，呼应大引号水印' },
  { id: 'I03', name: '干笔小灯泡', desc: '无描边松烟暖泡 + 两笔灯口微光' },
  { id: 'I04', name: '斜立小羽笔', desc: '松烟剪纸羽叶 + 炭墨羽轴' },
  { id: 'I05', name: '嫩芽破土', desc: '两片不对称松烟小叶从墨线冒头' },
  { id: 'I06', name: '摊开小书页', desc: '两页松烟剪纸对开微书 + 中缝墨线' },
  { id: 'I07', name: '飞鸟掠云石', desc: '一笔洒脱墨鸟掠过松烟小石' },
  { id: 'I08', name: '墨滴落涟漪', desc: '松烟墨滴落入炭墨椭圆水波' },
  { id: 'I09', name: '松烟弯月星', desc: '手剪松烟新月抱住一粒炭墨星' },
  { id: 'I10', name: '一折纸飞机', desc: '斜飞松烟纸飞机 + 炭墨折痕' },
];

export function getTodoEmblemMeta(id: TodoEmblemId) {
  return TODO_EMBLEMS.find((e) => e.id === id) ?? TODO_EMBLEMS[0];
}

export function getIdeaEmblemMeta(id: IdeaEmblemId) {
  return IDEA_EMBLEMS.find((e) => e.id === id) ?? IDEA_EMBLEMS[0];
}

// ================= CLAUDE-STYLE HAND-DRAWN MICRO EMBLEM CANVAS RENDERER =================

function rng(seed: number) {
  return () => {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function poly(ctx: CanvasRenderingContext2D, pts: [number, number][], fill: string, a = 1) {
  ctx.save();
  ctx.globalAlpha = a;
  ctx.fillStyle = fill;
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function pebble(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  rot: number,
  fill: string,
  seed: number,
  a = 1
) {
  const r = rng(seed);
  const n = 12;
  const pts: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const ag = (i / n) * Math.PI * 2;
    const j = 0.9 + r() * 0.18;
    pts.push([Math.cos(ag) * rx * j, Math.sin(ag) * ry * j]);
  }
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rot);
  ctx.globalAlpha = a;
  ctx.fillStyle = fill;
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const p0 = pts[i];
    const p1 = pts[(i + 1) % n];
    const mx = (p0[0] + p1[0]) / 2;
    const my = (p0[1] + p1[1]) / 2;
    if (i === 0) ctx.moveTo(mx, my);
    else ctx.quadraticCurveTo(p0[0], p0[1], mx, my);
  }
  ctx.quadraticCurveTo(pts[0][0], pts[0][1], (pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function dryStroke(
  ctx: CanvasRenderingContext2D,
  pts: [number, number][],
  { w = 13, col = '#181715', seed = 1, a = 0.96 }: { w?: number; col?: string; seed?: number; a?: number } = {}
) {
  const r = rng(seed);
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const passes = [
    { off: 0, wf: 0.86, af: 0.96 },
    { off: -0.22, wf: 0.42, af: 0.55 },
    { off: 0.22, wf: 0.42, af: 0.55 },
  ];
  for (const p of passes) {
    ctx.beginPath();
    ctx.strokeStyle = col;
    ctx.globalAlpha = a * p.af;
    ctx.lineWidth = Math.max(1.8, w * p.wf);
    pts.forEach(([x, y], i) => {
      const jx = (r() - 0.5) * 1.4 + p.off * w * 0.35;
      const jy = (r() - 0.5) * 1.4 + p.off * w * 0.35;
      if (i === 0) ctx.moveTo(x + jx, y + jy);
      else ctx.lineTo(x + jx, y + jy);
    });
    ctx.stroke();
  }
  ctx.restore();
}

function arcPts(cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, n = 18): [number, number][] {
  const o: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + (a1 - a0) * (i / n);
    o.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
  }
  return o;
}

export function drawEmblem(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  id: EmblemId,
  darkSurface = false
) {
  const CLAY = darkSurface ? '#E38464' : '#D97757';
  const SAGE = darkSurface ? '#88AD8D' : '#5E8264';
  const INK = darkSurface ? '#F4F2EC' : '#181715';
  const PAPER = darkSurface ? '#26231F' : '#FAF8F2';

  ctx.clearRect(0, 0, W, H);
  ctx.save();
  ctx.scale(W / 160, H / 160);

  switch (id) {
    // ============ TODO EMBLEMS T01–T10 ============
    case 'T01':
      poly(ctx, [[28, 38], [114, 34], [118, 124], [32, 128]], CLAY);
      dryStroke(ctx, [[46, 84], [72, 110], [134, 38]], { w: 16, col: INK, seed: 101 });
      break;
    case 'T02':
      pebble(ctx, 84, 82, 26, 24, 0.2, CLAY, 102);
      dryStroke(ctx, [[32, 34], [126, 32], [128, 126], [34, 128], [32, 34]], { w: 13, col: INK, seed: 103 });
      break;
    case 'T03':
      poly(ctx, [[36, 26], [102, 24], [128, 52], [124, 134], [38, 136]], CLAY);
      poly(ctx, [[102, 24], [100, 54], [128, 52]], PAPER);
      dryStroke(ctx, [[54, 82], [106, 80]], { w: 12, col: INK, seed: 104 });
      dryStroke(ctx, [[54, 108], [92, 106]], { w: 12, col: INK, seed: 105 });
      break;
    case 'T04':
      pebble(ctx, 82, 82, 54, 52, -0.06, CLAY, 106);
      dryStroke(ctx, [[82, 48], [82, 84], [110, 96]], { w: 13, col: INK, seed: 107 });
      break;
    case 'T05':
      poly(ctx, [[52, 32], [134, 56], [54, 88]], CLAY);
      dryStroke(ctx, [[50, 26], [48, 136]], { w: 14, col: INK, seed: 108 });
      dryStroke(ctx, [[30, 136], [74, 134]], { w: 12, col: INK, seed: 109 });
      break;
    case 'T06':
      pebble(ctx, 80, 68, 22, 20, 0.1, CLAY, 110);
      dryStroke(
        ctx,
        [
          [34, 126],
          [56, 102],
          ...arcPts(80, 68, 30, 28, Math.PI * 0.72, -Math.PI * 1.12, 16),
          [104, 102],
          [126, 126],
        ],
        { w: 13, col: INK, seed: 111 }
      );
      break;
    case 'T07':
      poly(ctx, [[80, 32], [114, 58], [124, 110], [36, 112], [46, 58]], CLAY);
      pebble(ctx, 80, 124, 13, 12, 0, INK, 112);
      dryStroke(ctx, [[128, 48], [142, 36]], { w: 10, col: INK, seed: 113 });
      dryStroke(ctx, [[132, 74], [146, 72]], { w: 10, col: INK, seed: 114 });
      break;
    case 'T08':
      poly(ctx, [[28, 32], [58, 30], [56, 130], [26, 128]], CLAY);
      dryStroke(ctx, [[74, 54], [134, 52]], { w: 15, col: INK, seed: 115 });
      dryStroke(ctx, [[74, 86], [128, 84]], { w: 15, col: INK, seed: 116 });
      dryStroke(ctx, [[74, 118], [110, 116]], { w: 15, col: INK, seed: 117 });
      break;
    case 'T09':
      pebble(ctx, 80, 80, 56, 54, 0.14, CLAY, 118);
      dryStroke(ctx, [[54, 82], [74, 102], [110, 58]], { w: 15, col: '#FAF8F2', seed: 119 });
      break;
    case 'T10':
      pebble(ctx, 94, 62, 34, 30, 0.45, CLAY, 120);
      dryStroke(ctx, [[72, 84], [34, 128]], { w: 14, col: INK, seed: 121 });
      dryStroke(ctx, [[64, 56], [108, 96]], { w: 12, col: INK, seed: 122 });
      break;

    // ============ IDEA EMBLEMS I01–I10 ============
    case 'I01':
      pebble(ctx, 80, 80, 26, 26, 0.1, SAGE, 201);
      dryStroke(ctx, [[80, 22], [80, 46]], { w: 13, col: INK, seed: 202 });
      dryStroke(ctx, [[80, 114], [80, 138]], { w: 13, col: INK, seed: 203 });
      dryStroke(ctx, [[22, 80], [46, 80]], { w: 13, col: INK, seed: 204 });
      dryStroke(ctx, [[114, 80], [138, 80]], { w: 13, col: INK, seed: 205 });
      break;
    case 'I02':
      pebble(ctx, 54, 96, 22, 24, 0.1, SAGE, 206);
      dryStroke(ctx, [[44, 88], [52, 54], [70, 36]], { w: 14, col: SAGE, seed: 207 });
      pebble(ctx, 106, 96, 22, 24, 0.1, SAGE, 208);
      dryStroke(ctx, [[96, 88], [104, 54], [122, 36]], { w: 14, col: SAGE, seed: 209 });
      break;
    case 'I03':
      pebble(ctx, 80, 68, 38, 42, 0.04, SAGE, 210);
      dryStroke(ctx, [[62, 118], [98, 116]], { w: 12, col: INK, seed: 211 });
      dryStroke(ctx, [[68, 136], [92, 134]], { w: 11, col: INK, seed: 212 });
      dryStroke(ctx, [[126, 40], [140, 28]], { w: 10, col: INK, seed: 213 });
      dryStroke(ctx, [[34, 40], [20, 28]], { w: 10, col: INK, seed: 214 });
      break;
    case 'I04':
      pebble(ctx, 88, 68, 28, 56, 0.56, SAGE, 215);
      dryStroke(ctx, [[122, 34], [38, 128]], { w: 12, col: INK, seed: 216 });
      break;
    case 'I05':
      pebble(ctx, 60, 66, 26, 18, 0.6, SAGE, 217);
      pebble(ctx, 104, 56, 30, 19, -0.55, SAGE, 218);
      dryStroke(ctx, [[80, 126], [80, 74]], { w: 12, col: INK, seed: 219 });
      dryStroke(ctx, [[36, 128], [126, 124]], { w: 13, col: INK, seed: 220 });
      break;
    case 'I06':
      poly(ctx, [[22, 48], [78, 56], [76, 122], [26, 114]], SAGE);
      poly(ctx, [[82, 56], [138, 48], [134, 114], [84, 122]], SAGE);
      dryStroke(ctx, [[80, 52], [80, 126]], { w: 11, col: INK, seed: 221 });
      dryStroke(ctx, [[110, 32], [124, 18]], { w: 9, col: INK, seed: 222 });
      break;
    case 'I07':
      pebble(ctx, 96, 94, 42, 30, -0.1, SAGE, 223);
      dryStroke(ctx, [[26, 62], [58, 44], [76, 70], [102, 42], [132, 58]], { w: 13, col: INK, seed: 224 });
      break;
    case 'I08':
      poly(ctx, [[80, 24], [104, 68], [96, 94], [64, 94], [56, 68]], SAGE);
      pebble(ctx, 80, 82, 22, 18, 0, SAGE, 225);
      dryStroke(ctx, arcPts(80, 116, 48, 18, 0, Math.PI * 2, 22), { w: 11, col: INK, seed: 226 });
      break;
    case 'I09':
      ctx.save();
      pebble(ctx, 78, 82, 48, 48, 0, SAGE, 227);
      ctx.globalCompositeOperation = 'destination-out';
      ctx.beginPath();
      ctx.arc(102, 68, 38, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      pebble(ctx, 112, 60, 15, 15, 0.2, INK, 228);
      break;
    case 'I10':
      poly(ctx, [[22, 74], [138, 34], [96, 128], [72, 92]], SAGE);
      dryStroke(ctx, [[132, 38], [68, 94], [66, 124]], { w: 11, col: INK, seed: 229 });
      break;
  }

  ctx.restore();
}
