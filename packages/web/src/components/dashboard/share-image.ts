import type { MacroTotals } from '@macrotracker/shared';
import { centerText, OVER_COLOR, ringLayout, ringProgress, ringSpecs } from './rings';

// The share PNG: the same nested rings as the Dashboard (rings.ts), with a
// legend beside them, fiber and sugar, and the streak. Always dark.

const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';

function pill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  dot: string,
  label: string,
  labelColor: string,
  value: string,
  tint: string,
) {
  ctx.font = `bold 14px ${FONT}`;
  const labelW = ctx.measureText(label).width;
  ctx.font = `14px ${FONT}`;
  const valueW = value ? ctx.measureText(value).width + 6 : 0;
  const w = 12 + 8 + 6 + labelW + valueW + 12;
  const h = 28;
  const r = h / 2;

  ctx.beginPath();
  ctx.roundRect(x, y - r, w, h, r);
  ctx.fillStyle = `rgba(${tint},0.10)`;
  ctx.fill();
  ctx.strokeStyle = `rgba(${tint},0.25)`;
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(x + 16, y, 4, 0, Math.PI * 2);
  ctx.fillStyle = dot;
  ctx.fill();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `bold 14px ${FONT}`;
  ctx.fillStyle = labelColor;
  ctx.fillText(label, x + 26, y);
  if (value) {
    ctx.font = `14px ${FONT}`;
    ctx.fillStyle = '#d1d5db';
    ctx.fillText(value, x + 26 + labelW + 6, y);
  }
  return w;
}

export function generateShareImage(
  totals: MacroTotals,
  targets: MacroTotals,
  streak: number,
  title: string,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const dpr = 3;
    const w = 600;
    const h = 400;
    const canvas = document.createElement('canvas');
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return reject(new Error('Canvas unavailable'));
    ctx.scale(dpr, dpr);

    ctx.fillStyle = '#030712';
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = '#f3f4f6';
    ctx.font = `bold 22px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(title, w / 2, 42);

    // Rings, left half.
    const size = 220;
    const cx = 40 + size / 2;
    const cy = 70 + size / 2;
    const specs = ringSpecs(totals, targets);
    specs.forEach((s, i) => {
      const { r, stroke } = ringLayout(size, i);
      ctx.lineWidth = stroke;
      ctx.lineCap = 'butt';
      ctx.globalAlpha = 0.2;
      ctx.strokeStyle = s.color;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
      const p = ringProgress(s.eaten, s.target);
      if (p > 0) {
        ctx.lineCap = 'round';
        ctx.strokeStyle = i === 0 && s.target > 0 && s.eaten > s.target ? OVER_COLOR : s.color;
        ctx.beginPath();
        ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p);
        ctx.stroke();
      }
    });

    const center = centerText(specs[0].eaten, specs[0].target);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = center.over ? OVER_COLOR : '#f9fafb';
    ctx.font = `bold 30px ${FONT}`;
    ctx.fillText(center.value, cx, cy - 8);
    ctx.fillStyle = center.over ? OVER_COLOR : '#9ca3af';
    ctx.font = `13px ${FONT}`;
    ctx.fillText(center.caption, cx, cy + 18);

    // Legend, right half.
    const lx = 300;
    let ly = 98;
    for (const s of specs) {
      ctx.beginPath();
      ctx.arc(lx + 6, ly, 6, 0, Math.PI * 2);
      ctx.fillStyle = s.color;
      ctx.fill();

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = `bold 16px ${FONT}`;
      ctx.fillStyle = '#e5e7eb';
      ctx.fillText(s.label, lx + 22, ly);

      const unit = s.key === 'calories' ? ' kcal' : 'g';
      const eaten = `${Math.round(s.eaten).toLocaleString('en-US')}`;
      const rest = ` / ${Math.round(s.target).toLocaleString('en-US')}${unit}`;
      ctx.font = `16px ${FONT}`;
      const restW = ctx.measureText(rest).width;
      ctx.font = `bold 16px ${FONT}`;
      const eatenW = ctx.measureText(eaten).width;
      const right = w - 40;
      ctx.fillStyle = s.target > 0 && s.eaten > s.target ? OVER_COLOR : '#f9fafb';
      ctx.fillText(eaten, right - restW - eatenW, ly);
      ctx.font = `16px ${FONT}`;
      ctx.fillStyle = '#9ca3af';
      ctx.fillText(rest, right - restW, ly);
      ly += 44;
    }

    // Fiber, sugar and streak, centred under everything.
    const rowY = 334;
    ctx.font = `bold 14px ${FONT}`;
    const pills: [string, string, string, string, string][] = [
      ['#22c55e', 'Fiber', '#4ade80', `${totals.fiberG}/${targets.fiberG}g`, '34,197,94'],
      ['#a855f7', 'Sugar', '#c084fc', `${totals.sugarG}/${targets.sugarG}g`, '168,85,247'],
    ];
    if (streak > 0) pills.push(['#f97316', `${streak} day streak`, '#fb923c', '', '249,115,22']);
    // Measure on a throwaway pass, then draw centred.
    const widths = pills.map(([dot, label, color, value, tint]) => {
      ctx.save();
      ctx.globalAlpha = 0;
      const pw = pill(ctx, 0, -100, dot, label, color, value, tint);
      ctx.restore();
      return pw;
    });
    const gap = 10;
    let px = (w - (widths.reduce((a, b) => a + b, 0) + gap * (pills.length - 1))) / 2;
    pills.forEach(([dot, label, color, value, tint], i) => {
      pill(ctx, px, rowY, dot, label, color, value, tint);
      px += widths[i] + gap;
    });

    ctx.fillStyle = '#4b5563';
    ctx.font = `12px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('macrotrackr', w / 2, h - 14);

    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not create image'))), 'image/png');
  });
}

/** Share the PNG (iOS share sheet / Web Share), or download it on desktop. */
export async function shareMacrosImage(blob: Blob): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const file = new File([blob], 'macros.png', { type: 'image/png' });
  if (navigator.share && (!navigator.canShare || navigator.canShare({ files: [file] }))) {
    try {
      await navigator.share({ files: [file] });
      return 'shared';
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') return 'cancelled';
      // Fall through to download.
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'macros.png';
  a.click();
  URL.revokeObjectURL(url);
  return 'downloaded';
}
