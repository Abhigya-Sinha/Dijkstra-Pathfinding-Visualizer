const canvas = document.getElementById("gridCanvas");
const ctx = canvas.getContext("2d");

const CELL_SIZE = 26;
const COLS = Math.floor(canvas.width / CELL_SIZE);
const ROWS = Math.floor(canvas.height / CELL_SIZE);

const STORAGE_KEY = "gridpath_studio_layout_v1";

let grid = [];
let startPos = { r: Math.floor(ROWS / 2), c: 4 };
let endPos = { r: Math.floor(ROWS / 2), c: COLS - 5 };
let currentBrush = "wall";
let isDrawing = false;
let animTimer = null;
let stepper = null;

const algoSelect = document.getElementById("algoSelect");
const heuristicSelect = document.getElementById("heuristicSelect");
const speedRange = document.getElementById("speedRange");
const speedLabel = document.getElementById("speedLabel");

function createEmptyGrid() {
  return Array.from({ length: ROWS }, (_, r) =>
    Array.from({ length: COLS }, (_, c) => ({
      r,
      c,
      type: "empty", // empty | wall | weight
      state: "none"  // none | visited | path
    }))
  );
}

function clearSearchState() {
  stopAnimation();
  stepper = null;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      grid[r][c].state = "none";
    }
  }
  updateMetrics({ visited: 0, cost: 0, timeMs: 0 });
  render();
}

function resetGrid() {
  grid = createEmptyGrid();
  startPos = { r: Math.floor(ROWS / 2), c: 4 };
  endPos = { r: Math.floor(ROWS / 2), c: COLS - 5 };
  clearSearchState();
}

function heuristic(a, b, mode) {
  const dr = Math.abs(a.r - b.r);
  const dc = Math.abs(a.c - b.c);
  if (mode === "euclidean") {
    return Math.hypot(dr, dc);
  }
  return dr + dc;
}

function getNeighbors(node) {
  const dirs = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1]
  ];
  const list = [];
  for (const [dr, dc] of dirs) {
    const nr = node.r + dr;
    const nc = node.c + dc;
    if (nr >= 0 && nr < ROWS && nc >= 0 && nc < COLS) {
      const cell = grid[nr][nc];
      if (cell.type !== "wall") list.push(cell);
    }
  }
  return list;
}

function reconstructPath(cameFrom, current) {
  const path = [];
  let key = `${current.r},${current.c}`;
  let totalCost = 0;
  while (cameFrom.has(key)) {
    const cell = grid[current.r][current.c];
    if (!(cell.r === startPos.r && cell.c === startPos.c) &&
        !(cell.r === endPos.r && cell.c === endPos.c)) {
      path.push(cell);
    }
    totalCost += cell.type === "weight" ? 5 : 1;
    current = cameFrom.get(key);
    key = `${current.r},${current.c}`;
  }
  return { path: path.reverse(), cost: totalCost };
}

function* createSearchGenerator() {
  const startTime = performance.now();
  const algo = algoSelect.value;
  const hMode = heuristicSelect.value;

  const startCell = grid[startPos.r][startPos.c];
  const endCell = grid[endPos.r][endPos.c];

  const open = [startCell];
  const closed = new Set();
  const cameFrom = new Map();
  const gScore = new Map([[`${startCell.r},${startCell.c}`, 0]]);
  const fScore = new Map([[`${startCell.r},${startCell.c}`, heuristic(startCell, endCell, hMode)]]);

  let visitedCount = 0;

  while (open.length > 0) {
    open.sort((a, b) => {
      const fa = fScore.get(`${a.r},${a.c}`) ?? Infinity;
      const fb = fScore.get(`${b.r},${b.c}`) ?? Infinity;
      return fa - fb;
    });

    const current = open.shift();
    const currentKey = `${current.r},${current.c}`;
    if (closed.has(currentKey)) continue;
    closed.add(currentKey);

    if (!(current.r === startPos.r && current.c === startPos.c) &&
        !(current.r === endPos.r && current.c === endPos.c)) {
      current.state = "visited";
      visitedCount++;
    }

    if (current.r === endCell.r && current.c === endCell.c) {
      const { path, cost } = reconstructPath(cameFrom, current);
      for (const cell of path) {
        cell.state = "path";
      }
      const elapsed = performance.now() - startTime;
      updateMetrics({ visited: visitedCount, cost, timeMs: elapsed });
      render();
      return { done: true, found: true };
    }

    const currentG = gScore.get(currentKey) ?? Infinity;
    for (const neighbor of getNeighbors(current)) {
      const nKey = `${neighbor.r},${neighbor.c}`;
      if (closed.has(nKey)) continue;

      const stepCost = neighbor.type === "weight" ? 5 : 1;
      const tentativeG = currentG + stepCost;

      if (tentativeG < (gScore.get(nKey) ?? Infinity)) {
        cameFrom.set(nKey, current);
        gScore.set(nKey, tentativeG);
        const hVal = algo === "astar" ? heuristic(neighbor, endCell, hMode) : 0;
        fScore.set(nKey, tentativeG + hVal);
        open.push(neighbor);
      }
    }

    updateMetrics({
      visited: visitedCount,
      cost: 0,
      timeMs: performance.now() - startTime
    });
    render();
    yield { done: false };
  }

  updateMetrics({
    visited: visitedCount,
    cost: 0,
    timeMs: performance.now() - startTime
  });
  return { done: true, found: false };
}

function updateMetrics({ visited, cost, timeMs }) {
  const algoLabel =
    algoSelect.value === "astar"
      ? `A* (${heuristicSelect.value === "euclidean" ? "Euclidean" : "Manhattan"})`
      : "Dijkstra";
  document.getElementById("mAlgo").textContent = algoLabel;
  document.getElementById("mVisited").textContent = String(visited);
  document.getElementById("mCost").textContent = String(cost);
  document.getElementById("mTime").textContent = `${timeMs.toFixed(2)} ms`;
}

function stopAnimation() {
  if (animTimer !== null) {
    clearInterval(animTimer);
    animTimer = null;
  }
}

function runSearch() {
  clearSearchState();
  stepper = createSearchGenerator();
  const delay = Number(speedRange.value);

  animTimer = setInterval(() => {
    const res = stepper.next();
    if (res.done) {
      stopAnimation();
      stepper = null;
    }
  }, delay);
}

function stepOnce() {
  stopAnimation();
  if (!stepper) {
    clearSearchState();
    stepper = createSearchGenerator();
  }
  const res = stepper.next();
  if (res.done) {
    stepper = null;
  }
}

function generateMaze() {
  resetGrid();
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const isStart = r === startPos.r && c === startPos.c;
      const isEnd = r === endPos.r && c === endPos.c;
      if (!isStart && !isEnd && Math.random() < 0.28) {
        grid[r][c].type = "wall";
      }
    }
  }
  render();
}

function saveLayout() {
  const payload = {
    startPos,
    endPos,
    cells: grid.map((row) => row.map((cell) => cell.type))
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
}

function loadLayout() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return false;
  try {
    const data = JSON.parse(raw);
    if (!Array.isArray(data.cells) || data.cells.length !== ROWS) return false;
    grid = createEmptyGrid();
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const t = data.cells[r][c];
        if (t === "wall" || t === "weight" || t === "empty") {
          grid[r][c].type = t;
        }
      }
    }
    if (data.startPos) startPos = data.startPos;
    if (data.endPos) endPos = data.endPos;
    return true;
  } catch {
    return false;
  }
}

function applyBrushAt(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const c = Math.floor((clientX - rect.left) / CELL_SIZE);
  const r = Math.floor((clientY - rect.top) / CELL_SIZE);
  if (r < 0 || r >= ROWS || c < 0 || c >= COLS) return;

  if (currentBrush === "start") {
    if (!(r === endPos.r && c === endPos.c)) {
      grid[r][c].type = "empty";
      startPos = { r, c };
    }
  } else if (currentBrush === "end") {
    if (!(r === startPos.r && c === startPos.c)) {
      grid[r][c].type = "empty";
      endPos = { r, c };
    }
  } else {
    if ((r === startPos.r && c === startPos.c) || (r === endPos.r && c === endPos.c)) {
      return;
    }
    grid[r][c].type = currentBrush === "erase" ? "empty" : currentBrush;
  }
  render();
}

function render() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const cell = grid[r][c];
      const x = c * CELL_SIZE;
      const y = r * CELL_SIZE;

      let fill = "#0f172a";
      if (cell.state === "visited") fill = "#1d4ed8";
      if (cell.state === "path") fill = "#10b981";
      if (cell.type === "weight" && cell.state === "none") fill = "#854d0e";
      if (cell.type === "wall") fill = "#475569";
      if (r === startPos.r && c === startPos.c) fill = "#22c55e";
      if (r === endPos.r && c === endPos.c) fill = "#ef4444";

      ctx.fillStyle = fill;
      ctx.fillRect(x, y, CELL_SIZE - 1, CELL_SIZE - 1);
    }
  }
}

// Event wiring
document.querySelectorAll("#brushGroup .btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll("#brushGroup .btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    currentBrush = btn.dataset.brush;
  });
});

speedRange.addEventListener("input", () => {
  speedLabel.textContent = speedRange.value;
});

algoSelect.addEventListener("change", () => updateMetrics({ visited: 0, cost: 0, timeMs: 0 }));
heuristicSelect.addEventListener("change", () => updateMetrics({ visited: 0, cost: 0, timeMs: 0 }));

canvas.addEventListener("mousedown", (e) => {
  isDrawing = true;
  applyBrushAt(e.clientX, e.clientY);
});

window.addEventListener("mousemove", (e) => {
  if (!isDrawing) return;
  applyBrushAt(e.clientX, e.clientY);
});

window.addEventListener("mouseup", () => {
  isDrawing = false;
});

document.getElementById("runBtn").addEventListener("click", runSearch);
document.getElementById("stepBtn").addEventListener("click", stepOnce);
document.getElementById("mazeBtn").addEventListener("click", generateMaze);
document.getElementById("clearPathBtn").addEventListener("click", clearSearchState);
document.getElementById("resetGridBtn").addEventListener("click", resetGrid);
document.getElementById("saveBtn").addEventListener("click", saveLayout);

// Initialize
if (!loadLayout()) {
  resetGrid();
} else {
  clearSearchState();
}
