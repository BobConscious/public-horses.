import { palette, shapes } from './cut-shapes.js';

// Each seed quality is cut from the shape library: [shape, color, x, y, size, rotation].
// Coordinates are in a 32 by 32 box. Every icon sits beside its text label.
export const seedIcons = {
  nourishment: [['leaf', palette.olive, 16, 16, 28, 18]],
  health: [['frond', palette.terracotta, 16, 16, 30, 0]],
  relationships: [['leaf', palette.terracotta, 11, 17, 26, -22], ['leaf', palette.olive, 21, 17, 26, 22]],
  livelihood: [['sun', palette.ochre, 22, 9, 12, 0], ['leaf', palette.ultramarine, 13, 18, 26, -8]],
  happiness: [['sun', palette.ochre, 16, 16, 26, 0]],
  partnership: [['sun', palette.ultramarine, 12, 16, 19, 0], ['sun', palette.terracotta, 20, 16, 19, 0]],
};

function Piece({ piece: [name, color, x, y, size, turn] }) {
  const [minX, minY, width, height] = shapes[name].viewBox.split(' ').map(Number);
  const scale = size / Math.max(width, height);
  return (
    <path fill={color} d={shapes[name].d}
      transform={`translate(${x} ${y}) rotate(${turn}) scale(${scale}) translate(${-minX - width / 2} ${-minY - height / 2})`} />
  );
}

export function SeedIcon({ field, size = 20, className = '' }) {
  const pieces = seedIcons[field];
  if (!pieces) return null;
  return (
    <svg className={'seed-icon ' + className} width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      {pieces.map((piece, index) => <Piece key={index} piece={piece} />)}
    </svg>
  );
}
