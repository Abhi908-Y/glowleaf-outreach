// Original knitted-style illustrations for Glowleaf. Every shape is drawn through <K>: a flat colour, a stitch
// texture (rows of V stitches), a soft puff highlight, a wobbly yarn edge, and a dashed seam.
import type { ReactNode } from "react";

/** Mounted once in the layout; every SVG below references these ids. */
export function KnitDefs() {
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden>
      <defs>
        <pattern id="knitV" width="9" height="9" patternUnits="userSpaceOnUse">
          <path d="M0 3 L4.5 8 L9 3" fill="none" stroke="#1d1028" strokeOpacity=".2" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M0 2 L4.5 7 L9 2" fill="none" stroke="#fff" strokeOpacity=".3" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
        </pattern>
        <radialGradient id="puff" cx=".3" cy=".25" r=".85">
          <stop offset="0" stopColor="#fff" stopOpacity=".3" />
          <stop offset="1" stopColor="#1d1028" stopOpacity=".22" />
        </radialGradient>
        <filter id="yarn" x="-6%" y="-6%" width="112%" height="116%">
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="4" result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="2.4" result="d" />
          <feDropShadow in="d" dx="0" dy="3" stdDeviation="2.2" floodColor="#1d1028" floodOpacity=".28" />
        </filter>
      </defs>
    </svg>
  );
}

// Trig results are rounded so the server and the browser print identical numbers (avoids a hydration mismatch).
const r2 = (n: number) => Math.round(n * 100) / 100;
const rr = (x: number, y: number, w: number, h: number, r: number) =>
  `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`;
const ci = (cx: number, cy: number, r: number) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;

function K({ d, c, seam = true }: { d: string; c: string; seam?: boolean }) {
  return (
    <g filter="url(#yarn)">
      <path d={d} fill={c} />
      <path d={d} fill="url(#knitV)" />
      <path d={d} fill="url(#puff)" />
      {seam && <path d={d} fill="none" stroke="#fff" strokeOpacity=".6" strokeWidth="1.6" strokeDasharray="4 3" />}
    </g>
  );
}

const Frame = ({ children, w = 240, h = 170 }: { children: ReactNode; w?: number; h?: number }) => (
  <svg viewBox={`0 0 ${w} ${h}`} width="100%" height="100%" aria-hidden>{children}</svg>
);
const Eyes = ({ x, y, gap = 8 }: { x: number; y: number; gap?: number }) => (
  <>
    <circle cx={x - gap} cy={y} r="2.6" fill="#2a1a3d" /><circle cx={x + gap} cy={y} r="2.6" fill="#2a1a3d" />
    <circle cx={x - gap + 1} cy={y - 1} r=".9" fill="#fff" /><circle cx={x + gap + 1} cy={y - 1} r=".9" fill="#fff" />
  </>
);
const Smile = ({ x, y, w = 6 }: { x: number; y: number; w?: number }) => (
  <path d={`M${x - w} ${y} Q${x} ${y + 6} ${x + w} ${y}`} stroke="#2a1a3d" strokeWidth="2" fill="none" strokeLinecap="round" />
);
const Check = ({ x, y }: { x: number; y: number }) => (
  <>
    <K d={ci(x, y, 21)} c="#4f9d61" />
    <path d={`M${x - 10} ${y} l7 8 l14 -16`} stroke="#fff" strokeWidth="5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </>
);

export function ArtSheet() {
  return (
    <Frame>
      <K d={rr(22, 36, 124, 108, 14)} c="#fff3e3" />
      <K d={rr(22, 36, 124, 28, 14)} c="#4f9d61" />
      <K d={rr(36, 78, 44, 8, 4)} c="#f72585" seam={false} />
      {[96, 112, 128].map((y) => <K key={y} d={rr(36, y, 96, 8, 4)} c="#d9c8ee" seam={false} />)}
      <path d="M148 130 C168 142 182 134 190 124" stroke="#fff" strokeOpacity=".8" strokeWidth="2.4" strokeDasharray="5 5" fill="none" />
      <K d="M150 112 L222 50 L198 122 L182 104 Z" c="#f72585" />
      <K d="M182 104 L198 122 L188 128 Z" c="#c51ee3" seam={false} />
      <K d={ci(208, 26, 11)} c="#ffd166" />
    </Frame>
  );
}

export function ArtCreators() {
  const person = (x: number, y: number, body: string, hair: string) => (
    <g key={x}>
      <K d={ci(x, y + 52, 34)} c={body} />
      <K d={ci(x, y, 23)} c="#ffd5b8" />
      <K d={`M${x - 24} ${y} C${x - 24} ${y - 32} ${x + 24} ${y - 32} ${x + 24} ${y} C${x + 12} ${y - 14} ${x - 12} ${y - 14} ${x - 24} ${y}Z`} c={hair} seam={false} />
      <Eyes x={x} y={y + 3} /><Smile x={x} y={y + 12} />
      <circle cx={x - 15} cy={y + 10} r="4" fill="#f72585" opacity=".35" /><circle cx={x + 15} cy={y + 10} r="4" fill="#f72585" opacity=".35" />
    </g>
  );
  return (
    <Frame>
      {person(60, 66, "#f72585", "#3a2a4d")}
      {person(178, 70, "#4cc9f0", "#2a1a3d")}
      {person(119, 58, "#ffd166", "#8a4b2a")}
      <K d="M119 14 l5 11 12 1.5 -9 8 3 12 -11 -6.500 -11 6.500 3 -12 -9 -8 12 -1.500z" c="#fff3e3" seam={false} />
    </Frame>
  );
}

export function ArtDeal() {
  return (
    <Frame>
      <K d="M120 18 L198 44 V94 C198 128 164 148 120 160 C76 148 42 128 42 94 V44 Z" c="#fff3e3" />
      <text x="120" y="104" textAnchor="middle" fontSize="58" fontWeight="800" fill="#e0b43a" fontFamily="system-ui">₹</text>
      <K d="M20 150 a28 9 0 1 0 56 0 a28 9 0 1 0 -56 0Z" c="#f1c24a" />
      <K d="M20 140 a28 9 0 1 0 56 0 a28 9 0 1 0 -56 0Z" c="#ffd96a" />
      <Check x={190} y={130} />
    </Frame>
  );
}

export function ArtInbox() {
  return (
    <Frame>
      <K d={rr(24, 56, 132, 92, 14)} c="#fff3e3" />
      <K d="M24 70 Q24 56 38 56 H142 Q156 56 156 70 L90 114 Z" c="#c51ee3" />
      <K d={rr(132, 18, 92, 46, 18)} c="#ffd166" />
      <K d="M150 64 l-6 16 20 -16z" c="#ffd166" seam={false} />
      {[152, 170, 188].map((x) => <circle key={x} cx={x} cy="41" r="5.500" fill="#fff" />)}
      <K d={rr(146, 98, 76, 38, 16)} c="#f72585" />
      <K d="M204 136 l8 14 -2 -14z" c="#f72585" seam={false} />
      <path d="M160 117 l8 8 14 -15" stroke="#fff" strokeWidth="4.500" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </Frame>
  );
}

export function ArtClock() {
  return (
    <Frame>
      <K d={ci(118, 86, 64)} c="#fff3e3" />
      {Array.from({ length: 12 }, (_, i) => {
        const a = (i * Math.PI) / 6;
        return <line key={i} x1={r2(118 + Math.sin(a) * 50)} y1={r2(86 - Math.cos(a) * 50)} x2={r2(118 + Math.sin(a) * 57)} y2={r2(86 - Math.cos(a) * 57)} stroke="#c9694a" strokeWidth="3.500" strokeLinecap="round" />;
      })}
      <path d="M118 86 V46 M118 86 L144 100" stroke="#3a2a4d" strokeWidth="6.500" strokeLinecap="round" />
      <K d={ci(118, 86, 7)} c="#f72585" seam={false} />
      <Check x={188} y={134} />
    </Frame>
  );
}

export function ArtFlag() {
  return (
    <Frame>
      <K d={rr(66, 20, 10, 134, 5)} c="#fff3e3" seam={false} />
      <K d="M76 26 L196 26 L174 56 L196 86 L76 86 Z" c="#f72585" />
      <text x="128" y="64" textAnchor="middle" fontSize="23" fontWeight="800" fill="#fff" fontFamily="system-ui">YOU</text>
      <K d="M30 156 a46 9 0 1 0 92 0 a46 9 0 1 0 -92 0Z" c="#fff3e3" seam={false} />
      <K d={ci(202, 130, 22)} c="#ffd166" />
      <path d="M192 130 h20 M202 120 v20" stroke="#8a6a00" strokeWidth="4.500" strokeLinecap="round" />
    </Frame>
  );
}

/** The Glowleaf mascot: a knitted leaf holding an envelope. */
export function Leaf({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 130 150" className={className} aria-hidden>
      <K d="M65 6 C112 30 126 78 94 118 C84 130 74 136 65 140 C56 136 46 130 36 118 C4 78 18 30 65 6Z" c="#4f9d61" />
      <path d="M65 24 V132 M65 62 L88 48 M65 86 L42 72 M65 104 L90 92" stroke="#fff" strokeOpacity=".5" strokeWidth="2.200" strokeDasharray="4 3" fill="none" strokeLinecap="round" />
      <Eyes x={65} y={78} gap={13} />
      <Smile x={65} y={90} w={8} />
      <circle cx="44" cy="90" r="6" fill="#f72585" opacity=".4" /><circle cx="86" cy="90" r="6" fill="#f72585" opacity=".4" />
      <K d={rr(70, 108, 44, 30, 7)} c="#fff3e3" />
      <path d="M70 114 L92 130 L114 114" stroke="#c51ee3" strokeWidth="3" fill="none" strokeLinejoin="round" />
      <K d={ci(110, 112, 6)} c="#f72585" seam={false} />
    </svg>
  );
}

/** Wide hero scene: knitted hills, a yarn sun, a serum bottle, flying envelopes and the leaf mascot. */
export function HeroScene() {
  const envelope = (x: number, y: number, rot: number, c: string) => (
    <g key={x} transform={`rotate(${rot} ${x + 24} ${y + 17})`}>
      <K d={rr(x, y, 48, 34, 7)} c="#fff3e3" />
      <path d={`M${x} ${y + 6} L${x + 24} ${y + 22} L${x + 48} ${y + 6}`} stroke={c} strokeWidth="3.500" fill="none" strokeLinejoin="round" />
    </g>
  );
  const flower = (x: number, y: number, c: string) => (
    <g key={x}>
      {[0, 72, 144, 216, 288].map((a) => <K key={a} d={ci(r2(x + Math.cos((a * Math.PI) / 180) * 9), r2(y + Math.sin((a * Math.PI) / 180) * 9), 7)} c={c} seam={false} />)}
      <K d={ci(x, y, 5.500)} c="#ffd166" seam={false} />
    </g>
  );
  return (
    <svg viewBox="0 0 560 380" width="100%" height="100%" aria-hidden style={{ overflow: "visible" }} preserveAspectRatio="xMaxYMax meet">
      <K d={ci(430, 92, 52)} c="#ff9f5a" />
      <path d="M430 92 m-22 0 a22 22 0 1 1 22 22 a14 14 0 1 1 -14 -14" stroke="#fff" strokeOpacity=".55" strokeWidth="3" fill="none" strokeLinecap="round" />
      <K d="M-700 330 C-500 250 -300 300 -120 270 C0 250 150 240 290 280 C380 330 470 250 700 270 V1400 H-700Z" c="#7a3fb0" />
      <K d="M-700 350 C-500 320 -300 350 -100 330 C30 316 230 300 330 336 C410 362 490 320 700 332 V1400 H-700Z" c="#a23bb8" />
      {/* serum bottle */}
      <K d={rr(214, 150, 96, 150, 22)} c="#f0a24a" />
      <K d={rr(238, 108, 48, 52, 10)} c="#e08a2e" />
      <K d={ci(262, 90, 24)} c="#f72585" />
      <K d={rr(226, 196, 72, 64, 12)} c="#fff3e3" />
      <K d="M262 206 C290 214 292 240 262 252 C232 240 234 214 262 206Z" c="#4f9d61" />
      <path d="M262 214 V246" stroke="#fff" strokeOpacity=".6" strokeWidth="2" strokeDasharray="3 3" />
      <K d="M262 268 C254 280 254 290 262 292 C270 290 270 280 262 268Z" c="#ffd0e6" seam={false} />
      {envelope(330, 130, -12, "#c51ee3")}
      {envelope(110, 150, 10, "#f72585")}
      {envelope(380, 220, 6, "#4f9d61")}
      {flower(90, 318, "#ffd166")}
      {flower(470, 330, "#ff9f5a")}
      {flower(400, 352, "#fff3e3")}
      <K d={ci(160, 252, 18)} c="#4cc9f0" />
      <path d="M146 246 q14 -8 28 4 M144 256 q16 -6 30 4" stroke="#fff" strokeOpacity=".55" strokeWidth="2" fill="none" />
      <g transform="translate(70 200) scale(1.05)">
        <g transform="translate(0 0)">
          <K d="M65 6 C112 30 126 78 94 118 C84 130 74 136 65 140 C56 136 46 130 36 118 C4 78 18 30 65 6Z" c="#4f9d61" />
          <path d="M65 24 V132 M65 62 L88 48 M65 86 L42 72 M65 104 L90 92" stroke="#fff" strokeOpacity=".5" strokeWidth="2.200" strokeDasharray="4 3" fill="none" strokeLinecap="round" />
          <Eyes x={65} y={78} gap={13} /><Smile x={65} y={90} w={8} />
          <circle cx="44" cy="90" r="6" fill="#f72585" opacity=".4" /><circle cx="86" cy="90" r="6" fill="#f72585" opacity=".4" />
        </g>
      </g>
    </svg>
  );
}
