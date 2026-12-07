import * as THREE from 'three';

const DISPLAY = '"Anton", "Bebas Neue", Impact, "Arial Narrow Bold", sans-serif';

function canvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const element = document.createElement('canvas');
  element.width = width;
  element.height = height;
  const context = element.getContext('2d');
  if (!context) throw new Error('2D canvas unavailable');
  return [element, context];
}

/** Alan mark: three rounded bars on an 11×12 grid, drawn at height h. */
function alanMark(g: CanvasRenderingContext2D, x: number, y: number, h: number, color: string): number {
  const u = h / 12;
  g.fillStyle = color;
  for (const [bx, by, bh] of [[0, 3, 9], [4, 0, 6], [8, 3, 9]]) {
    g.beginPath();
    g.roundRect(x + bx * u, y + by * u, 3 * u, bh * u, 1.5 * u);
    g.fill();
  }
  return 11 * u;
}

function texture(element: HTMLCanvasElement, srgb = true): THREE.CanvasTexture {
  const result = new THREE.CanvasTexture(element);
  result.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  result.anisotropy = 8;
  return result;
}

/** Centre-ring logo and corner markings printed on the canvas. */
export function ringPrintTexture(): THREE.CanvasTexture {
  const size = 1024;
  const [element, g] = canvas(size, size);
  g.clearRect(0, 0, size, size);
  const c = size / 2;
  // Corner wedges.
  const wedge = (x: number, y: number, color: string) => {
    const gradient = g.createRadialGradient(x, y, 0, x, y, size * 0.32);
    gradient.addColorStop(0, color);
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gradient;
    g.fillRect(0, 0, size, size);
  };
  wedge(size, size, 'rgba(40,110,230,0.38)');
  wedge(0, 0, 'rgba(220,40,50,0.38)');
  // Outer border band.
  g.strokeStyle = 'rgba(20,24,34,0.85)';
  g.lineWidth = 26;
  g.strokeRect(13, 13, size - 26, size - 26);
  g.strokeStyle = 'rgba(214,170,64,0.9)';
  g.lineWidth = 4;
  g.strokeRect(34, 34, size - 68, size - 68);
  // Centre emblem.
  g.save();
  g.translate(c, c);
  g.fillStyle = 'rgba(12,14,20,0.78)';
  g.beginPath(); g.arc(0, 0, 230, 0, Math.PI * 2); g.fill();
  g.strokeStyle = 'rgba(214,170,64,0.95)';
  g.lineWidth = 10;
  g.beginPath(); g.arc(0, 0, 222, 0, Math.PI * 2); g.stroke();
  g.lineWidth = 3;
  g.beginPath(); g.arc(0, 0, 196, 0, Math.PI * 2); g.stroke();
  // Bell glyph.
  g.fillStyle = 'rgba(214,170,64,0.7)';
  g.beginPath();
  g.moveTo(-46, 6); g.quadraticCurveTo(-46, -78, 0, -84); g.quadraticCurveTo(46, -78, 46, 6);
  g.lineTo(58, 24); g.lineTo(-58, 24); g.closePath(); g.fill();
  g.beginPath(); g.arc(0, 36, 13, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(232,226,212,0.62)';
  g.font = `110px ${DISPLAY}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('LAST BELL', 0, 112);
  g.font = `28px ${DISPLAY}`;
  g.fillStyle = 'rgba(214,170,64,0.95)';
  g.fillText('★  WORLD BOXING  ★', 0, -128);
  g.restore();
  return texture(element);
}

/** Apron skirt banner, tiled around the ring. */
export function apronTexture(): THREE.CanvasTexture {
  const [element, g] = canvas(1024, 128);
  const gradient = g.createLinearGradient(0, 0, 0, 128);
  gradient.addColorStop(0, '#16161d');
  gradient.addColorStop(1, '#07070a');
  g.fillStyle = gradient;
  g.fillRect(0, 0, 1024, 128);
  g.fillStyle = '#c9a03c';
  g.fillRect(0, 8, 1024, 4);
  g.fillRect(0, 116, 1024, 4);
  g.font = `64px ${DISPLAY}`;
  g.textBaseline = 'middle';
  g.textAlign = 'center';
  g.fillStyle = '#efe7d4';
  g.fillText('LAST BELL', 256, 66);
  g.fillStyle = '#c9a03c';
  g.fillText('★', 512, 66);
  g.fillStyle = '#efe7d4';
  g.fillText('FIGHT NIGHT', 768, 66);
  const result = texture(element);
  result.wrapS = THREE.RepeatWrapping;
  return result;
}

/** Scrolling LED barrier boards (emissive). */
export function ledTexture(): THREE.CanvasTexture {
  const [element, g] = canvas(2048, 64);
  g.fillStyle = '#020204';
  g.fillRect(0, 0, 2048, 64);
  const items: Array<[string, string]> = [
    ['LAST BELL', '#f1be4b'], ['●', '#e8414f'], ['FIGHT NIGHT LIVE', '#f6f2ea'], ['●', '#3f8cff'],
    ['THREE ROUNDS · ONE WINNER', '#f1be4b'], ['●', '#e8414f'], ['PROTECT YOURSELF AT ALL TIMES', '#f6f2ea'], ['●', '#3f8cff'],
  ];
  g.font = `40px ${DISPLAY}`;
  g.textBaseline = 'middle';
  let x = 30;
  for (const [index, [text, color]] of items.entries()) {
    g.fillStyle = color;
    g.fillText(text, x, 34);
    x += g.measureText(text).width + 44;
    if (index === 3) {
      // Quiet sponsor slot, like any arena board.
      x += alanMark(g, x, 15, 36, '#e6e1d5') + 12;
      g.font = `700 42px "Barlow Condensed", "Arial Narrow", sans-serif`;
      g.fillStyle = '#e6e1d5';
      g.fillText('alan', x, 34);
      x += g.measureText('alan').width + 44;
      g.font = `40px ${DISPLAY}`;
    }
  }
  // LED pixel mask.
  g.fillStyle = 'rgba(0,0,0,0.45)';
  for (let y = 0; y < 64; y += 4) g.fillRect(0, y, 2048, 1);
  for (let px = 0; px < 2048; px += 4) g.fillRect(px, 0, 1, 64);
  const result = texture(element);
  result.wrapS = THREE.RepeatWrapping;
  return result;
}

/** Soft head-and-shoulders silhouette for crowd billboards. */
export function crowdTexture(): THREE.CanvasTexture {
  const [element, g] = canvas(256, 256);
  g.clearRect(0, 0, 256, 256);
  const draw = (cx: number, scale: number) => {
    g.beginPath();
    g.ellipse(cx, 92 * scale + (1 - scale) * 120, 34 * scale, 40 * scale, 0, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.moveTo(cx - 80 * scale, 256);
    g.quadraticCurveTo(cx - 76 * scale, 150 * scale + (1 - scale) * 120, cx, 140 * scale + (1 - scale) * 120);
    g.quadraticCurveTo(cx + 76 * scale, 150 * scale + (1 - scale) * 120, cx + 80 * scale, 256);
    g.closePath();
    g.fill();
  };
  g.fillStyle = '#ffffff';
  draw(128, 1);
  return texture(element);
}

/** Additive radial sprite for camera flashes and impact sparks. */
export function glowTexture(): THREE.CanvasTexture {
  const [element, g] = canvas(128, 128);
  const gradient = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.18, 'rgba(255,255,255,0.85)');
  gradient.addColorStop(0.45, 'rgba(255,255,255,0.22)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gradient;
  g.fillRect(0, 0, 128, 128);
  return texture(element);
}

export interface JumbotronData {
  round: string;
  clock: string;
  left: string;
  right: string;
  leftHealth: number;
  rightHealth: number;
  banner: string;
}

/** Live scoreboard face; redraw with drawJumbotron. */
export class JumbotronScreen {
  readonly texture: THREE.CanvasTexture;
  private readonly g: CanvasRenderingContext2D;
  private signature = '';

  constructor() {
    const [element, g] = canvas(1024, 512);
    this.g = g;
    this.texture = texture(element);
  }

  draw(data: JumbotronData, flash = 0): void {
    const signature = JSON.stringify(data) + flash.toFixed(1);
    if (signature === this.signature) return;
    this.signature = signature;
    const g = this.g;
    g.fillStyle = '#05060a';
    g.fillRect(0, 0, 1024, 512);
    const bg = g.createLinearGradient(0, 0, 0, 512);
    bg.addColorStop(0, '#111522');
    bg.addColorStop(1, '#05060a');
    g.fillStyle = bg;
    g.fillRect(8, 8, 1008, 496);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `52px ${DISPLAY}`;
    g.fillStyle = '#f1be4b';
    g.fillText(data.round, 512, 70);
    g.font = `170px ${DISPLAY}`;
    g.fillStyle = '#f6f2ea';
    g.fillText(data.clock, 512, 210);
    g.font = `56px ${DISPLAY}`;
    g.textAlign = 'left';
    g.fillStyle = '#5aa2ff';
    g.fillText(data.left, 40, 352);
    g.textAlign = 'right';
    g.fillStyle = '#ff5a64';
    g.fillText(data.right, 984, 352);
    const bar = (x: number, value: number, color: string, reverse: boolean) => {
      g.fillStyle = '#1a1d27';
      g.fillRect(x, 392, 440, 26);
      g.fillStyle = color;
      const w = 440 * Math.max(0, Math.min(1, value));
      g.fillRect(reverse ? x + 440 - w : x, 392, w, 26);
    };
    bar(40, data.leftHealth, '#3f8cff', false);
    bar(544, data.rightHealth, '#e8414f', true);
    g.textAlign = 'center';
    g.font = `44px ${DISPLAY}`;
    g.fillStyle = flash > 0 ? `rgba(241,190,75,${0.6 + flash * 0.4})` : '#c9c3b5';
    g.fillText(data.banner, 512, 466);
    alanMark(g, 968, 466, 22, 'rgba(201,195,181,0.45)');
    g.fillStyle = 'rgba(0,0,0,0.35)';
    for (let y = 0; y < 512; y += 3) g.fillRect(0, y, 1024, 1);
    this.texture.needsUpdate = true;
  }
}
