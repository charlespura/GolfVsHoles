const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const ui = {
  holeNumber: document.getElementById("holeNumber"),
  shotCount: document.getElementById("shotCount"),
  bestScore: document.getElementById("bestScore"),
  powerText: document.getElementById("powerText"),
  powerFill: document.getElementById("powerFill"),
  angleText: document.getElementById("angleText"),
  statusText: document.getElementById("statusText"),
  floatingTip: document.getElementById("floatingTip"),
  guideToggle: document.getElementById("guideToggle"),
  frictionSlider: document.getElementById("frictionSlider"),
  resetShot: document.getElementById("resetShot"),
  nextCourse: document.getElementById("nextCourse"),
};

const W = canvas.width;
const H = canvas.height;
const BALL_RADIUS = 12;
const MAX_DRAG = 190;
const MAX_SPEED = 18;
const STOP_SPEED = 0.08;

const courses = [
  {
    tee: { x: 145, y: 510 },
    hole: { x: 965, y: 150, r: 21 },
    walls: [
      rect(300, 110, 24, 370),
      rect(555, 205, 25, 360),
      rect(755, 82, 24, 260),
      rect(770, 455, 210, 25),
      rect(395, 82, 260, 24),
    ],
    sand: [rect(404, 410, 135, 105), rect(805, 175, 112, 88)],
    water: [rect(640, 510, 174, 82)],
  },
  {
    tee: { x: 135, y: 130 },
    hole: { x: 930, y: 540, r: 21 },
    walls: [
      rect(230, 260, 420, 24),
      rect(395, 405, 470, 24),
      rect(690, 112, 24, 210),
      rect(160, 505, 310, 24),
    ],
    sand: [rect(760, 180, 140, 92), rect(520, 485, 122, 78)],
    water: [rect(265, 330, 145, 92)],
  },
  {
    tee: { x: 118, y: 575 },
    hole: { x: 986, y: 348, r: 21 },
    walls: [
      rect(220, 115, 26, 440),
      rect(398, 115, 26, 440),
      rect(575, 115, 26, 440),
      rect(752, 115, 26, 440),
      rect(244, 115, 155, 25),
      rect(601, 530, 150, 25),
    ],
    sand: [rect(276, 278, 82, 86), rect(635, 278, 82, 86)],
    water: [rect(835, 112, 92, 420)],
  },
];

let currentCourse = 0;
let shots = 0;
let best = Number(localStorage.getItem("golf-best-score")) || 0;
let ball = makeBall(courses[currentCourse].tee);
let playerPosition = { ...courses[currentCourse].tee };
let aiming = false;
let aimPoint = null;
let cupAnimation = 0;
let statusTimer = 0;
let lastTime = performance.now();

function rect(x, y, w, h) {
  return { x, y, w, h };
}

function makeBall(point) {
  return {
    x: point.x,
    y: point.y,
    vx: 0,
    vy: 0,
    sunk: false,
    assisted: null,
  };
}

function resizeCanvasDisplay() {
  const wrap = canvas.parentElement;
  const topOffset = 0;
  const minHeight = window.innerWidth < 700 ? 430 : 520;
  wrap.style.minHeight = `${Math.max(minHeight, window.innerHeight - topOffset - 210)}px`;
}

function canvasPoint(event) {
  const rectBox = canvas.getBoundingClientRect();
  const touch = event.touches ? event.touches[0] : event;
  return {
    x: ((touch.clientX - rectBox.left) / rectBox.width) * W,
    y: ((touch.clientY - rectBox.top) / rectBox.height) * H,
  };
}

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function ballSpeed() {
  return Math.hypot(ball.vx, ball.vy);
}

function isMoving() {
  return Boolean(ball.assisted) || ballSpeed() > STOP_SPEED || ball.sunk;
}

function beginAim(event) {
  if (isMoving()) return;
  const point = canvasPoint(event);
  if (distance(point, ball) > 70) return;
  if (event.pointerId !== undefined) {
    canvas.setPointerCapture(event.pointerId);
  }
  aiming = true;
  aimPoint = point;
  updateAimUi();
  event.preventDefault();
}

function moveAim(event) {
  if (!aiming) return;
  aimPoint = canvasPoint(event);
  updateAimUi();
  event.preventDefault();
}

function endAim(event) {
  if (!aiming) return;
  if (event.pointerId !== undefined && canvas.hasPointerCapture(event.pointerId)) {
    canvas.releasePointerCapture(event.pointerId);
  }
  const shot = getShot();
  aiming = false;
  aimPoint = null;
  if (shot.power > 0.01) {
    startAssistedShot(shot);
    shots += 1;
    setStatus("Auto shot");
    ui.floatingTip.textContent = "Nice hit. The route is calculated from your angle to the cup.";
  }
  updateUi();
  event.preventDefault();
}

function startAssistedShot(shot) {
  const course = courses[currentCourse];
  const start = { x: ball.x, y: ball.y };
  const end = { x: course.hole.x, y: course.hole.y };
  const path = buildReflectionPath(start, end, shot, course);

  playerPosition = { ...start };
  ball.vx = 0;
  ball.vy = 0;
    ball.assisted = {
    t: 0,
    duration: 2.8,
    path,
    segmentIndex: 0,
    bounceFlash: 0,
  };
}

function buildReflectionPath(start, end, shot, course) {
  let current = { ...start };
  let direction = normalize({ x: shot.dx || 1, y: shot.dy || 0 });
  const points = [current];

  for (let bounce = 0; bounce < 12; bounce += 1) {
    const cupHit = getCupHitOnRay(current, direction, end, course);
    if (cupHit) {
      points.push(end);
      return makePath(points, shot);
    }

    const hit = raycastCollision(current, direction, course);
    if (!hit) break;

    const bouncePoint = { x: hit.point.x, y: hit.point.y, bounce: true };
    points.push(bouncePoint);
    current = offsetFromSurface(hit.point, hit.normal);
    direction = reflectVector(direction, hit.normal);
  }

  const last = points[points.length - 1];
  if (!pointsEqual(last, end)) {
    if (lineIsClear(last, end, course)) {
      points.push(end);
    } else {
      const safeRoute = findClearRoute(current, end, course);
      points.push(...safeRoute.slice(1));
    }
  }
  return makePath(points, shot);
}

function makePath(points, shot) {
  const segments = [];
  let totalLength = 0;

  for (let i = 0; i < points.length - 1; i += 1) {
    const from = points[i];
    const to = points[i + 1];
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    totalLength += length;
    segments.push({ from, to, length, bounceAtEnd: Boolean(to.bounce) });
  }

  const powerBoost = clamp(shot.power, 0.15, 1);
  return {
    points,
    segments,
    totalLength,
    endsAtCup: pointsEqual(points[points.length - 1], courses[currentCourse].hole),
    speedFactor: 0.86 + powerBoost * 0.28,
  };
}

function getCupHitOnRay(from, direction, cup, course) {
  const toCup = { x: cup.x - from.x, y: cup.y - from.y };
  const forward = toCup.x * direction.x + toCup.y * direction.y;
  if (forward <= 0) return null;

  const closest = {
    x: from.x + direction.x * forward,
    y: from.y + direction.y * forward,
  };
  const miss = Math.hypot(cup.x - closest.x, cup.y - closest.y);
  if (miss > 28) return null;
  return lineIsClear(from, cup, course) ? cup : null;
}

function raycastCollision(from, direction, course) {
  const colliders = [
    { type: "edge", side: "left", x: 42 },
    { type: "edge", side: "right", x: W - 42 },
    { type: "edge", side: "top", y: 42 },
    { type: "edge", side: "bottom", y: H - 42 },
    ...course.walls.map((wall) => ({ type: "wall", box: expandRect(wall, BALL_RADIUS) })),
  ];

  return colliders
    .map((collider) => raycastCollider(from, direction, collider))
    .filter(Boolean)
    .filter((hit) => hit.distance > 1)
    .sort((a, b) => a.distance - b.distance)[0] || null;
}

function raycastCollider(from, direction, collider) {
  if (collider.type === "edge") {
    return raycastEdge(from, direction, collider);
  }
  return raycastBox(from, direction, collider.box);
}

function raycastEdge(from, direction, edge) {
  let distance = Infinity;
  let point = null;
  let normal = null;

  if (edge.side === "left" && direction.x < 0) {
    distance = (edge.x - from.x) / direction.x;
    point = { x: edge.x, y: from.y + direction.y * distance };
    normal = { x: 1, y: 0 };
  } else if (edge.side === "right" && direction.x > 0) {
    distance = (edge.x - from.x) / direction.x;
    point = { x: edge.x, y: from.y + direction.y * distance };
    normal = { x: -1, y: 0 };
  } else if (edge.side === "top" && direction.y < 0) {
    distance = (edge.y - from.y) / direction.y;
    point = { x: from.x + direction.x * distance, y: edge.y };
    normal = { x: 0, y: 1 };
  } else if (edge.side === "bottom" && direction.y > 0) {
    distance = (edge.y - from.y) / direction.y;
    point = { x: from.x + direction.x * distance, y: edge.y };
    normal = { x: 0, y: -1 };
  }

  if (!point || point.x < 42 || point.x > W - 42 || point.y < 42 || point.y > H - 42) return null;
  return { point, normal, distance };
}

function raycastBox(from, direction, box) {
  const invX = direction.x === 0 ? Infinity : 1 / direction.x;
  const invY = direction.y === 0 ? Infinity : 1 / direction.y;
  const tx1 = (box.x - from.x) * invX;
  const tx2 = (box.x + box.w - from.x) * invX;
  const ty1 = (box.y - from.y) * invY;
  const ty2 = (box.y + box.h - from.y) * invY;
  const tMin = Math.max(Math.min(tx1, tx2), Math.min(ty1, ty2));
  const tMax = Math.min(Math.max(tx1, tx2), Math.max(ty1, ty2));

  if (tMax < 0 || tMin < 0 || tMin > tMax) return null;

  const point = {
    x: from.x + direction.x * tMin,
    y: from.y + direction.y * tMin,
  };
  const epsilon = 0.01;
  let normal = { x: 0, y: 0 };
  if (Math.abs(point.x - box.x) < epsilon) normal = { x: -1, y: 0 };
  else if (Math.abs(point.x - (box.x + box.w)) < epsilon) normal = { x: 1, y: 0 };
  else if (Math.abs(point.y - box.y) < epsilon) normal = { x: 0, y: -1 };
  else normal = { x: 0, y: 1 };

  return { point, normal, distance: tMin };
}

function reflectVector(vector, normal) {
  const dot = vector.x * normal.x + vector.y * normal.y;
  return normalize({
    x: vector.x - 2 * dot * normal.x,
    y: vector.y - 2 * dot * normal.y,
  });
}

function offsetFromSurface(point, normal) {
  return {
    x: point.x + normal.x * 1.5,
    y: point.y + normal.y * 1.5,
  };
}

function pointsEqual(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y) < 0.5;
}

function pointIsClear(point, course) {
  return [...course.walls, ...course.water].every((box) => {
    const expanded = expandRect(box, BALL_RADIUS + 10);
    return point.x < expanded.x || point.x > expanded.x + expanded.w || point.y < expanded.y || point.y > expanded.y + expanded.h;
  });
}

function lineIsClear(from, to, course) {
  const blockers = [...course.walls, ...course.water];
  return blockers.every((box) => !lineIntersectsRect(from, to, expandRect(box, BALL_RADIUS + 8)));
}

function findClearRoute(from, end, course) {
  if (lineIsClear(from, end, course)) return [from, end];

  const grid = buildRouteGrid(course);
  const startNode = findNearestNode(from, grid, course);
  const endNode = findNearestNode(end, grid, course);
  if (!startNode || !endNode) return findWaypointRoute(from, end, course);

  const gridPath = findGridPath(startNode, endNode, grid);
  if (!gridPath.length) return findWaypointRoute(from, end, course);

  const rawPoints = [from, ...gridPath.map((node) => node.point), end];
  return simplifyRoute(rawPoints, course);
}

function findWaypointRoute(from, end, course) {
  const candidates = [
    { x: 72, y: 72 },
    { x: W - 72, y: 72 },
    { x: 72, y: H - 72 },
    { x: W - 72, y: H - 72 },
    { x: W / 2, y: 72 },
    { x: W / 2, y: H - 72 },
    { x: 72, y: H / 2 },
    { x: W - 72, y: H / 2 },
  ].filter((point) => pointIsClear(point, course));

  const onePoint = candidates
    .filter((point) => lineIsClear(from, point, course) && lineIsClear(point, end, course))
    .sort((a, b) => routeDistance([from, a, end]) - routeDistance([from, b, end]))[0];
  if (onePoint) return [from, onePoint, end];

  let best = null;
  candidates.forEach((first) => {
    candidates.forEach((second) => {
      if (
        first !== second &&
        lineIsClear(from, first, course) &&
        lineIsClear(first, second, course) &&
        lineIsClear(second, end, course)
      ) {
        const route = [from, first, second, end];
        if (!best || routeDistance(route) < routeDistance(best)) best = route;
      }
    });
  });

  return best || [from];
}

function routeDistance(points) {
  return points.slice(1).reduce((total, point, index) => {
    const previous = points[index];
    return total + Math.hypot(point.x - previous.x, point.y - previous.y);
  }, 0);
}

function buildRouteGrid(course) {
  const cell = 34;
  const nodes = [];
  const nodeMap = new Map();

  for (let y = 42; y <= H - 42; y += cell) {
    for (let x = 42; x <= W - 42; x += cell) {
      const point = { x, y };
      if (!pointIsClear(point, course)) continue;
      const node = { x: Math.round(x / cell), y: Math.round(y / cell), point, neighbors: [] };
      nodes.push(node);
      nodeMap.set(`${node.x},${node.y}`, node);
    }
  }

  nodes.forEach((node) => {
    for (let oy = -1; oy <= 1; oy += 1) {
      for (let ox = -1; ox <= 1; ox += 1) {
        if (ox === 0 && oy === 0) continue;
        const neighbor = nodeMap.get(`${node.x + ox},${node.y + oy}`);
        if (neighbor && lineIsClear(node.point, neighbor.point, course)) node.neighbors.push(neighbor);
      }
    }
  });

  return nodes;
}

function findNearestNode(point, grid, course) {
  return grid
    .filter((node) => lineIsClear(point, node.point, course))
    .sort((a, b) => Math.hypot(a.point.x - point.x, a.point.y - point.y) - Math.hypot(b.point.x - point.x, b.point.y - point.y))[0];
}

function findGridPath(startNode, endNode, grid) {
  const open = new Set([startNode]);
  const cameFrom = new Map();
  const gScore = new Map(grid.map((node) => [node, Infinity]));
  const fScore = new Map(grid.map((node) => [node, Infinity]));
  gScore.set(startNode, 0);
  fScore.set(startNode, heuristic(startNode, endNode));

  while (open.size) {
    const current = [...open].sort((a, b) => fScore.get(a) - fScore.get(b))[0];
    if (current === endNode) return reconstructPath(cameFrom, current);
    open.delete(current);

    current.neighbors.forEach((neighbor) => {
      const step = Math.hypot(neighbor.point.x - current.point.x, neighbor.point.y - current.point.y);
      const tentative = gScore.get(current) + step;
      if (tentative >= gScore.get(neighbor)) return;
      cameFrom.set(neighbor, current);
      gScore.set(neighbor, tentative);
      fScore.set(neighbor, tentative + heuristic(neighbor, endNode));
      open.add(neighbor);
    });
  }

  return [];
}

function heuristic(a, b) {
  return Math.hypot(a.point.x - b.point.x, a.point.y - b.point.y);
}

function reconstructPath(cameFrom, current) {
  const path = [current];
  while (cameFrom.has(current)) {
    current = cameFrom.get(current);
    path.unshift(current);
  }
  return path;
}

function simplifyRoute(points, course) {
  const route = [points[0]];
  let anchor = 0;

  while (anchor < points.length - 1) {
    let next = points.length - 1;
    while (next > anchor + 1 && !lineIsClear(points[anchor], points[next], course)) {
      next -= 1;
    }
    route.push(points[next]);
    anchor = next;
  }

  return route;
}

function expandRect(box, amount) {
  return {
    x: box.x - amount,
    y: box.y - amount,
    w: box.w + amount * 2,
    h: box.h + amount * 2,
  };
}

function lineIntersectsRect(from, to, box) {
  if (pointInsideRect(from, box) || pointInsideRect(to, box)) return true;
  const corners = [
    { x: box.x, y: box.y },
    { x: box.x + box.w, y: box.y },
    { x: box.x + box.w, y: box.y + box.h },
    { x: box.x, y: box.y + box.h },
  ];

  for (let i = 0; i < corners.length; i += 1) {
    if (segmentsIntersect(from, to, corners[i], corners[(i + 1) % corners.length])) return true;
  }
  return false;
}

function pointInsideRect(point, box) {
  return point.x >= box.x && point.x <= box.x + box.w && point.y >= box.y && point.y <= box.y + box.h;
}

function segmentsIntersect(a, b, c, d) {
  const direction = (p, q, r) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const d1 = direction(c, d, a);
  const d2 = direction(c, d, b);
  const d3 = direction(a, b, c);
  const d4 = direction(a, b, d);

  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) {
    return true;
  }

  return (
    (Math.abs(d1) < 0.001 && pointOnSegment(a, c, d)) ||
    (Math.abs(d2) < 0.001 && pointOnSegment(b, c, d)) ||
    (Math.abs(d3) < 0.001 && pointOnSegment(c, a, b)) ||
    (Math.abs(d4) < 0.001 && pointOnSegment(d, a, b))
  );
}

function pointOnSegment(point, start, end) {
  return (
    point.x >= Math.min(start.x, end.x) - 0.001 &&
    point.x <= Math.max(start.x, end.x) + 0.001 &&
    point.y >= Math.min(start.y, end.y) - 0.001 &&
    point.y <= Math.max(start.y, end.y) + 0.001
  );
}

function getFirstBouncePoint(start, shot, course) {
  if (!shot || shot.angle === null) {
    return null;
  }

  const dx = Math.cos(shot.angle);
  const dy = Math.sin(shot.angle);
  const margin = 42;
  let lastClear = { ...start };
  let hitPoint = null;

  for (let travel = 18; travel <= 1200; travel += 6) {
    const point = {
      x: clamp(start.x + dx * travel, margin, W - margin),
      y: clamp(start.y + dy * travel, margin, H - margin),
    };

    if (!pointIsClear(point, course) || !lineIsClear(start, point, course)) {
      hitPoint = lastClear;
      break;
    }

    lastClear = point;
    if (point.x === margin || point.x === W - margin || point.y === margin || point.y === H - margin) {
      hitPoint = point;
      break;
    }
  }

  if (!hitPoint || Math.hypot(hitPoint.x - start.x, hitPoint.y - start.y) < 36) return null;
  return { x: hitPoint.x, y: hitPoint.y, bounce: true };
}

function getReflectionPoint(start, bouncePoint, course) {
  const incoming = normalize({
    x: bouncePoint.x - start.x,
    y: bouncePoint.y - start.y,
  });
  const normal = getBounceNormal(bouncePoint, course, incoming);
  const reflected = normalize({
    x: incoming.x - 2 * (incoming.x * normal.x + incoming.y * normal.y) * normal.x,
    y: incoming.y - 2 * (incoming.x * normal.x + incoming.y * normal.y) * normal.y,
  });

  let lastClear = { x: bouncePoint.x, y: bouncePoint.y };
  for (let travel = 18; travel <= 260; travel += 8) {
    const point = {
      x: clamp(bouncePoint.x + reflected.x * travel, 42, W - 42),
      y: clamp(bouncePoint.y + reflected.y * travel, 42, H - 42),
    };
    if (!pointIsClear(point, course) || !lineIsClear(bouncePoint, point, course)) break;
    lastClear = point;
    if (point.x === 42 || point.x === W - 42 || point.y === 42 || point.y === H - 42) break;
  }

  if (Math.hypot(lastClear.x - bouncePoint.x, lastClear.y - bouncePoint.y) < 30) return null;
  return lastClear;
}

function getBounceNormal(point, course, incoming) {
  const margin = 42;
  const edgeDistances = [
    { normal: { x: 1, y: 0 }, distance: Math.abs(point.x - margin) },
    { normal: { x: -1, y: 0 }, distance: Math.abs(point.x - (W - margin)) },
    { normal: { x: 0, y: 1 }, distance: Math.abs(point.y - margin) },
    { normal: { x: 0, y: -1 }, distance: Math.abs(point.y - (H - margin)) },
  ];

  const wallDistances = course.walls.map((wall) => {
    const expanded = expandRect(wall, BALL_RADIUS + 10);
    const sides = [
      { normal: { x: -1, y: 0 }, distance: Math.abs(point.x - expanded.x) },
      { normal: { x: 1, y: 0 }, distance: Math.abs(point.x - (expanded.x + expanded.w)) },
      { normal: { x: 0, y: -1 }, distance: Math.abs(point.y - expanded.y) },
      { normal: { x: 0, y: 1 }, distance: Math.abs(point.y - (expanded.y + expanded.h)) },
    ];
    return sides.sort((a, b) => a.distance - b.distance)[0];
  });

  const best = [...edgeDistances, ...wallDistances].sort((a, b) => a.distance - b.distance)[0];
  const normal = best?.normal || { x: -incoming.x, y: -incoming.y };
  return incoming.x * normal.x + incoming.y * normal.y > 0
    ? { x: -normal.x, y: -normal.y }
    : normal;
}

function normalize(vector) {
  const length = Math.hypot(vector.x, vector.y) || 1;
  return { x: vector.x / length, y: vector.y / length };
}

function getShot() {
  if (!aiming || !aimPoint) {
    return { power: 0, dx: 0, dy: 0, angle: null };
  }

  const pullX = ball.x - aimPoint.x;
  const pullY = ball.y - aimPoint.y;
  const length = clamp(Math.hypot(pullX, pullY), 0, MAX_DRAG);
  const power = length / MAX_DRAG;
  const angle = Math.atan2(pullY, pullX);
  const normal = length > 0 ? length : 1;

  return {
    power,
    dx: pullX / normal,
    dy: pullY / normal,
    angle,
  };
}

function updateAimUi() {
  const shot = getShot();
  const powerPercent = Math.round(shot.power * 100);
  ui.powerText.textContent = `${powerPercent}%`;
  ui.powerFill.style.width = `${powerPercent}%`;
  ui.angleText.textContent = shot.angle === null ? "--" : `${Math.round((shot.angle * 180) / Math.PI)}°`;
  ui.statusText.textContent = "Aiming";
}

function updateUi() {
  ui.holeNumber.textContent = `${currentCourse + 1}`;
  ui.shotCount.textContent = `${shots}`;
  ui.bestScore.textContent = best ? `${best}` : "--";

  if (!aiming) {
    ui.powerText.textContent = "0%";
    ui.powerFill.style.width = "0%";
    ui.angleText.textContent = "--";
    if (!ball.assisted && !ball.sunk && ballSpeed() <= STOP_SPEED && statusTimer <= 0) {
      ui.statusText.textContent = "Ready";
    }
  }
}

function setStatus(text, duration = 0) {
  ui.statusText.textContent = text;
  statusTimer = duration;
}

function resetBall() {
  ball = makeBall(courses[currentCourse].tee);
  playerPosition = { ...courses[currentCourse].tee };
  aiming = false;
  aimPoint = null;
  cupAnimation = 0;
  setStatus("Ready");
  ui.floatingTip.textContent = "Drag in any angle. The game finds an easy route to the cup.";
  updateUi();
}

function nextCourse() {
  currentCourse = (currentCourse + 1) % courses.length;
  shots = 0;
  resetBall();
}

function circleIntersectsRect(cx, cy, radius, box) {
  const nearestX = clamp(cx, box.x, box.x + box.w);
  const nearestY = clamp(cy, box.y, box.y + box.h);
  const dx = cx - nearestX;
  const dy = cy - nearestY;
  return dx * dx + dy * dy < radius * radius;
}

function inAnyRect(x, y, boxes) {
  return boxes.some((box) => x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h);
}

function bounceWalls(course) {
  if (ball.x < BALL_RADIUS) {
    ball.x = BALL_RADIUS;
    ball.vx = Math.abs(ball.vx) * 0.82;
  }
  if (ball.x > W - BALL_RADIUS) {
    ball.x = W - BALL_RADIUS;
    ball.vx = -Math.abs(ball.vx) * 0.82;
  }
  if (ball.y < BALL_RADIUS) {
    ball.y = BALL_RADIUS;
    ball.vy = Math.abs(ball.vy) * 0.82;
  }
  if (ball.y > H - BALL_RADIUS) {
    ball.y = H - BALL_RADIUS;
    ball.vy = -Math.abs(ball.vy) * 0.82;
  }

  course.walls.forEach((wall) => {
    if (!circleIntersectsRect(ball.x, ball.y, BALL_RADIUS, wall)) return;

    const left = Math.abs(ball.x - wall.x);
    const right = Math.abs(ball.x - (wall.x + wall.w));
    const top = Math.abs(ball.y - wall.y);
    const bottom = Math.abs(ball.y - (wall.y + wall.h));
    const min = Math.min(left, right, top, bottom);

    if (min === left) {
      ball.x = wall.x - BALL_RADIUS;
      ball.vx = -Math.abs(ball.vx) * 0.78;
    } else if (min === right) {
      ball.x = wall.x + wall.w + BALL_RADIUS;
      ball.vx = Math.abs(ball.vx) * 0.78;
    } else if (min === top) {
      ball.y = wall.y - BALL_RADIUS;
      ball.vy = -Math.abs(ball.vy) * 0.78;
    } else {
      ball.y = wall.y + wall.h + BALL_RADIUS;
      ball.vy = Math.abs(ball.vy) * 0.78;
    }
  });
}

function updatePhysics(dt) {
  const course = courses[currentCourse];
  if (ball.sunk) {
    cupAnimation += dt;
    if (cupAnimation > 1.2) nextCourse();
    return;
  }

  if (ball.assisted) {
    const assisted = ball.assisted;
    assisted.t = Math.min(1, assisted.t + (dt / assisted.duration) * assisted.path.speedFactor);
    assisted.bounceFlash = Math.max(0, assisted.bounceFlash - dt * 4);
    const position = pointOnPath(assisted.path, easeInOut(assisted.t));
    ball.x = position.x;
    ball.y = position.y;

    if (position.segmentIndex > assisted.segmentIndex) {
      const completedSegment = assisted.path.segments[assisted.segmentIndex];
      assisted.segmentIndex = position.segmentIndex;
      if (completedSegment?.bounceAtEnd) {
        assisted.bounceFlash = 1;
        setStatus("Bounce");
      }
    }

    if (assisted.t >= 1) {
      if (!assisted.path.endsAtCup) {
        ball.assisted = null;
        ball.vx = 0;
        ball.vy = 0;
        setStatus("Blocked", 1.1);
        ui.floatingTip.textContent = "That route is blocked. Try another angle for a clean bounce path.";
        updateUi();
        return;
      }

      ball.x = course.hole.x;
      ball.y = course.hole.y;
      ball.assisted = null;
      ball.sunk = true;
      cupAnimation = 0;
      setStatus("Holed");
      ui.floatingTip.textContent = "Scored. Loading the next hole...";
      best = best ? Math.min(best, shots) : shots;
      localStorage.setItem("golf-best-score", String(best));
      updateUi();
    }
    return;
  }

  if (statusTimer > 0) {
    statusTimer -= dt;
    if (statusTimer <= 0) updateUi();
  }

  const steps = Math.max(1, Math.ceil(ballSpeed() / 7));
  for (let i = 0; i < steps; i += 1) {
    ball.x += (ball.vx * dt * 60) / steps;
    ball.y += (ball.vy * dt * 60) / steps;
    bounceWalls(course);
  }

  let friction = Number(ui.frictionSlider.value);
  if (inAnyRect(ball.x, ball.y, course.sand)) friction -= 0.018;

  ball.vx *= friction;
  ball.vy *= friction;

  if (inAnyRect(ball.x, ball.y, course.water)) {
    setStatus("Water reset", 1.1);
    ui.floatingTip.textContent = "Water resets the ball. Try a cleaner angle or softer power.";
    ball = makeBall(course.tee);
    updateUi();
    return;
  }

  if (ballSpeed() <= STOP_SPEED) {
    ball.vx = 0;
    ball.vy = 0;
    if (!aiming && statusTimer <= 0) setStatus("Ready");
  }

  const cupDistance = Math.hypot(ball.x - course.hole.x, ball.y - course.hole.y);
  if (cupDistance < course.hole.r - 4 && ballSpeed() < 7.8) {
    ball.sunk = true;
    ball.vx = 0;
    ball.vy = 0;
    setStatus("Holed");
    ui.floatingTip.textContent = "Scored. Loading the next hole...";
    best = best ? Math.min(best, shots) : shots;
    localStorage.setItem("golf-best-score", String(best));
    updateUi();
  }
}

function easeInOut(t) {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

function quadraticPoint(start, control, end, t) {
  return (1 - t) * (1 - t) * start + 2 * (1 - t) * t * control + t * t * end;
}

function pointOnPath(path, t) {
  if (!path.segments.length || path.totalLength <= 0) {
    const point = path.points[0] || courses[currentCourse].tee;
    return { x: point.x, y: point.y, segmentIndex: 0 };
  }

  const targetLength = path.totalLength * t;
  let traveled = 0;

  for (let i = 0; i < path.segments.length; i += 1) {
    const segment = path.segments[i];
    const next = traveled + segment.length;
    if (targetLength <= next || i === path.segments.length - 1) {
      const local = segment.length > 0 ? clamp((targetLength - traveled) / segment.length, 0, 1) : 1;
      return {
        x: segment.from.x + (segment.to.x - segment.from.x) * local,
        y: segment.from.y + (segment.to.y - segment.from.y) * local,
        segmentIndex: i,
      };
    }
    traveled = next;
  }

  const last = path.segments[path.segments.length - 1].to;
  return { x: last.x, y: last.y, segmentIndex: path.segments.length - 1 };
}

function drawCourse() {
  const course = courses[currentCourse];
  ctx.clearRect(0, 0, W, H);

  const grass = ctx.createLinearGradient(0, 0, W, H);
  grass.addColorStop(0, "#61b86b");
  grass.addColorStop(0.48, "#3f9d58");
  grass.addColorStop(1, "#267a4b");
  ctx.fillStyle = grass;
  roundRect(18, 18, W - 36, H - 36, 28);
  ctx.fill();

  drawMowLines();

  course.sand.forEach((box) => {
    ctx.fillStyle = "#d9bd72";
    roundRect(box.x, box.y, box.w, box.h, 24);
    ctx.fill();
    ctx.fillStyle = "rgba(99, 72, 31, 0.16)";
    for (let x = box.x + 15; x < box.x + box.w; x += 23) {
      ctx.fillRect(x, box.y + 16, 11, 2);
      ctx.fillRect(x + 8, box.y + box.h - 20, 11, 2);
    }
  });

  course.water.forEach((box) => {
    const water = ctx.createLinearGradient(box.x, box.y, box.x + box.w, box.y + box.h);
    water.addColorStop(0, "#42b7c4");
    water.addColorStop(1, "#1d738f");
    ctx.fillStyle = water;
    roundRect(box.x, box.y, box.w, box.h, 22);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.25)";
    ctx.lineWidth = 3;
    for (let y = box.y + 20; y < box.y + box.h; y += 24) {
      wave(box.x + 15, y, box.w - 30);
    }
  });

  course.walls.forEach((wall) => {
    ctx.fillStyle = "#edf3ea";
    roundRect(wall.x, wall.y, wall.w, wall.h, 8);
    ctx.fill();
    ctx.fillStyle = "rgba(15, 23, 18, 0.16)";
    ctx.fillRect(wall.x + 4, wall.y + wall.h - 6, wall.w - 8, 3);
  });

  drawHole(course.hole);
  drawTee(course.tee);
}

function drawMowLines() {
  ctx.save();
  ctx.clip();
  for (let x = -H; x < W + H; x += 72) {
    ctx.fillStyle = "rgba(255,255,255,0.045)";
    ctx.beginPath();
    ctx.moveTo(x, 18);
    ctx.lineTo(x + 34, 18);
    ctx.lineTo(x + H, H - 18);
    ctx.lineTo(x + H - 34, H - 18);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawHole(hole) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(hole.x, hole.y, hole.r + 9, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(245, 195, 92, 0.24)";
  ctx.fill();
  ctx.beginPath();
  ctx.arc(hole.x, hole.y, hole.r, 0, Math.PI * 2);
  ctx.fillStyle = "#101411";
  ctx.fill();
  ctx.beginPath();
  ctx.arc(hole.x - 6, hole.y - 7, hole.r * 0.35, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255,255,255,0.12)";
  ctx.fill();

  ctx.strokeStyle = "#f5f2db";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(hole.x + 24, hole.y);
  ctx.lineTo(hole.x + 24, hole.y - 64);
  ctx.stroke();
  ctx.fillStyle = "#e65f59";
  ctx.beginPath();
  ctx.moveTo(hole.x + 27, hole.y - 63);
  ctx.lineTo(hole.x + 75, hole.y - 47);
  ctx.lineTo(hole.x + 27, hole.y - 32);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawTee(tee) {
  ctx.save();
  ctx.strokeStyle = "rgba(255,255,255,0.45)";
  ctx.lineWidth = 3;
  ctx.setLineDash([8, 8]);
  ctx.beginPath();
  ctx.arc(tee.x, tee.y, 28, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawPlayer() {
  const course = courses[currentCourse];
  const idleOffset = 35;
  const angle = aiming ? Math.atan2(course.hole.y - ball.y, course.hole.x - ball.x) : -0.45;
  const px = playerPosition.x - idleOffset;
  const py = playerPosition.y + 38;

  ctx.save();
  ctx.translate(px, py);
  ctx.scale(playerPosition.x < 85 ? -1 : 1, 1);
  ctx.fillStyle = "rgba(0,0,0,0.22)";
  ctx.beginPath();
  ctx.ellipse(8, 25, 34, 9, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#234d77";
  roundRect(-8, -18, 26, 42, 8);
  ctx.fill();
  ctx.fillStyle = "#f0be8e";
  ctx.beginPath();
  ctx.arc(2, -35, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#f5c35c";
  roundRect(-13, -49, 28, 13, 8);
  ctx.fill();

  ctx.strokeStyle = "#f0be8e";
  ctx.lineWidth = 6;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(9, -8);
  ctx.lineTo(30, 8);
  ctx.stroke();

  ctx.strokeStyle = "#e8eee6";
  ctx.lineWidth = 4;
  ctx.save();
  ctx.translate(29, 8);
  ctx.rotate(angle + Math.PI / 2.6);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, 68);
  ctx.stroke();
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(-13, 70);
  ctx.lineTo(13, 70);
  ctx.stroke();
  ctx.restore();
  ctx.restore();
}

function drawBall() {
  if (ball.sunk) return;
  ctx.save();
  if (ball.assisted?.bounceFlash > 0) {
    ctx.globalAlpha = ball.assisted.bounceFlash;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, BALL_RADIUS + 12 + (1 - ball.assisted.bounceFlash) * 18, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  ctx.fillStyle = "rgba(0,0,0,0.24)";
  ctx.beginPath();
  ctx.ellipse(ball.x + 4, ball.y + 8, BALL_RADIUS + 5, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  const ballGradient = ctx.createRadialGradient(ball.x - 5, ball.y - 6, 3, ball.x, ball.y, BALL_RADIUS);
  ballGradient.addColorStop(0, "#ffffff");
  ballGradient.addColorStop(1, "#d9ded8");
  ctx.fillStyle = ballGradient;
  ctx.beginPath();
  ctx.arc(ball.x, ball.y, BALL_RADIUS, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawAim() {
  if (!aiming || !aimPoint || !ui.guideToggle.checked) return;
  const shot = getShot();
  const course = courses[currentCourse];
  const previewPath = buildReflectionPath(
    { x: ball.x, y: ball.y },
    { x: course.hole.x, y: course.hole.y },
    shot,
    course
  );

  ctx.save();
  ctx.strokeStyle = "rgba(245, 195, 92, 0.92)";
  ctx.lineWidth = 4;
  ctx.setLineDash([12, 10]);
  ctx.beginPath();
  previewPath.points.forEach((point, index) => {
    if (index === 0) {
      ctx.moveTo(point.x, point.y);
    } else {
      ctx.lineTo(point.x, point.y);
    }
  });
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.strokeStyle = "rgba(0,0,0,0.4)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(ball.x, ball.y);
  ctx.lineTo(aimPoint.x, aimPoint.y);
  ctx.stroke();

  ctx.fillStyle = "#f5c35c";
  previewPath.points.filter((point) => point.bounce).forEach((point) => {
    ctx.beginPath();
    ctx.arc(point.x, point.y, 8, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();
}

function roundRect(x, y, w, h, radius) {
  const r = Math.min(radius, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wave(x, y, width) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  for (let i = 0; i < width; i += 28) {
    ctx.quadraticCurveTo(x + i + 14, y - 8, x + i + 28, y);
  }
  ctx.stroke();
}

function frame(now) {
  const dt = Math.min(0.033, (now - lastTime) / 1000);
  lastTime = now;
  updatePhysics(dt);
  drawCourse();
  drawAim();
  drawPlayer();
  drawBall();
  updateUi();
  requestAnimationFrame(frame);
}

canvas.addEventListener("pointerdown", beginAim);
canvas.addEventListener("pointermove", moveAim);
canvas.addEventListener("pointerup", endAim);
canvas.addEventListener("pointercancel", endAim);
canvas.addEventListener("touchstart", beginAim, { passive: false });
canvas.addEventListener("touchmove", moveAim, { passive: false });
canvas.addEventListener("touchend", endAim, { passive: false });
ui.resetShot.addEventListener("click", resetBall);
ui.nextCourse.addEventListener("click", nextCourse);
window.addEventListener("resize", resizeCanvasDisplay);

resizeCanvasDisplay();
updateUi();
requestAnimationFrame(frame);
