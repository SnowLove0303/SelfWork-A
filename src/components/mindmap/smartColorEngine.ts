/**
 * L2 Pure Smart Color Engine: Algorithmic HSL Harmony Theme Generator with WCAG Contrast Floor.
 *
 * Given any single seed hex color + surface mode ('dark' | 'light'), deterministically generates
 * a full `MindMapColorThemePreset` covering central, main, sub, floating, summary, boundary,
 * relationship, and callout roles with guaranteed WCAG AA foreground/background legibility.
 * Zero business literals, zero DOM/IO dependencies.
 */

import type {
  MindMapColorThemePreset,
  MindMapSurfaceMode,
} from '../../types/mindmap.ts';

export interface HslColor {
  h: number; // 0..360
  s: number; // 0..100
  l: number; // 0..100
}

export function parseHexColor(hex: string): { r: number; g: number; b: number } | null {
  const cleaned = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    return {
      r: parseInt(cleaned[0] + cleaned[0], 16),
      g: parseInt(cleaned[1] + cleaned[1], 16),
      b: parseInt(cleaned[2] + cleaned[2], 16),
    };
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return {
      r: parseInt(cleaned.slice(0, 2), 16),
      g: parseInt(cleaned.slice(2, 4), 16),
      b: parseInt(cleaned.slice(4, 6), 16),
    };
  }
  return null;
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((c) => c.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

export function rgbToHsl(r: number, g: number, b: number): HslColor {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (delta > 0) {
    s = delta / (1 - Math.abs(2 * l - 1));
    if (max === rn) h = ((gn - bn) / delta) % 6;
    else if (max === gn) h = (bn - rn) / delta + 2;
    else h = (rn - gn) / delta + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h: Math.round(h), s: Math.round(s * 100), l: Math.round(l * 100) };
}

export function hslToHex(h: number, s: number, l: number): string {
  const hn = ((h % 360) + 360) % 360;
  const sn = Math.max(0, Math.min(100, s)) / 100;
  const ln = Math.max(0, Math.min(100, l)) / 100;
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = ln - c / 2;
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (hn < 60) [r1, g1, b1] = [c, x, 0];
  else if (hn < 120) [r1, g1, b1] = [x, c, 0];
  else if (hn < 180) [r1, g1, b1] = [0, c, x];
  else if (hn < 240) [r1, g1, b1] = [0, x, c];
  else if (hn < 300) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];
  return rgbToHex((r1 + m) * 255, (g1 + m) * 255, (b1 + m) * 255);
}

export function relativeLuminance(hex: string): number {
  const rgb = parseHexColor(hex);
  if (!rgb) return 0;
  const toLinear = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(rgb.r) + 0.7152 * toLinear(rgb.g) + 0.0722 * toLinear(rgb.b);
}

export function computeContrastRatio(hexA: string, hexB: string): number {
  const la = relativeLuminance(hexA);
  const lb = relativeLuminance(hexB);
  const hi = Math.max(la, lb);
  const lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * Picks high-contrast foreground text color against a surface hex (WCAG AA >= 4.5:1).
 */
export function pickReadableTextColor(bgHex: string, lightInk = '#F8FAFC', darkInk = '#0F172A'): string {
  const cLight = computeContrastRatio(bgHex, lightInk);
  const cDark = computeContrastRatio(bgHex, darkInk);
  return cLight >= cDark ? lightInk : darkInk;
}

/**
 * Adjusts surface lightness strictly until WCAG AA contrast (>= minRatio) holds for ALL 360° hues
 * (including perceptually bright yellow/cyan/teal hues).
 */
export function enforceContrastSurface(
  h: number,
  s: number,
  initialL: number,
  stepDirection: -1 | 1,
  minRatio = 4.6,
): { bg: string; fg: string } {
  let l = initialL;
  for (let i = 0; i < 16; i += 1) {
    const bg = hslToHex(h, s, l);
    const fg = pickReadableTextColor(bg);
    if (computeContrastRatio(bg, fg) >= minRatio) {
      return { bg, fg };
    }
    l = Math.max(6, Math.min(96, l + stepDirection * 4));
  }
  const bg = hslToHex(h, s, l);
  return { bg, fg: pickReadableTextColor(bg) };
}

export interface SmartThemeOptions {
  seedColor: string;
  surfaceMode: MindMapSurfaceMode;
  label?: string;
  id?: string;
}

export function generateSmartColorTheme(options: SmartThemeOptions): MindMapColorThemePreset {
  const rgb = parseHexColor(options.seedColor);
  if (!rgb) {
    throw new Error(`Invalid seedColor hex "${options.seedColor}". Expected #RRGGBB or #RGB.`);
  }
  const base = rgbToHsl(rgb.r, rgb.g, rgb.b);
  const isLight = options.surfaceMode === 'light';
  const sat = Math.max(24, Math.min(82, base.s || 48));

  // Analogous & split-complementary harmonic hues
  const hMain = base.h;
  const hAnalog = (base.h + 32) % 360;
  const hAccent = (base.h + 160) % 360;
  const hWarn = (base.h + 210) % 360;

  const canvasBgColor = isLight
    ? hslToHex(hMain, Math.min(18, sat * 0.35), 97)
    : hslToHex(hMain, Math.min(26, sat * 0.4), 9);

  const centralPair = enforceContrastSurface(
    hMain,
    isLight ? Math.min(72, sat + 8) : Math.min(78, sat + 10),
    isLight ? 28 : 38,
    -1,
  );
  const centralBg = centralPair.bg;
  const centralBorder = isLight
    ? hslToHex(hMain, Math.min(75, sat + 10), 22)
    : hslToHex(hMain, Math.min(82, sat + 12), 62);
  const centralColor = centralPair.fg;

  const mainPair = enforceContrastSurface(
    hMain,
    isLight ? Math.min(45, sat * 0.65) : Math.min(38, sat * 0.55),
    isLight ? 92 : 18,
    isLight ? 1 : -1,
  );
  const mainBg = mainPair.bg;
  const mainBorder = isLight
    ? hslToHex(hMain, Math.min(62, sat), 52)
    : hslToHex(hMain, Math.min(68, sat), 58);
  const mainColor = mainPair.fg;

  const subPair = enforceContrastSurface(
    hMain,
    isLight ? Math.min(14, sat * 0.25) : Math.min(24, sat * 0.38),
    isLight ? 99 : 14,
    isLight ? 1 : -1,
  );
  const subBg = subPair.bg;
  const subBorder = isLight
    ? hslToHex(hMain, Math.min(28, sat * 0.42), 78)
    : hslToHex(hMain, Math.min(34, sat * 0.5), 34);
  const subColor = subPair.fg;

  const floatingPair = enforceContrastSurface(
    hAnalog,
    isLight ? Math.min(48, sat * 0.7) : Math.min(40, sat * 0.6),
    isLight ? 93 : 20,
    isLight ? 1 : -1,
  );
  const floatingBg = floatingPair.bg;
  const floatingBorder = hslToHex(hAnalog, Math.min(68, sat), isLight ? 48 : 62);
  const floatingColor = floatingPair.fg;

  const summaryPair = enforceContrastSurface(
    hAccent,
    isLight ? Math.min(45, sat * 0.65) : Math.min(36, sat * 0.55),
    isLight ? 92 : 19,
    isLight ? 1 : -1,
  );
  const summaryBg = summaryPair.bg;
  const summaryBorder = hslToHex(hAccent, Math.min(65, sat), isLight ? 44 : 58);
  const summaryColor = summaryPair.fg;

  const calloutPair = enforceContrastSurface(
    hWarn,
    isLight ? Math.min(55, sat * 0.75) : Math.min(45, sat * 0.65),
    isLight ? 91 : 22,
    isLight ? 1 : -1,
  );
  const calloutBg = calloutPair.bg;
  const calloutBorder = hslToHex(hWarn, Math.min(72, sat), isLight ? 45 : 62);
  const calloutColor = calloutPair.fg;

  const branchColor = isLight
    ? hslToHex(hMain, Math.min(70, sat), 42)
    : hslToHex(hMain, Math.min(76, sat + 6), 60);

  const id =
    options.id?.trim() ||
    `smart-theme-${options.surfaceMode}-${rgbToHex(rgb.r, rgb.g, rgb.b).slice(1).toLowerCase()}-${Date.now().toString(36)}`;
  const label = options.label?.trim() || `智能配色 (${isLight ? '浅色' : '深色'})`;

  const branchRgb = parseHexColor(branchColor) ?? rgb;
  const boundaryBg = `rgba(${branchRgb.r}, ${branchRgb.g}, ${branchRgb.b}, ${isLight ? 0.08 : 0.14})`;

  return {
    id,
    label,
    surfaceMode: options.surfaceMode,
    rainbowBranch: false,
    branchColor,
    canvasBg: isLight ? 'plain' : 'dots',
    canvasBgColor,
    roleOverrides: {
      central: {
        background: centralBg,
        borderColor: centralBorder,
        color: centralColor,
        borderWidth: 2,
      },
      main: {
        background: mainBg,
        borderColor: mainBorder,
        color: mainColor,
        borderWidth: 1.5,
      },
      sub: {
        background: subBg,
        borderColor: subBorder,
        color: subColor,
        borderWidth: 1,
      },
      floating: {
        background: floatingBg,
        borderColor: floatingBorder,
        color: floatingColor,
        borderWidth: 1.5,
      },
      summary: {
        background: summaryBg,
        borderColor: summaryBorder,
        color: summaryColor,
        borderWidth: 1.5,
      },
      boundary: {
        borderColor: branchColor,
        background: boundaryBg,
      },
      relationship: {
        color: floatingBorder,
      },
      callout: {
        background: calloutBg,
        borderColor: calloutBorder,
        color: calloutColor,
      },
    },
    swatches: [canvasBgColor, centralBg, branchColor, floatingBorder],
  };
}
