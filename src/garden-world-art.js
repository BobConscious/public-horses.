// The walkable garden, drawn as flat cut paper. No gradients, outlines, or textures.
import { gardenPlots, journalBench, pond, shed, worldSize } from './garden-world-layout.js';
import { shapes } from './components/cut-shapes.js';

const c = {
  paper: '#F3EDE2', card: '#FBF7EF', sand: '#EADFCB', ink: '#1B1F3A', ultramarine: '#2340B0',
  terracotta: '#C8553D', terracottaText: '#A9432E', ochre: '#E0A43A', olive: '#6B7A3A', ground: '#DCCFB4',
};
const bloomColors = {
  nourishment: c.ochre,
  health: c.terracotta,
  relationships: c.terracotta,
  livelihood: c.ultramarine,
  happiness: c.ochre,
  partnership: c.ultramarine,
};
const bloomShapes = {
  nourishment: 'sun', health: 'frond', relationships: 'leaf', livelihood: 'leaf', happiness: 'sun', partnership: 'frond',
};
const paths = [
  [[309, 362], [309, 297], [414, 296], [438, 270], [495, 269]],
  [[108, 323], [152, 300], [309, 297]],
  [[146, 300], [152, 222], [146, 168], [139, 148]],
  [[413, 296], [418, 221], [418, 117], [382, 91], [233, 89], [181, 106]],
];
const cache = {};
function path(name) {
  cache[name] ??= new Path2D(shapes[name].d);
  return cache[name];
}

// Draw a library shape centered at x, y with the given height.
function cut(ctx, name, x, y, height, color, turn = 0) {
  const [minX, minY, width, tall] = shapes[name].viewBox.split(' ').map(Number);
  const scale = height / tall;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn);
  ctx.scale(scale, scale);
  ctx.translate(-minX - width / 2, -minY - tall / 2);
  ctx.fillStyle = color;
  ctx.fill(path(name));
  ctx.restore();
}

function ellipse(ctx, x, y, rx, ry, color, angle = 0) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

function box(ctx, x, y, width, height, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, width, height);
}

function line(ctx, points, color, width = 1) {
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (const point of points.slice(1)) ctx.lineTo(...point);
  ctx.stroke();
}

function paintPaths(ctx) {
  ctx.beginPath();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  for (const [start, ...points] of paths) {
    ctx.moveTo(...start);
    for (const point of points) ctx.lineTo(...point);
  }
  ctx.lineWidth = 20;
  ctx.strokeStyle = c.paper;
  ctx.stroke();
}

function tuft(ctx, x, y, color) {
  cut(ctx, 'leaf', x - 3, y, 10, c.olive, -.5);
  cut(ctx, 'leaf', x + 3, y - 1, 9, c.olive, .45);
  cut(ctx, 'sun', x, y - 6, 5, color);
}

function tree(ctx, x, y, size, golden) {
  cut(ctx, golden ? 'frond' : 'leaf', x, y - size * .55, size * 1.5, golden ? c.terracotta : c.olive, golden ? -.08 : .12);
}

function paintShed(ctx) {
  const { x, y } = shed;
  box(ctx, x - 29, y - 13, 58, 28, c.card);
  ctx.beginPath();
  ctx.moveTo(x - 34, y - 11);
  ctx.lineTo(x - 21, y - 34);
  ctx.lineTo(x + 21, y - 35);
  ctx.lineTo(x + 34, y - 11);
  ctx.closePath();
  ctx.fillStyle = c.terracotta;
  ctx.fill();
  box(ctx, x - 4, y - 5, 13, 20, c.ultramarine);
  box(ctx, x - 22, y - 5, 11, 10, c.ochre);
  tuft(ctx, x + 26, y + 14, c.ochre);
}

function paintPond(ctx) {
  const { x, y, width, height } = pond;
  ellipse(ctx, x, y, width, height, c.ultramarine);
  ellipse(ctx, x - 20, y - 16, 30, 12, '#3A55C0', -.2);
  for (const [dx, dy] of [[-34, -21], [30, 21], [-43, 20], [50, -9]]) {
    ellipse(ctx, x + dx, y + dy, 9, 4, c.olive);
  }
  for (const [dx, dy] of [[-66, -25], [43, -47], [47, 43], [-43, 51], [-73, 20]]) {
    cut(ctx, 'leaf', x + dx, y + dy - 6, 14, c.olive, (dx % 3) * .2);
  }
}

function paintBench(ctx) {
  const { x, y } = journalBench;
  box(ctx, x - 16, y - 3, 3, 11, c.ink);
  box(ctx, x + 13, y - 3, 3, 11, c.ink);
  box(ctx, x - 20, y - 8, 40, 9, c.terracottaText);
  box(ctx, x - 7, y - 12, 14, 9, c.card);
  tuft(ctx, x + 27, y + 4, c.terracotta);
}

export function paintTerrain(canvas) {
  canvas.width = worldSize.width * 2;
  canvas.height = worldSize.height * 2;
  const ctx = canvas.getContext('2d');
  ctx.scale(2, 2);
  ctx.fillStyle = c.sand;
  ctx.fillRect(0, 0, worldSize.width, worldSize.height);
  ellipse(ctx, 330, 210, 270, 140, c.ground);

  paintPaths(ctx);
  for (const [x, y, color] of [[111, 232, c.ochre], [184, 183, c.terracotta], [408, 237, c.ochre],
    [196, 275, c.terracotta], [261, 321, c.ochre], [370, 318, c.terracotta], [455, 228, c.ochre],
    [561, 270, c.terracotta], [434, 74, c.ochre], [210, 113, c.terracotta]]) tuft(ctx, x, y, color);
  for (const [x, y, size, golden] of [[40, 108, 33, false], [74, 134, 24, true], [97, 80, 29, false], [180, 69, 28, false],
    [448, 95, 27, false], [484, 89, 23, true], [599, 120, 30, false], [625, 159, 30, true],
    [48, 248, 27, true], [77, 276, 33, false], [114, 247, 20, false], [548, 250, 24, false],
    [590, 284, 29, false], [620, 310, 27, true], [82, 340, 26, false], [181, 360, 23, true]]) tree(ctx, x, y, size, golden);
  cut(ctx, 'sun', 560, 44, 46, c.ochre);
  paintPond(ctx);
  paintShed(ctx);
  paintBench(ctx);
}

function waterSoil(ctx, x, y, progress) {
  ctx.save();
  ctx.globalAlpha = Math.sin(Math.PI * progress) * .55;
  ellipse(ctx, x, y, 4 + Math.sqrt(progress) * 13, 2 + progress * 5, c.ultramarine);
  ctx.restore();
}

// A plant grows from a seed to a cut-paper bloom. Its stage is shown, never counted.
export function drawPlant(ctx, x, y, planted) {
  const stage = Math.min(3, planted.waters ?? 0);
  if (stage === 0) {
    ellipse(ctx, x, y, 4, 2.5, c.terracottaText, -.48);
    return;
  }
  const height = 6 + stage * 4;
  cut(ctx, 'leaf', x - 3, y - height * .4, height * .9, c.olive, -.55);
  if (stage > 1) cut(ctx, 'leaf', x + 3, y - height * .5, height * .85, c.olive, .5);
  if (stage === 3) {
    const color = bloomColors[planted.intention] ?? bloomColors.health;
    cut(ctx, bloomShapes[planted.intention] ?? 'sun', x, y - height - 2, 10, color);
  }
}

function drawBed(ctx, plot, planted, nearby, canPlant, wash) {
  const { x, y } = plot;
  box(ctx, x - 20, y - 12, 40, 24, c.terracottaText);
  box(ctx, x - 17, y - 9, 34, 17, planted?.waters ? '#8C5A3F' : '#B9795A');
  if (wash > 0 && wash < 1) waterSoil(ctx, x, y, wash);
  if (planted) drawPlant(ctx, x, y + 1, planted);
  else if (canPlant) {
    line(ctx, [[x - 3, y], [x + 3, y]], c.card, 1.6);
    line(ctx, [[x, y - 3], [x, y + 3]], c.card, 1.6);
  }
  if (nearby) outlineTarget(ctx, x, y, 44, 29);
}

function outlineTarget(ctx, x, y, width, height) {
  ctx.strokeStyle = c.ink;
  ctx.lineWidth = 2;
  ctx.strokeRect(x - width / 2, y - height / 2, width, height);
}

function drawGardener(ctx, player, time) {
  const { x, y, facing, moving } = player;
  const gait = moving && time ? Math.round(Math.sin(time / 85)) * 1.4 : 0;
  line(ctx, [[x - 3, y - 6], [x - 3, y - 1 + gait]], c.ink, 3);
  line(ctx, [[x + 3, y - 6], [x + 3, y - 1 - gait]], c.ink, 3);
  box(ctx, x - 6, y - 14, 12, 10, c.ultramarine);
  ellipse(ctx, x, y - 17, 4.5, 4.7, '#B9795A');
  if (facing !== 'up') {
    const eye = facing === 'left' ? -2 : facing === 'right' ? 2 : 0;
    ellipse(ctx, x + eye, y - 16.5, .7, .7, c.ink);
  }
  ellipse(ctx, x, y - 20.5, 8.7, 2.7, c.ochre);
  ellipse(ctx, x - .5, y - 23, 5.3, 3.3, c.ochre);
}

export function drawGarden(ctx, terrain, camera, player, { plants, nearest, canPlant, time, watering }) {
  ctx.save();
  ctx.translate(-camera.x, -camera.y);
  ctx.drawImage(terrain, 0, 0, worldSize.width, worldSize.height);
  for (const plot of gardenPlots) {
    const wash = plot.number === watering?.plot ? (time - watering.startedAt) / 1050 : 0;
    drawBed(ctx, plot, plants.get(plot.number), plot === nearest, canPlant, wash);
  }
  if (nearest === journalBench) outlineTarget(ctx, journalBench.x, journalBench.y - 1, 44, 24);
  drawGardener(ctx, player, time);
  ctx.restore();
}
