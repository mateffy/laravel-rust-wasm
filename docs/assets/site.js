// The animations of the site. Each one runs only while it is on screen, and none runs when the
// reader asks for reduced motion: then the page shows the static figures.
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const NS = 'http://www.w3.org/2000/svg';

function el(tag, attrs, parent, text) {
  const node = document.createElementNS(NS, tag);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, String(value));
  if (text !== undefined) node.textContent = text;
  parent?.append(node);
  return node;
}

/** Runs `loop` again and again while `element` is visible. `step(ms)` waits, and stays paused while the element is off screen. */
function whileVisible(element, loop, threshold = 0.25) {
  let visible = false;
  let running = false;
  let wake = null;
  const step = async (ms) => {
    await wait(ms);
    while (!visible) await new Promise((resolve) => (wake = resolve));
  };
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (!visible) return;
    wake?.();
    wake = null;
    if (running) return;
    running = true;
    (async () => {
      for (;;) await loop(step);
    })();
  }, { threshold }).observe(element);
}

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/** Moves an SVG group from one point to another. */
function tween(node, [x0, y0], [x1, y1], ms) {
  return new Promise((resolve) => {
    const start = performance.now();
    const frame = (now) => {
      const t = Math.min((now - start) / ms, 1);
      const e = ease(t);
      node.setAttribute('transform', `translate(${x0 + (x1 - x0) * e} ${y0 + (y1 - y0) * e})`);
      if (t < 1) requestAnimationFrame(frame);
      else resolve();
    };
    requestAnimationFrame(frame);
  });
}

// ---------------------------------------------------------------------------------------------
// Short inline code stays on one line; long code, such as a URL, may wrap.
function shortCode() {
  for (const code of document.querySelectorAll(':not(pre) > code')) {
    if (code.textContent.length <= 24) code.classList.add('short');
  }
}

// Blocks fade in as they scroll into view. Siblings in a group come in one after the other.
function reveal() {
  for (const group of document.querySelectorAll('[data-stagger]')) {
    [...group.querySelectorAll('.reveal')].forEach((item, i) => item.style.setProperty('--delay', `${i * 0.07}s`));
  }
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add('in');
      observer.unobserve(entry.target);
    }
  }, { rootMargin: '0px 0px -8% 0px' });
  document.querySelectorAll('.reveal').forEach((item) => observer.observe(item));
}

// ---------------------------------------------------------------------------------------------
// The hero: the app comes from the static host once. Then each request goes from the page, through
// the service worker, to the app and SQLite, and back. No server takes part.
function hero() {
  const svg = document.querySelector('[data-hero]');
  if (!svg) return;
  const q = (name) => svg.querySelector(`[data-h="${name}"]`);
  const nodes = { page: q('page'), sw: q('sw'), app: q('app'), db: q('db') };
  const req = q('req');
  const res = q('res');
  const stamp = q('stamp');
  const layer = el('g', {}, svg);

  // The download: a bar under the address bar, and the file on its way.
  const bar = el('rect', { x: 8, y: 149, width: 0, height: 4, fill: 'var(--violet)', class: 'h-bar' }, layer);
  const packet = el('g', { class: 'h-packet', opacity: 0 }, layer);
  const packetBox = el('rect', { x: -8, y: -8, width: 16, height: 16, stroke: '#000', 'stroke-width': 3 }, packet);
  // What SQLite does, next to it.
  const pop = el('g', { class: 'h-pop', transform: 'translate(346 482)' }, layer);
  el('rect', { x: 4, y: 4, width: 120, height: 28, fill: '#000' }, pop);
  el('rect', { x: 0, y: 0, width: 120, height: 28, fill: 'var(--yellow)', stroke: '#000', 'stroke-width': 3 }, pop);
  const popText = el('text', { x: 10, y: 19, class: 't-mono' }, pop, '');

  const light = (name) => Object.entries(nodes).forEach(([key, node]) => node.classList.toggle('lit', key === name));
  const flash = (node, value) => {
    node.textContent = value;
    node.classList.remove('pop');
    void node.getBoundingClientRect();
    node.classList.add('pop');
  };
  const show = (node, on) => node.classList.toggle('on', on);
  async function hop(from, to, ms, color) {
    packetBox.setAttribute('fill', color);
    packet.setAttribute('opacity', 1);
    await tween(packet, from, to, ms);
    packet.setAttribute('opacity', 0);
  }

  const requests = [
    { method: 'GET /guestbook', status: '200', query: 'SELECT · 3 rows' },
    { method: 'POST /guestbook', status: '302', query: 'INSERT · 1 row' },
    { method: 'GET /guestbook', status: '200', query: 'SELECT · 4 rows' },
  ];
  if (reducedMotion) return;

  req.textContent = '';
  res.textContent = '';
  stamp.classList.add('hidden');
  let downloaded = false;
  let index = 0;

  whileVisible(svg, async (step) => {
    if (!downloaded) {
      downloaded = true;
      await step(500);
      await hop([240, 66], [240, 118], 900, 'var(--violet)');
      bar.style.transition = 'width 1.1s cubic-bezier(.4,0,.2,1)';
      bar.setAttribute('width', 464);
      await step(1200);
      bar.classList.add('done');
      stamp.classList.remove('hidden');
      await step(900);
    }

    const request = requests[index++ % requests.length];
    light('page');
    flash(req, request.method);
    show(req, true);
    await step(500);
    await hop([110, 232], [110, 266], 420, '#fff');
    light('sw');
    await step(380);
    await hop([110, 324], [110, 380], 440, 'var(--pink)');
    light('app');
    await step(300);
    await hop([184, 438], [184, 464], 300, '#fff');
    light('db');
    popText.textContent = request.query;
    show(pop, true);
    await step(800);
    await hop([184, 464], [184, 438], 300, 'var(--yellow)');
    light('app');
    await step(260);
    await hop([260, 380], [260, 326], 440, 'var(--green)');
    light('sw');
    await step(320);
    await hop([260, 266], [260, 234], 420, 'var(--green)');
    light('page');
    flash(res, request.status);
    show(res, true);
    await step(1500);
    show(req, false);
    show(res, false);
    show(pop, false);
    light(null);
    await step(700);
  });
}

// ---------------------------------------------------------------------------------------------
// The live demo's log: the commands type, and the boot steps and requests come in as they would.
function bootLog() {
  const pre = document.querySelector('[data-boot]');
  if (!pre || reducedMotion) return;
  const html = pre.innerHTML;
  const lines = html.split('\n');
  const spinner = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
  // Keep the height, so the page below does not move while the log types.
  pre.style.minHeight = `${pre.offsetHeight}px`;

  whileVisible(pre, async (step) => {
    pre.innerHTML = '';
    const cursor = document.createElement('span');
    cursor.className = 'cursor';
    for (const line of lines) {
      const row = document.createElement('span');
      row.className = 'row';
      pre.append(row);
      const text = line.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&');
      if (text.startsWith('$ ')) {
        // A command: type it.
        row.innerHTML = '<span class="y">$</span> ';
        const typed = document.createElement('span');
        row.append(typed, cursor);
        for (const char of text.slice(2)) {
          typed.textContent += char;
          await step(26 + Math.random() * 30);
        }
        await step(450);
        row.innerHTML = line;
      } else if (/^\[\d\/5\]/.test(text)) {
        // A boot step: it works for a moment, then the next one starts.
        row.innerHTML = line;
        const busy = document.createElement('span');
        busy.className = 'busy';
        row.append(busy);
        const download = text.includes('download');
        const ticks = download ? 16 : 6;
        for (let i = 0; i <= ticks; i++) {
          busy.textContent = download ? `  ${spinner[i % spinner.length]} ${Math.round((i / ticks) * 7 * 10) / 10} MB` : `  ${spinner[i % spinner.length]}`;
          await step(70);
        }
        busy.remove();
      } else {
        row.innerHTML = line;
        if (/^(GET|POST)/.test(text)) row.classList.add('arrive');
        await step(text.trim() === '' ? 120 : 260);
      }
      row.append('\n');
    }
    pre.append(cursor);
    await step(6000);
  }, 0.4);
}

// ---------------------------------------------------------------------------------------------
// The two lanes of the architecture: each stage lights up in turn, first the build, then the run.
function lanes() {
  const lanes = [...document.querySelectorAll('.lane')];
  if (!lanes.length || reducedMotion) return;
  const container = lanes[0].parentElement;
  whileVisible(container, async (step) => {
    for (const lane of lanes) lane.querySelectorAll('.node').forEach((node) => node.classList.remove('on', 'done', 'sent'));
    await step(400);
    for (const lane of lanes) {
      lane.classList.add('running');
      const nodes = [...lane.querySelectorAll('.node')];
      for (const [i, node] of nodes.entries()) {
        nodes[i - 1]?.classList.replace('on', 'done');
        nodes[i - 1]?.classList.add('sent');
        node.classList.add('on');
        await step(1300);
      }
      nodes.at(-1).classList.replace('on', 'done');
      lane.classList.remove('running');
      await step(500);
    }
    await step(2600);
  }, 0.2);
}

// ---------------------------------------------------------------------------------------------
// The docs: the link of the article in view is marked.
function docsSpy() {
  const links = [...document.querySelectorAll('.toc a')];
  const articles = links.map((link) => document.querySelector(link.getAttribute('href'))).filter(Boolean);
  if (!articles.length) return;
  const update = () => {
    let current = articles[0];
    for (const article of articles) if (article.getBoundingClientRect().top < innerHeight * 0.35) current = article;
    links.forEach((link) => link.classList.toggle('active', link.getAttribute('href') === `#${current.id}`));
  };
  addEventListener('scroll', update, { passive: true });
  update();
}

// ---------------------------------------------------------------------------------------------
// "One request": an isometric scene of the visitor's browser. The static host sends the app once.
// Then the page, the service worker, the app in its Web Worker and SQLite pass one request along.
const S = 44;
const COS = Math.cos(Math.PI / 6);
const project = (x, y, z = 0) => [(x - y) * COS * S, (x + y) * 0.5 * S - z * S];
const pts = (points) => points.map(([x, y, z]) => project(x, y, z).join(',')).join(' ');

/** A group whose local x/y in pixels lie on a face of the grid: 'left' is a face y = const, 'right' a face x = const, 'top' a face z = const. */
function face(parent, kind, [x, y, z]) {
  const [ox, oy] = project(x, y, z);
  const matrix = { left: [COS, 0.5, 0, 1], right: [COS, -0.5, 0, 1], top: [COS, 0.5, -COS, 0.5] }[kind];
  return el('g', { transform: `matrix(${matrix.join(' ')} ${ox} ${oy})` }, parent);
}

function box(parent, [x0, y0, z0], [x1, y1, z1], colors, className = '') {
  const group = el('g', { class: `iso-box ${className}` }, parent);
  el('polygon', { points: pts([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]]), fill: colors.left }, group);
  el('polygon', { points: pts([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]]), fill: colors.right }, group);
  el('polygon', { points: pts([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]), fill: colors.top }, group);
  return group;
}

function cylinder(parent, [cx, cy], radius, z0, z1, colors) {
  const group = el('g', { class: 'iso-box' }, parent);
  const rx = radius * S * COS * Math.SQRT2;
  const ry = radius * S * 0.5 * Math.SQRT2;
  const [x, yBottom] = project(cx, cy, z0);
  const [, yTop] = project(cx, cy, z1);
  el('path', { d: `M ${x - rx} ${yTop} L ${x - rx} ${yBottom} A ${rx} ${ry} 0 0 0 ${x + rx} ${yBottom} L ${x + rx} ${yTop} Z`, fill: colors.left }, group);
  el('ellipse', { cx: x, cy: yTop, rx, ry, fill: colors.top }, group);
  return group;
}

function sticker(parent, [x, y], text, fill = '#fff') {
  const group = el('g', { class: 'iso-sticker', transform: `translate(${x} ${y})` }, parent);
  const width = text.length * 8.2 + 22;
  el('rect', { x: -width / 2 + 4, y: -12, width, height: 26, fill: '#000' }, group);
  el('rect', { x: -width / 2, y: -16, width, height: 26, fill }, group);
  el('text', { x: 0, y: 2, 'text-anchor': 'middle' }, group, text);
  return group;
}

function routeLength(route) {
  let length = 0;
  for (let i = 1; i < route.length; i++) length += Math.hypot(route[i][0] - route[i - 1][0], route[i][1] - route[i - 1][1]);
  return length;
}

function pointOn(route, t) {
  let left = routeLength(route) * t;
  for (let i = 1; i < route.length; i++) {
    const [a, b] = [route[i - 1], route[i]];
    const segment = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (left <= segment || i === route.length - 1) {
      const f = segment === 0 ? 1 : Math.min(left / segment, 1);
      return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
    }
    left -= segment;
  }
  return route[route.length - 1];
}

class Jump extends Error {}

// Time to read the caption and the code, the trip of a message, and time to see what changed.
const READ = 1000;
const TRAVEL = 1100;
const SEE = 800;
const BETWEEN_STEPS = 600;

const VIOLET = { top: '#ddd4ff', left: '#8f78ef', right: '#b8a6ff' };
const PINK = { top: '#ffc2e2', left: '#e866aa', right: '#ff8fc8' };
const GREEN = { top: '#c7f8d2', left: '#5fd17b', right: '#8ff0a4' };
const YELLOW = { top: '#fff0a6', left: '#e6bd2e', right: '#ffde59' };
const BLACK = { top: '#333', left: '#000', right: '#111' };

function flow() {
  const root = document.querySelector('[data-flow]');
  if (!root) return;
  const svg = root.querySelector('svg');
  const caption = root.querySelector('[data-flow-caption]');
  const badge = root.querySelector('[data-flow-badge]');
  const pauseButton = root.querySelector('[data-flow-pause]');
  const stepButtons = [...root.querySelectorAll('[data-flow-step]')];
  const scroller = root.querySelector('.flow-scroll');

  // Ground: the visitor's browser, with the Web Worker in it, and the static host in a corner.
  const scene = el('g', {}, svg);
  box(scene, [-0.6, -0.6, -0.5], [10.6, 10.6, 0], { top: '#fffdf6', left: '#f0dca0', right: '#e3c97f' });
  const ground = face(scene, 'top', [-0.6, -0.6, 0]);
  for (let i = 1; i < 11.2; i++) {
    el('line', { x1: i * S, y1: 0, x2: i * S, y2: 11.2 * S, class: 'iso-grid' }, ground);
    el('line', { x1: 0, y1: i * S, x2: 11.2 * S, y2: i * S, class: 'iso-grid' }, ground);
  }
  const rect = (x0, y0, x1, y1, attrs) =>
    el('rect', { x: (x0 + 0.6) * S, y: (y0 + 0.6) * S, width: (x1 - x0) * S, height: (y1 - y0) * S, ...attrs }, ground);
  const groundText = (x, y, text) => el('text', { x: (x + 0.6) * S, y: (y + 0.6) * S, class: 'iso-ground-text' }, ground, text);
  rect(0.2, 2.5, 10.2, 10.2, { fill: '#7fd1ff22' });
  rect(0.2, 0.2, 8.0, 2.5, { fill: '#7fd1ff22' });
  rect(8.2, 0.2, 10.2, 2.3, { fill: '#8ff0a440' });
  rect(5.9, 2.5, 10.45, 9.2, { fill: '#b8a6ff1f', class: 'iso-zone' });
  groundText(0.35, 9.95, "VISITOR'S BROWSER");
  groundText(6.05, 9.0, 'WEB WORKER');
  groundText(8.3, 2.1, 'STATIC HOST');

  // Wires. Each ends in front of a face that you can see, so a message never passes behind a block.
  const z = 0.02;
  const routes = {
    hostApp: [[9.4, 1.7, z], [9.4, 3.5, z], [8.7, 3.5, z]],
    pageSw: [[2.45, 7.2, z], [4.5, 7.2, z], [4.5, 6.7, z]],
    swApp: [[5.7, 5.6, z], [6.9, 5.6, z], [6.9, 4.9, z]],
    appDb: [[8.7, 4.3, z], [10.3, 4.3, z], [10.3, 7.6, z]],
  };
  const wires = {};
  for (const [name, route] of Object.entries(routes)) {
    el('polyline', { points: pts(route), class: 'iso-track' }, scene);
    wires[name] = el('polyline', { points: pts(route), class: 'iso-wire' }, scene);
  }

  const actors = {};
  const group = (actor) => (actors[actor] = el('g', { class: 'iso-actor', 'data-actor': actor }, scene));

  // The static host: GitHub Pages, S3 or any CDN. It sends the files, once.
  const host = group('host');
  box(host, [8.6, 0.3, 0], [10.0, 1.6, 1.3], GREEN);
  const hostSide = face(host, 'left', [8.6, 1.6, 1.3]);
  for (let i = 0; i < 3; i++) el('rect', { x: 8, y: 10 + i * 15, width: 1.4 * S - 16, height: 9, class: 'iso-slot' }, hostSide);
  const [hostX, hostY] = project(9.3, 0.95, 1.3);
  sticker(host, [hostX, hostY - 34], 'static host', '#8ff0a4');

  // The service worker: the network of the app's page.
  const sw = group('sw');
  box(sw, [3.4, 4.4, 0], [5.6, 6.6, 2.1], PINK);
  const swSide = face(sw, 'right', [5.6, 6.6, 2.1]);
  el('text', { x: 10, y: 28, class: 'iso-face-text' }, swSide, 'sw.js');
  el('text', { x: 10, y: 45, class: 'iso-face-small' }, swSide, 'the network');
  const swFront = face(sw, 'left', [3.4, 6.6, 2.1]);
  el('text', { x: 10, y: 28, class: 'iso-face-small' }, swFront, 'cookies');
  const jar = el('text', { x: 10, y: 54, class: 'iso-face-big' }, swFront, '0');
  const [swX, swY] = project(4.5, 5.5, 2.1);
  sticker(sw, [swX, swY - 34], 'service worker', '#ff8fc8');

  // The page: a monitor. Its screen shows the iframe with the app.
  const page = group('page');
  box(page, [1.5, 7.3, 0], [2.4, 8.2, 0.12], BLACK);
  box(page, [1.8, 7.6, 0.12], [2.1, 7.9, 0.55], BLACK);
  box(page, [1.75, 5.55, 0.55], [2.15, 9.95, 3.05], { top: '#333', left: '#000', right: '#111' });
  const W = 4.1 * S;
  const screen = face(page, 'right', [2.15, 9.85, 2.9]);
  el('rect', { x: 0, y: 0, width: W, height: 2.2 * S, fill: '#fff' }, screen);
  el('rect', { x: 0, y: 0, width: W, height: 15, fill: '#b8a6ff' }, screen);
  el('text', { x: 6, y: 11, class: 'iso-screen-url' }, screen, 'your-site.com/demo/');
  const screenBoot = el('g', {}, screen);
  const bootText = el('text', { x: 10, y: 40, class: 'iso-screen-pill' }, screenBoot, '');
  el('rect', { x: 10, y: 50, width: W - 20, height: 14, fill: '#fff', stroke: '#000', 'stroke-width': 2 }, screenBoot);
  const bootBar = el('rect', { x: 11, y: 51, width: 0, height: 12, fill: '#b8a6ff', class: 'iso-grow' }, screenBoot);
  const screenApp = el('g', {}, screen);
  el('text', { x: 10, y: 36, class: 'iso-screen-title' }, screenApp, 'Guestbook');
  const entries = [];
  for (let i = 0; i < 4; i++) {
    entries.push(el('rect', { x: 10, y: 46 + i * 12, width: [120, 96, 132, 84][i], height: 7, fill: i === 3 ? '#8ff0a4' : '#0000002a' }, screenApp));
  }

  // The app: your Laravel Rust app as app.wasm, in a Web Worker. Lights blink while it works.
  const app = group('app');
  box(app, [6.4, 2.6, 0], [8.6, 4.8, 2.8], VIOLET);
  const rack = face(app, 'left', [6.4, 4.8, 2.8]);
  const leds = [];
  for (let i = 0; i < 4; i++) {
    el('rect', { x: 10, y: 16 + i * 26, width: 2.2 * S - 20, height: 14, class: 'iso-slot' }, rack);
    leds.push(el('circle', { cx: 2.2 * S - 22, cy: 23 + i * 26, r: 3, class: 'iso-led' }, rack));
    leds.push(el('circle', { cx: 2.2 * S - 32, cy: 23 + i * 26, r: 3, class: 'iso-led' }, rack));
  }
  const appSide = face(app, 'right', [8.6, 4.8, 2.8]);
  el('text', { x: 10, y: 30, class: 'iso-face-text' }, appSide, 'app.wasm');
  const appStatus = el('text', { x: 10, y: 48, class: 'iso-face-small' }, appSide, 'not loaded');
  const [appX, appY] = project(7.5, 3.7, 2.8);
  sticker(app, [appX, appY - 38], 'your app', '#b8a6ff');

  // SQLite: a file in the sandbox. Its label says what it holds.
  const db = group('db');
  for (const [z0, z1] of [[0, 0.5], [0.55, 1.05], [1.1, 1.6]]) cylinder(db, [9.4, 7.6], 0.9, z0, z1, YELLOW);
  const [dbX, dbY] = project(9.4, 7.6, 0);
  let dbLabel = null;
  const [cardX, cardY] = project(9.4, 7.6, 1.6);

  const overlay = el('g', {}, svg);
  const anchors = {
    host: [hostX, hostY - 10],
    sw: [swX, swY - 10],
    page: project(1.95, 7.75, 3.05),
    app: [appX, appY - 10],
    db: [cardX, cardY - 28],
  };
  const tints = { host: '#8ff0a4', sw: '#ff8fc8', page: '#ffde59', app: '#b8a6ff', db: '#ffde59' };

  function spotlight(focus) {
    for (const [name, node] of Object.entries(actors)) node.classList.toggle('dim', !focus.includes(name));
  }

  let bubbleNode = null;
  function bubble(actor, who, code) {
    bubbleNode?.remove();
    const [x, y] = anchors[actor];
    const width = Math.max(code.length * 8.5, who.length * 7) + 28;
    const node = el('g', { class: 'iso-bubble', transform: `translate(${x} ${y})` }, overlay);
    const left = Math.min(Math.max(-width / 2, -430 - x), 430 - x - width);
    el('rect', { x: left + 5, y: -71, width, height: 56, fill: '#000' }, node);
    el('rect', { x: left, y: -76, width, height: 56, fill: '#fff', stroke: '#000', 'stroke-width': 3 }, node);
    el('rect', { x: left + 1.5, y: -74.5, width: width - 3, height: 20, fill: tints[actor] }, node);
    el('polygon', { points: '-9,-21.5 9,-21.5 0,-4', fill: '#fff', stroke: '#000', 'stroke-width': 3, 'stroke-linejoin': 'round' }, node);
    el('rect', { x: -7, y: -24, width: 14, height: 5, fill: '#fff' }, node);
    el('text', { x: left + 12, y: -60, class: 'iso-bubble-who' }, node, who);
    el('text', { x: left + 12, y: -33, class: 'iso-bubble-code' }, node, code);
    bubbleNode = node;
  }

  function setDb(tableCount, rowCount, animate = true) {
    dbLabel?.remove();
    const text = tableCount === null ? 'SQLite · empty' : `SQLite · ${tableCount} tables · ${rowCount} rows`;
    dbLabel = sticker(db, [dbX, dbY + 46], text, '#ffde59');
    if (animate) dbLabel.classList.add('bump');
  }
  /** The screen shows a boot step with a bar, or the app's page with its entries. */
  function setScreen(view, text = '', progress = 0, entryCount = 3) {
    screenBoot.style.display = view === 'boot' ? '' : 'none';
    screenApp.style.display = view === 'app' ? '' : 'none';
    bootText.textContent = text;
    bootBar.setAttribute('width', String((W - 22) * progress));
    entries.forEach((entry, i) => (entry.style.display = i < entryCount ? '' : 'none'));
  }
  function setApp(running, text) {
    leds.forEach((led) => led.classList.toggle('blink', running));
    leds.forEach((led) => led.classList.toggle('on', text !== 'not loaded'));
    appStatus.textContent = text;
  }
  const setHost = (off) => actors.host.classList.toggle('offline', off);

  const steps = [
    {
      name: 'Load',
      preset() {
        setScreen('boot', 'starting', 0);
        setApp(false, 'not loaded');
        setDb(null, null, false);
        setHost(false);
        jar.textContent = '0';
      },
      actions: [
        {
          caption: 'The visitor opens your page. It installs the service worker, which becomes the network of the app.',
          focus: ['page', 'sw'],
          bubble: ['page', 'Your page runs', 'serviceWorker.register()'],
          send: [{ wire: 'pageSw', label: 'install', color: '#ff8fc8', back: true }],
          after: () => setScreen('boot', '[1/5] download', 0.1),
        },
        {
          caption: 'The runtime downloads your app from the static host, once. The browser keeps it in its cache.',
          focus: ['host', 'app'],
          bubble: ['app', 'Wasmer runtime', 'fetch("bundle/app.wasm")'],
          send: [{ wire: 'hostApp', label: 'app.wasm · 7 MB', color: '#b8a6ff', ms: 1500 }],
          after: () => {
            setApp(false, 'loaded');
            setScreen('boot', '[2/5] runtime', 0.4);
          },
        },
        {
          caption: 'From now on, no server takes part. The static host could go offline.',
          focus: ['host'],
          bubble: ['host', 'Static host', 'not needed any more'],
          before: () => setHost(true),
        },
      ],
    },
    {
      name: 'Boot',
      preset() {
        setScreen('boot', '[2/5] runtime', 0.4);
        setApp(false, 'loaded');
        setDb(null, null, false);
        setHost(true);
        jar.textContent = '0';
      },
      actions: [
        {
          caption: 'Your setup commands run first, with your .env values. migrate creates the tables in SQLite.',
          focus: ['app', 'db'],
          bubble: ['app', 'app.wasm runs', 'migrate --force'],
          before: () => setApp(true, 'setting up'),
          send: [{ wire: 'appDb', label: 'CREATE TABLE', color: '#ffde59' }],
          after: () => {
            setDb(4, 0);
            setScreen('boot', '[3/5] migrate', 0.6);
          },
        },
        {
          caption: 'db:seed adds the first rows.',
          focus: ['app', 'db'],
          bubble: ['app', 'app.wasm runs', 'db:seed --force'],
          send: [{ wire: 'appDb', label: 'INSERT × 3', color: '#ffde59' }],
          after: () => {
            setDb(4, 3);
            setScreen('boot', '[4/5] db:seed', 0.8);
          },
        },
        {
          caption: "Then the app's HTTP server starts on port 8000, inside the sandbox. It waits for requests.",
          focus: ['app'],
          bubble: ['app', 'app.wasm runs', 'serve · 0.0.0.0:8000'],
          before: () => setApp(false, 'listening :8000'),
          after: () => setScreen('boot', '[5/5] serve', 1),
        },
      ],
    },
    {
      name: 'Request',
      preset() {
        setScreen('boot', '[5/5] serve', 1);
        setApp(false, 'listening :8000');
        setDb(4, 3, false);
        setHost(true);
        jar.textContent = '0';
      },
      actions: [
        {
          caption: 'The iframe asks for a page, as a normal browser request.',
          focus: ['page', 'sw'],
          bubble: ['page', 'The iframe', 'GET /guestbook'],
          send: [{ wire: 'pageSw', label: 'GET /guestbook', color: '#fff' }],
        },
        {
          caption: "The service worker takes it. It adds the app's cookies and X-Forwarded-Host, and sends it to port 8000.",
          focus: ['sw', 'app'],
          bubble: ['sw', 'Service worker', '+ Cookie, X-Forwarded-Host'],
          send: [{ wire: 'swApp', label: 'GET /guestbook', color: '#ff8fc8' }],
        },
        {
          caption: 'Your app handles it as on a server: router, middleware, handler, and a SQLite query.',
          focus: ['app', 'db'],
          bubble: ['app', 'app.wasm runs', 'Entry::query().get()'],
          before: () => setApp(true, 'GET /guestbook'),
          send: [
            { wire: 'appDb', label: 'SELECT', color: '#fff' },
            { wire: 'appDb', label: '3 rows', color: '#ffde59', back: true },
          ],
        },
      ],
    },
    {
      name: 'Response',
      preset() {
        setScreen('boot', '[5/5] serve', 1);
        setApp(true, 'GET /guestbook');
        setDb(4, 3, false);
        setHost(true);
        jar.textContent = '0';
      },
      actions: [
        {
          caption: 'The app answers with HTML and a session cookie.',
          focus: ['app', 'sw'],
          bubble: ['app', 'app.wasm answers', '200 · Set-Cookie: session'],
          send: [{ wire: 'swApp', label: '200 · Set-Cookie', color: '#8ff0a4', back: true }],
          after: () => setApp(false, 'listening :8000'),
        },
        {
          caption: 'Browsers ignore Set-Cookie from a service worker. So the worker keeps the cookie in its own jar.',
          focus: ['sw'],
          bubble: ['sw', 'Service worker', 'jar.set("session", …)'],
          after: () => {
            jar.textContent = '1';
          },
        },
        {
          caption: 'It answers the iframe. The page shows the guestbook, from your app and your database.',
          focus: ['sw', 'page'],
          send: [{ wire: 'pageSw', label: '200 · text/html', color: '#8ff0a4', back: true }],
          after: () => setScreen('app'),
          hold: 2400,
        },
      ],
    },
  ];

  let run = 0;
  let paused = false;
  let visible = false;

  async function hold(ms, current) {
    let left = ms;
    while (left > 0) {
      await wait(50);
      if (current !== run) throw new Jump();
      if (visible && !paused) left -= 50;
    }
  }

  // On a narrow screen the scene scrolls sideways: keep the bubble and the message in view.
  let bubbleX = null;
  function follow(route) {
    const x = project(...pointOn(route, 0.5))[0];
    centerOn(bubbleX === null ? x : (x + bubbleX) / 2);
  }
  function centerOn(x) {
    if (scroller.scrollWidth <= scroller.clientWidth + 1) return;
    const viewBox = svg.viewBox.baseVal;
    const px = ((x - viewBox.x) / viewBox.width) * svg.getBoundingClientRect().width;
    scroller.scrollTo({ left: px - scroller.clientWidth / 2, behavior: 'smooth' });
  }

  async function send(message, current) {
    const route = message.back ? [...routes[message.wire]].reverse() : routes[message.wire];
    follow(route);
    wires[message.wire].classList.add('active');
    const node = el('g', { class: 'iso-packet' }, overlay);
    const cube = el('g', {}, node);
    box(cube, [-0.24, -0.24, 0], [0.24, 0.24, 0.48], { top: message.color, left: message.color, right: message.color });
    el('polygon', { points: pts([[-0.24, 0.24, 0], [0.24, 0.24, 0], [0.24, 0.24, 0.48], [-0.24, 0.24, 0.48]]), fill: '#000', 'fill-opacity': 0.25 }, cube);
    el('polygon', { points: pts([[0.24, -0.24, 0], [0.24, 0.24, 0], [0.24, 0.24, 0.48], [0.24, -0.24, 0.48]]), fill: '#000', 'fill-opacity': 0.1 }, cube);
    sticker(node, [0, -48], message.label, message.color);
    const duration = message.ms ?? TRAVEL;
    let elapsed = 0;
    let last = performance.now();
    try {
      await new Promise((resolve, reject) => {
        const frame = (now) => {
          if (current !== run) return reject(new Jump());
          if (visible && !paused) elapsed += now - last;
          last = now;
          const t = Math.min(elapsed / duration, 1);
          const [x, y] = project(...pointOn(route, ease(t)));
          node.setAttribute('transform', `translate(${x} ${y})`);
          if (t < 1) requestAnimationFrame(frame);
          else resolve();
        };
        requestAnimationFrame(frame);
      });
    } finally {
      node.remove();
      wires[message.wire].classList.remove('active');
    }
  }

  function say(stepIndex, text) {
    badge.textContent = `Step ${stepIndex + 1} of ${steps.length} · ${steps[stepIndex].name}`;
    stepButtons.forEach((button, i) => button.setAttribute('aria-current', String(i === stepIndex)));
    caption.classList.remove('in');
    void caption.offsetWidth;
    caption.textContent = text;
    caption.classList.add('in');
  }

  async function act(stepIndex, action, current) {
    say(stepIndex, action.caption);
    spotlight(action.focus);
    if (action.bubble) {
      bubble(...action.bubble);
      bubbleX = anchors[action.bubble[0]][0];
      centerOn(bubbleX);
    } else {
      bubbleNode?.remove();
      bubbleNode = null;
      bubbleX = null;
    }
    action.before?.();
    await hold(action.send ? READ : READ + 300, current);
    for (const message of action.send ?? []) await send(message, current);
    action.after?.();
    await hold(action.hold ?? SEE, current);
  }

  async function play(from) {
    const current = ++run;
    overlay.replaceChildren();
    bubbleNode = null;
    try {
      for (let index = from; ; index = (index + 1) % steps.length) {
        steps[index].preset();
        for (const action of steps[index].actions) await act(index, action, current);
        await hold(BETWEEN_STEPS, current);
      }
    } catch (error) {
      if (!(error instanceof Jump)) throw error;
    }
  }

  function still(index) {
    steps[index].preset();
    const action = steps[index].actions[0];
    say(index, action.caption);
    spotlight(action.focus);
    if (action.bubble) bubble(...action.bubble);
  }

  stepButtons.forEach((button, index) =>
    button.addEventListener('click', () => {
      if (reducedMotion) return still(index);
      paused = false;
      pauseButton.setAttribute('aria-pressed', 'false');
      root.classList.remove('paused');
      play(index);
    }),
  );
  pauseButton.addEventListener('click', () => {
    paused = !paused;
    pauseButton.setAttribute('aria-pressed', String(paused));
    root.classList.toggle('paused', paused);
  });

  if (reducedMotion) {
    pauseButton.hidden = true;
    still(2);
    return;
  }

  steps[0].preset();
  say(0, steps[0].actions[0].caption);
  let started = false;
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible && !started) {
      started = true;
      play(0);
    }
  }, { threshold: 0.35 }).observe(root);
}

shortCode();
reveal();
hero();
bootLog();
lanes();
flow();
docsSpy();
