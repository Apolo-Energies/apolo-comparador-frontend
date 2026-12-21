/**
 * Estilo del vídeo de referencia (rama estilo-video-oscuro): las pantallas rehechas en barras-original
 * llevan colores claros escritos a mano en sus hojas de estilo (blanco, #111, grises…). Para que TODO el
 * portal quede en negro sin reescribir cada hoja, al arrancar se recorren las hojas cargadas (también
 * las de cada componente, que Angular añade al <head> al pintarlo) y se pasan a oscuro:
 *  - fondos y bordes claros → grises casi negros; textos e iconos oscuros → claros;
 *  - el «botón negro con texto blanco» pasa a blanco con texto negro (como «View details» del vídeo);
 *  - el azul de la marca pasa a gris claro (el vídeo es en escala de grises);
 *  - se saltan las reglas pensadas para el tema negro y las del propio estilo (noche.css).
 */

type RGBA = [number, number, number, number];

const SKIP_SEL = /portal-dark|portal-light|data-skin|:root|^html$|\.(nv|nt|np|nc)(-|\b|_)|prefers-color-scheme/;
const COLOR_RE = /#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})\b|rgba?\([^)]*\)|\bwhite\b|\bblack\b/gi;
const BG = ['background-color', 'background', 'background-image'];
const BORDER = ['border-color', 'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color', 'outline-color', 'border', 'border-top', 'border-right', 'border-bottom', 'border-left', 'outline', 'column-rule-color'];
const TEXT = ['color', 'fill', 'stroke', 'caret-color', 'text-decoration-color', 'accent-color', '-webkit-text-fill-color'];
const SHADOW = ['box-shadow'];
let done = new WeakSet<CSSStyleSheet>();
let doneRules = new WeakSet<CSSRule>();
/** Valores originales, para volver al modo blanco sin recargar. */
const saved: { st: CSSStyleDeclaration; p: string; v: string; pr: string }[] = [];
function setP(st: CSSStyleDeclaration, p: string, v: string, pr: string): void {
  saved.push({ st, p, v: st.getPropertyValue(p), pr: st.getPropertyPriority(p) });
  st.setProperty(p, v, pr);
}

function parse(c: string): RGBA | null {
  const s = c.trim().toLowerCase();
  if (s === 'white') return [255, 255, 255, 1];
  if (s === 'black') return [0, 0, 0, 1];
  if (s.startsWith('#')) {
    let h = s.slice(1);
    if (h.length <= 4) h = h.split('').map(x => x + x).join('');
    const n = (i: number) => parseInt(h.slice(i, i + 2), 16);
    return [n(0), n(2), n(4), h.length === 8 ? n(6) / 255 : 1];
  }
  const m = s.match(/rgba?\(([^)]*)\)/); if (!m) return null;
  const p = m[1].split(/[\s,/]+/).filter(Boolean).map(x => (x.endsWith('%') ? parseFloat(x) * 2.55 : parseFloat(x)));
  if (p.length < 3 || p.some(isNaN)) return null;
  return [p[0], p[1], p[2], p[3] ?? 1];
}
function hsl([r, g, b]: RGBA): [number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn, s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
function css(h: number, s: number, l: number, a: number): string {
  const k = (n: number) => (n + h / 30) % 12, q = s * Math.min(l, 1 - l);
  const f = (n: number) => Math.round(255 * (l - q * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))));
  return a < 1 ? `rgba(${f(0)}, ${f(8)}, ${f(4)}, ${+a.toFixed(3)})` : `rgb(${f(0)}, ${f(8)}, ${f(4)})`;
}
const gray = (l: number, a = 1) => css(0, 0, l, a);
/** Azules de Apolo y tonos fríos de adorno (turquesa, azul, violeta, rosa): pasan a gris. Verde, rojo y ámbar se quedan (son estados). */
const isBrandBlue = (h: number, s: number) => s > 0.2 && h >= 170 && h <= 335;

type Role = 'bg' | 'border' | 'text' | 'shadow';
function mapColor(c: string, role: Role): string {
  const rgba = parse(c); if (!rgba) return c;
  const a = rgba[3];
  const [h, s, l] = hsl(rgba);
  const neutral = s < 0.12;
  // Negro con transparencia (líneas y velos sobre blanco) → blanco con transparencia.
  if (rgba[0] < 40 && rgba[1] < 40 && rgba[2] < 40 && a < 1) return role === 'shadow' ? c : `rgba(255, 255, 255, ${+(Math.min(a * 1.1, 0.2)).toFixed(3)})`;
  if (a < 1 && l > 0.9 && role !== 'text') return c;
  if (role === 'shadow') return l > 0.6 ? gray(0.14, a) : c;
  if (role === 'bg') {
    if (neutral || l > 0.86) {
      if (l > 0.5) return neutral ? gray(0.065 + (1 - l) * 0.9, a) : css(h, s * 0.35, 0.11, a);
      return c;
    }
    if (isBrandBlue(h, s)) return l > 0.5 ? gray(0.12, a) : gray(0.93, a);
    return c;
  }
  if (role === 'border') {
    if (neutral || l > 0.86) return l > 0.5 ? gray(0.1 + (1 - l) * 0.9, a) : c;
    if (isBrandBlue(h, s)) return gray(0.35, a);
    return c;
  }
  // texto, iconos
  if (neutral) return l < 0.6 ? gray(Math.min(0.93, 0.13 + (1 - l) * 0.86), a) : c;
  if (isBrandBlue(h, s)) return gray(0.85, a);
  if (l < 0.42) return css(h, Math.min(1, s), 0.68, a);
  return c;
}
const swapAll = (v: string, role: Role) => v.replace(COLOR_RE, m => mapColor(m, role));

function fixStyle(st: CSSStyleDeclaration): void {
  // «Botón negro (o azul) con texto blanco» → blanco con texto negro.
  const bgV = st.getPropertyValue('background-color') || st.getPropertyValue('background');
  const txV = st.getPropertyValue('color');
  const bg = bgV ? parse((bgV.match(COLOR_RE) ?? [''])[0]) : null, tx = txV ? parse(txV) : null;
  if (bg && tx && bg[3] === 1) {
    const [, , lb] = hsl(bg), [, , lt] = hsl(tx), [hb, sb] = hsl(bg);
    if (lt > 0.85 && (lb < 0.2 || isBrandBlue(hb, sb))) {
      const bp = st.getPropertyValue('background-color') ? 'background-color' : 'background';
      setP(st, bp, '#EDEDED', st.getPropertyPriority(bp));
      setP(st, 'color', '#0A0A0B', st.getPropertyPriority('color'));
      return;
    }
  }
  for (let i = 0; i < st.length; i++) {
    const p = st[i];
    let role: Role | null = null;
    if (p.startsWith('--')) {
      const v = st.getPropertyValue(p);
      if (!COLOR_RE.test(v)) { COLOR_RE.lastIndex = 0; continue; }
      COLOR_RE.lastIndex = 0;
      // Variable de color: por su nombre se adivina el papel.
      role = /bg|back|surface|fill-soft|soft|tint|line|border|ring/.test(p) ? (/line|border|ring/.test(p) ? 'border' : 'bg') : 'text';
    } else if (BG.includes(p)) role = 'bg';
    else if (BORDER.includes(p)) role = 'border';
    else if (TEXT.includes(p)) role = 'text';
    else if (SHADOW.includes(p)) role = 'shadow';
    if (!role) continue;
    const v = st.getPropertyValue(p); if (!v) continue;
    const nv = swapAll(v, role);
    if (nv !== v) setP(st, p, nv, st.getPropertyPriority(p));
  }
}

function walk(rules: CSSRuleList): void {
  for (const r of Array.from(rules)) {
    if (doneRules.has(r)) continue;
    doneRules.add(r);
    if (r instanceof CSSStyleRule) {
      if (SKIP_SEL.test(r.selectorText)) continue;
      fixStyle(r.style);
      if (r.cssRules?.length) walk(r.cssRules);
    } else if (r instanceof CSSMediaRule) {
      if (/prefers-color-scheme:\s*dark/.test(r.conditionText)) continue;
      walk(r.cssRules);
    } else if ('cssRules' in r && (r as CSSGroupingRule).cssRules) {
      walk((r as CSSGroupingRule).cssRules);
    }
  }
}

function pass(): void {
  for (const sh of Array.from(document.styleSheets)) {
    let rules: CSSRuleList;
    try { rules = sh.cssRules; } catch { continue; } // hojas de otro dominio (fuentes)
    if (done.has(sh) && sh.ownerNode?.nodeName !== 'STYLE') continue;
    done.add(sh);
    walk(rules);
  }
}

/** Gráficas de Chart.js de las demás pantallas: líneas y barras azules a gris, textos de los ejes legibles. */
function chartColor(c: unknown, fillish: boolean): unknown {
  if (typeof c !== 'string') return Array.isArray(c) ? c.map(x => chartColor(x, fillish)) : c;
  const rgba = parse(c); if (!rgba) return c;
  const [h, s, l] = hsl(rgba), a = rgba[3];
  if (isBrandBlue(h, s)) return fillish && a < 1 ? `rgba(255, 255, 255, ${+(a * 0.6).toFixed(3)})` : gray(fillish ? 0.62 : 0.8, a);
  if (s < 0.12 && fillish && l > 0.85 && a === 1) return gray(0.24);
  if (s < 0.12 && !fillish && l < 0.45) return gray(0.62, a);
  return c;
}
const LINE_KEYS = ['borderColor', 'pointBorderColor', 'pointHoverBorderColor'];
const FILL_KEYS = ['backgroundColor', 'pointBackgroundColor', 'hoverBackgroundColor', 'pointHoverBackgroundColor'];
const origDs = new WeakMap<object, Record<string, unknown>>();
async function grayCharts(): Promise<void> {
  const m = await import('chart.js');
  m.Chart.register({
    id: 'nocheGray',
    beforeUpdate(chart) {
      if (chart.canvas?.closest('app-nc-area, app-nc-bars, app-nc-gauge, app-sips-chart')) return;
      for (const ds of chart.data.datasets as unknown as Record<string, unknown>[]) {
        let o = origDs.get(ds);
        if (!o) { o = {}; for (const k of [...LINE_KEYS, ...FILL_KEYS]) if (k in ds) o[k] = ds[k]; origDs.set(ds, o); }
        for (const k of Object.keys(o)) ds[k] = active ? chartColor(o[k], FILL_KEYS.includes(k)) : o[k];
      }
      if (!active) return;
      const sc = chart.options.scales as Record<string, { ticks?: { color?: unknown }; grid?: { color?: unknown } }> | undefined;
      for (const ax of Object.values(sc ?? {})) {
        if (ax?.ticks && typeof ax.ticks.color === 'string') ax.ticks.color = chartColor(ax.ticks.color, false);
        if (ax?.grid && typeof ax.grid.color === 'string') { const g = parse(ax.grid.color); if (g && g[0] < 60 && g[1] < 60 && g[2] < 60) ax.grid.color = 'rgba(255,255,255,.06)'; }
      }
    },
  });
}

let started = false;
let active = false;
/**
 * Modo negro: convierte las hojas y lo repite cuando Angular añade hojas nuevas (al abrir otra pantalla).
 * Modo blanco: devuelve cada valor a como era.
 */
export function setNocheRemap(on: boolean): void {
  if (typeof document === 'undefined' || on === active) return;
  active = on;
  if (!started) {
    started = true;
    void grayCharts();
    let t: ReturnType<typeof setTimeout> | null = null;
    new MutationObserver(() => { if (t || !active) return; t = setTimeout(() => { t = null; if (active) pass(); }, 0); })
      .observe(document.head, { childList: true, subtree: true, characterData: true });
  }
  if (on) { pass(); return; }
  for (let i = saved.length - 1; i >= 0; i--) { const x = saved[i]; if (x.v) x.st.setProperty(x.p, x.v, x.pr); else x.st.removeProperty(x.p); }
  saved.length = 0;
  done = new WeakSet(); doneRules = new WeakSet();
}
