import { useEffect, useRef, useState } from 'react';
import { palette, shapes } from './cut-shapes.js';
import './cut-paper.css';

export function CutShape({ name, color, className = '', style }) {
  const shape = shapes[name];
  return (
    <svg className={'cut-shape ' + className} viewBox={shape.viewBox} style={style} aria-hidden="true" focusable="false">
      <path fill={color} d={shape.d} />
    </svg>
  );
}

// Saved opportunities: a cut leaf you keep, in place of a generic bookmark. Takes the text color.
export function SavedIcon({ size = 18, className = '' }) {
  return <CutShape name="leaf" color="currentColor" className={'saved-icon ' + className} style={{ height: size, width: 'auto' }} />;
}

// Each piece: [shape, color, left %, top %, width %, rotation deg, parallax depth]
// Depth moves a piece against the scroll: positive lags behind (far), negative runs ahead (near).
const scenes = {
  home: { ground: palette.sand, pieces: [
    ['sun', palette.ochre, 62, 8, 30, 0, 0.32],
    ['frond', palette.terracotta, -4, 14, 26, -12, -0.1],
    ['leaf', palette.olive, 84, 42, 15, 20, -0.24],
    ['leaf', palette.olive, 8, 58, 12, -28, -0.3],
    ['horse', palette.ultramarine, 20, 24, 58, 0, 0.12],
    ['spark', palette.ink, 6, 6, 8, 0, 0.2],
  ] },
  garden: { ground: palette.sand, pieces: [
    ['sun', palette.ochre, 58, 6, 34, 0],
    ['frond', palette.terracotta, 6, 10, 24, -8],
    ['leaf', palette.olive, 30, 34, 16, 16],
    ['frond', palette.olive, 72, 34, 20, 10],
    ['leaf', palette.ultramarine, 52, 46, 12, -24],
  ] },
  path: { ground: palette.sand, pieces: [
    ['sun', palette.ochre, 64, 10, 26, 0],
    ['frond', palette.olive, 4, 20, 22, -10],
    ['leaf', palette.terracotta, 26, 40, 14, 22],
    ['horse', palette.ultramarine, 34, 30, 44, 0],
  ] },
  give: { ground: palette.paper, pieces: [
    ['sun', palette.terracotta, 10, 14, 34, 0],
    ['leaf', palette.olive, 52, 18, 16, -18],
    ['leaf', palette.olive, 66, 26, 16, 14],
    ['frond', palette.ultramarine, 78, 14, 18, 8],
    ['spark', palette.ochre, 36, 60, 10, 0],
  ] },
  tend: { ground: palette.sand, pieces: [
    ['frond', palette.terracotta, 10, 8, 22, -6],
    ['frond', palette.olive, 34, 4, 22, 6],
    ['sun', palette.ochre, 62, 10, 28, 0],
    ['leaf', palette.ultramarine, 58, 44, 14, -20],
    ['leaf', palette.olive, 80, 40, 14, 22],
  ] },
  empty: { ground: 'transparent', pieces: [
    ['sun', palette.ochre, 52, 6, 40, 0],
    ['leaf', palette.olive, 18, 20, 26, -14],
  ] },
};

// Scroll moves the layers in held steps, like paper shifted by hand between frames.
function useSteppedScroll(ref, enabled) {
  useEffect(() => {
    const node = ref.current;
    if (!enabled || !node || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    let frame = 0;
    const update = () => {
      frame = 0;
      const top = node.getBoundingClientRect().top;
      const travel = Math.max(-400, Math.min(400, -top));
      const step = Math.round(travel / 6) * 6;
      node.style.setProperty('--cut-scroll', step + 'px');
      node.style.setProperty('--cut-turn', String(step));
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { window.removeEventListener('scroll', onScroll); cancelAnimationFrame(frame); };
  }, [ref, enabled]);
}

export function CutScene({ name, className = '', label, parallax = false }) {
  const scene = scenes[name] ?? scenes.home;
  const ref = useRef(null);
  useSteppedScroll(ref, parallax);
  return (
    <div ref={ref} className={'cut-scene ' + className} style={{ background: scene.ground }}
      role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : 'true'}>
      {scene.pieces.map(([shape, color, left, top, width, turn, depth = 0], index) => (
        <CutShape key={index} name={shape} color={color}
          style={{ left: left + '%', top: top + '%', width: width + '%',
            transform: parallax && depth
              ? `translateY(calc(var(--cut-scroll, 0px) * ${depth})) rotate(calc(${turn}deg + var(--cut-turn, 0) * ${depth * 0.04}deg))`
              : `rotate(${turn}deg)` }} />
      ))}
    </div>
  );
}

// The spark animates only after a real member action. Change `play` to replay it.
export function Spark({ play, color = palette.terracotta, className = '' }) {
  return (
    <span className={'cut-spark ' + className} key={play} data-play={play ? '' : undefined} aria-hidden="true">
      <CutShape name="spark" color={color} />
    </span>
  );
}

const loaderSequence = [['sun', palette.ochre], ['frond', palette.terracotta], ['leaf', palette.olive], ['horse', palette.ultramarine]];

// Stop-motion loader: held frames at 8 fps, shown only after 400 ms.
export function CutLoader({ label }) {
  const [visible, setVisible] = useState(false);
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    const show = setTimeout(() => setVisible(true), 400);
    return () => clearTimeout(show);
  }, []);
  useEffect(() => {
    if (!visible || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const timer = setInterval(() => setFrame((value) => value + 1), 125);
    return () => clearInterval(timer);
  }, [visible]);
  const [name, color] = loaderSequence[Math.floor(frame / 4) % loaderSequence.length];
  const jitter = [[0, 0, 0], [1, -1, 1.5], [-1, 1, -1], [0, 1, .5]][frame % 4];
  return (
    <p className="cut-loader" role="status">
      <span className="cut-loader__stage" aria-hidden="true">
        {visible && <CutShape name={name} color={color}
          style={{ transform: `translate(${jitter[0]}px, ${jitter[1]}px) rotate(${jitter[2]}deg)` }} />}
      </span>
      <span>{label}</span>
    </p>
  );
}
