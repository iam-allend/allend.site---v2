// "Bit": the site's mascot and the face of the AI chat.
//
// Bit lives in the viewport (position: fixed) with its home on top of the chat button, so
// scrolling never leaves it behind and it never has to drop back into view. It only steps off
// home onto floor space that has no content under it (checked with hit-testing), so it never
// covers text, images or controls. Movement is physical: anticipation before a hop, a ballistic
// arc, squash on landing, eased walking, and an inertial lean while the page scrolls.
// It reacts to the pointer, to what the visitor rests on, to page changes and to the chat.

import type { I18n } from '@/lib/i18n';
import { glyph, impact, steam } from './fx';
import { CONTENT_KINDS, LINES, routeKind } from './lines';
import { BIT_SVG, CHAT_EVENT, type ChatSignal } from './svg';

const STORE_KEY = 'mascot';
const GRAVITY = 2400; // px/s²
const WALK = 70; // px/s
const FEET = 0.9; // feet sit at 90% of the box height (legs end at y=57 of 64)
const SLEEP_AFTER = 45_000;
const SAY_GAP = 15_000; // minimum gap between unprompted lines
const DWELL_MS = 1600;
const MOODS = ['happy', 'calm', 'curious', 'surprised', 'annoyed', 'angry', 'sleepy', 'dizzy', 'squint'] as const;
type Mood = (typeof MOODS)[number];
type Perch = 'dock' | 'panel' | 'floor' | 'air';

/** Anything Bit must never stand on or in front of. */
const SOLID =
  'a,button,input,textarea,select,label,img,svg,video,canvas,picture,iframe,h1,h2,h3,h4,h5,h6,p,li,dt,dd,pre,code,figure,table,blockquote,.top,.chat,.chat-fab,.chat-hello,.cat-nav,[data-bit-avoid]';

const rand = (min: number, max: number) => min + Math.random() * (max - min);
const pick = <T,>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const now = () => performance.now();
const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max);
const text = (line: I18n) => (document.documentElement.lang === 'en' ? line.en : line.id);
const vw = () => document.documentElement.clientWidth;
const vh = () => innerHeight;
const narrow = () => vw() <= 560;
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const fabRect = () => document.querySelector('.chat-fab')?.getBoundingClientRect() ?? null;
const panelRect = () => document.querySelector('#chat-panel[data-open]')?.getBoundingClientRect() ?? null;

export const mascotStore = {
  enabled: () => { try { return localStorage.getItem(STORE_KEY) !== 'off'; } catch { return true; } },
  set: (on: boolean) => { try { localStorage.setItem(STORE_KEY, on ? 'on' : 'off'); } catch { /* ignore */ } },
};

class Bit {
  readonly el: HTMLDivElement;
  private flip: HTMLDivElement;
  private body: HTMLDivElement;
  private bubble: HTMLDivElement;
  size: number;
  private x = 0;
  private y = 0;
  private perch: Perch = 'dock';
  private mood: Mood = 'happy';
  private baseMood: Mood = 'happy';
  private token = 0; // bumped whenever the current motion is interrupted
  private busy = false;
  private held = false;
  private alive = true;
  private still = reducedMotion();
  private pokes: number[] = [];
  private lastInput = now();
  private lastSaid = -SAY_GAP;
  private roamUntil = 0;
  private walkAnim: Animation | null = null;
  private timers: { mood?: number; say?: number; zzz?: number; steam?: number } = {};
  private events = new AbortController();

  constructor() {
    this.el = document.createElement('div');
    this.el.className = 'bit mood-happy';
    this.el.innerHTML = `
      <div class="bit-say" role="status" aria-live="polite"></div>
      <div class="bit-flip"><span class="bit-shadow"></span><div class="bit-body">${BIT_SVG}</div></div>`;
    document.body.append(this.el);
    this.flip = this.el.querySelector('.bit-flip')!;
    this.body = this.el.querySelector('.bit-body')!;
    this.bubble = this.el.querySelector('.bit-say')!;
    this.size = this.el.offsetWidth;
  }

  /* ---------- geometry ---------- */

  private get floorY() { return vh() - this.size * FEET - 2; }

  /** Where Bit belongs right now: on the open chat panel (desktop) or on the chat button. */
  private home(): { x: number; y: number; perch: Perch } {
    const panel = panelRect();
    if (panel && !narrow()) return { x: panel.right - this.size - 28, y: panel.top - this.size * FEET, perch: 'panel' };
    const fab = fabRect();
    if (!fab) return { x: vw() - this.size - 16, y: this.floorY, perch: 'floor' };
    return { x: fab.left + fab.width / 2 - this.size / 2, y: fab.top - this.size * FEET + 2, perch: 'dock' };
  }

  /** True when nothing readable or clickable sits under the box. */
  private isFree(x: number, y: number) {
    const s = this.size;
    for (const fx of [0.2, 0.5, 0.8]) {
      for (const fy of [0.25, 0.6, 0.95]) {
        const px = x + s * fx;
        const py = y + s * fy;
        if (px < 0 || py < 0 || px > vw() || py > vh()) return false;
        const hit = document.elementsFromPoint(px, py).find((el) => !this.el.contains(el) && !el.classList.contains('fx'));
        if (!hit) continue;
        if (hit.closest(SOLID)) return false;
        if ([...hit.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim())) return false;
      }
    }
    return true;
  }

  /** Free stretch of floor to the left of the chat button, or null. */
  private freeFloor(): { min: number; max: number } | null {
    const fab = fabRect();
    if (!fab || narrow()) return null;
    const max = fab.left - this.size - 10;
    let min = max;
    while (min - 16 > 8 && max - min < 320 && this.isFree(min - 16, this.floorY)) min -= 16;
    if (!this.isFree(max, this.floorY) || max - min < this.size * 1.5) return null;
    return { min, max };
  }

  place(x: number, y: number) {
    this.x = x;
    this.y = y;
    this.el.style.transform = `translate(${x}px, ${y}px)`;
  }

  private setPerch(perch: Perch) {
    this.perch = perch;
    document.documentElement.dataset.bit = perch;
  }

  private face(dx: number) {
    if (Math.abs(dx) > 1) this.el.classList.toggle('left', dx < 0);
  }

  /* ---------- expression ---------- */

  private setMood(mood: Mood, ms?: number) {
    for (const m of MOODS) this.el.classList.remove(`mood-${m}`);
    this.el.classList.add(`mood-${mood}`);
    this.mood = mood;
    clearTimeout(this.timers.mood);
    if (ms) this.timers.mood = window.setTimeout(() => this.setMood(this.baseMood), ms);
  }

  private canSay() { return now() - this.lastSaid > SAY_GAP; }

  say(line: I18n, ms = 2600) {
    this.lastSaid = now();
    this.bubble.textContent = text(line);
    const width = this.bubble.offsetWidth;
    const left = this.x + this.size / 2 - width / 2;
    const shift = Math.max(8 - left, 0) - Math.max(left + width - (vw() - 8), 0);
    this.bubble.style.setProperty('--say-x', `${-width / 2 + shift}px`);
    this.bubble.style.setProperty('--tail-x', `${clamp(width / 2 - shift, 14, width - 14)}px`);
    this.bubble.classList.add('on');
    clearTimeout(this.timers.say);
    this.timers.say = window.setTimeout(() => this.bubble.classList.remove('on'), ms);
  }

  private hush() {
    clearTimeout(this.timers.say);
    this.bubble.classList.remove('on');
  }

  private async pose(name: string, ms: number) {
    this.el.classList.add(name);
    await sleep(ms);
    this.el.classList.remove(name);
  }

  private lookAt(clientX: number, clientY: number) {
    const dx = clientX - (this.x + this.size / 2);
    const dy = clientY - (this.y + this.size * 0.45);
    const dist = Math.hypot(dx, dy) || 1;
    const flip = this.el.classList.contains('left') ? -1 : 1;
    const reach = Math.min(dist / 60, 1) * 2.6;
    this.el.style.setProperty('--lx', `${((dx / dist) * reach * flip).toFixed(2)}px`);
    this.el.style.setProperty('--ly', `${((dy / dist) * reach * 0.8).toFixed(2)}px`);
    return { dx, dist };
  }

  /* ---------- motion ---------- */

  private stop() {
    this.token++;
    if (this.walkAnim) {
      const m = new DOMMatrix(getComputedStyle(this.el).transform);
      this.walkAnim.cancel();
      this.walkAnim = null;
      this.place(m.m41, m.m42);
    }
    this.el.classList.remove('walk', 'crouch');
  }

  private squash(strength: number) {
    const s = Math.min(strength, 1);
    this.body.animate([
      { transform: 'none' },
      { transform: `scale(${1 + 0.22 * s}, ${1 - 0.26 * s})` },
      { transform: `scale(${1 - 0.05 * s}, ${1 + 0.06 * s})` },
      { transform: 'none' },
    ], { duration: 380, easing: 'ease-out' });
  }

  /** Eased walk along the current surface. */
  private async walkTo(target: number) {
    const to = clamp(target, 8, vw() - this.size - 8);
    const from = this.x;
    if (Math.abs(to - from) < 4) return true;
    const token = this.token;
    this.face(to - from);
    if (this.still) { this.place(to, this.y); return true; }
    this.el.classList.add('walk');
    const anim = this.el.animate(
      [{ transform: `translate(${from}px, ${this.y}px)` }, { transform: `translate(${to}px, ${this.y}px)` }],
      { duration: (Math.abs(to - from) / WALK) * 1000 + 250, easing: 'cubic-bezier(.45,0,.55,1)' },
    );
    this.walkAnim = anim;
    try {
      await anim.finished;
    } catch {
      return false; // interrupted; stop() already placed us
    }
    this.walkAnim = null;
    this.el.classList.remove('walk');
    if (token !== this.token) return false;
    this.place(to, this.y);
    return true;
  }

  /** Crouch, then a ballistic hop that lands exactly on (tx, ty). */
  private async hop(tx: number, ty: number, lift = 36) {
    const token = ++this.token;
    this.face(tx - this.x);
    if (this.still) { this.place(tx, ty); return true; }

    this.el.classList.add('crouch');
    await sleep(140);
    this.el.classList.remove('crouch');
    if (token !== this.token || !this.alive) return false;

    const x0 = this.x;
    const y0 = this.y;
    const apex = Math.min(y0, ty) - lift;
    const vy0 = -Math.sqrt(2 * GRAVITY * (y0 - apex));
    const total = -vy0 / GRAVITY + Math.sqrt((2 * (ty - apex)) / GRAVITY);
    const vx = (tx - x0) / total;
    this.el.classList.add('air');
    this.setPerch('air');

    const start = now();
    await new Promise<void>((resolve) => {
      const step = () => {
        if (token !== this.token || !this.alive) return resolve();
        const t = Math.min((now() - start) / 1000, total);
        this.place(x0 + vx * t, y0 + vy0 * t + 0.5 * GRAVITY * t * t);
        this.body.style.rotate = `${clamp(vx / 40, -10, 10).toFixed(1)}deg`;
        if (t < total) requestAnimationFrame(step);
        else resolve();
      };
      requestAnimationFrame(step);
    });

    this.body.style.rotate = '';
    this.el.classList.remove('air');
    if (token !== this.token) return false;
    this.place(tx, ty);
    const speed = vy0 + GRAVITY * total;
    this.squash(speed / 1500);
    impact(tx + this.size / 2, ty + this.size * FEET, Math.min(speed / 2400, 0.4));
    return true;
  }

  /** Free fall after a throw: bounces off the viewport sides, lands on the floor. */
  private fall(vx: number, vy: number) {
    const token = ++this.token;
    this.el.classList.add('air');
    this.setPerch('air');
    let px = this.x;
    let py = this.y;
    let rot = 0;
    let bounced = false;
    let landing = 0;
    let last = now();

    return new Promise<number>((resolve) => {
      const step = () => {
        if (token !== this.token || !this.alive) return resolve(0);
        const t = now();
        const dt = Math.min((t - last) / 1000, 0.04);
        last = t;
        vy += GRAVITY * dt;
        px += vx * dt;
        py = Math.max(py + vy * dt, -this.size); // the ceiling is the top of the viewport
        rot += vx * dt * 0.8;

        const maxX = vw() - this.size - 8;
        if (px < 8 || px > maxX) {
          px = clamp(px, 8, maxX);
          vx = -vx * 0.45;
        }
        const floor = this.floorY;
        if (py >= floor && vy > 0) {
          py = floor;
          landing ||= vy;
          impact(px + this.size / 2, py + this.size * FEET, bounced ? vy / 2600 : vy / 1700);
          this.squash(vy / 1500);
          if (!bounced && vy > 900) {
            bounced = true;
            vy = -vy * 0.26;
            vx *= 0.5;
          } else {
            this.place(px, py);
            this.body.style.rotate = '';
            this.el.classList.remove('air');
            this.setPerch('floor');
            return resolve(landing);
          }
        }
        this.place(px, py);
        this.body.style.rotate = `${(rot % 360).toFixed(1)}deg`;
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
  }

  /** Back to the chat button (or the open panel), walking first if on the floor. */
  private async goHome() {
    const target = this.home();
    if (this.perch === 'floor' && target.perch !== 'floor') {
      if (!(await this.walkTo(Math.min(target.x - this.size * 0.6, this.x + 400)))) return;
    }
    const fresh = this.home();
    if (await this.hop(fresh.x, fresh.y, fresh.perch === 'panel' ? 50 : 30)) this.setPerch(fresh.perch);
  }

  /* ---------- scenes ---------- */

  async enter() {
    this.stop();
    this.busy = true;
    const home = this.home();
    // Pops out from behind the chat button.
    this.place(home.x, home.y + this.size * 0.6);
    this.el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200 });
    if (await this.hop(home.x, home.y, 26)) this.setPerch(home.perch);
    if (!this.alive) return;
    this.setMood('happy');
    await this.pose('wave', 1400);
    this.busy = false;
  }

  /** Client-side navigation: a small hop in place and a word about the new page. */
  async navigated(path: string) {
    if (this.busy || this.held) return;
    this.busy = true;
    try {
      if (this.perch !== 'dock' && this.perch !== 'panel') await this.goHome();
      else await this.hop(this.x, this.y, 18);
      const kind = routeKind(path);
      if (kind && this.mood !== 'sleepy') {
        this.setMood('happy');
        this.say(pick(LINES.route[kind]), 2400);
      }
    } finally {
      this.busy = false;
    }
  }

  private async afterLanding(speed: number) {
    if (speed > 1700) {
      this.setMood('dizzy');
      this.say(pick(LINES.landed));
      await sleep(2000);
      this.setMood(this.baseMood);
    } else if (speed > 0) {
      this.setMood('happy');
    }
  }

  private async rage() {
    this.stop();
    this.busy = true;
    this.baseMood = 'angry';
    this.setMood('angry');
    glyph(this.x + this.size * 0.7, this.y - 6, '!', 'fx-bang');
    this.say(pick(LINES.angry), 2400);
    this.timers.steam = window.setInterval(() => steam(this.x + this.size / 2 - 5, this.y + 2), 220);
    await this.hop(this.x, this.y, 14);
    await this.hop(this.x, this.y, 14);
    this.face(this.el.classList.contains('left') ? 1 : -1); // turns its back
    await sleep(3600);
    clearInterval(this.timers.steam);
    if (!this.alive) return;
    this.baseMood = 'happy';
    this.pokes = [];
    this.setMood('calm');
    this.say(pick(LINES.forgive));
    await sleep(1500);
    this.setMood('happy');
    this.busy = false;
  }

  private async poke() {
    const t = now();
    this.pokes = this.pokes.filter((p) => t - p < 5000);
    this.pokes.push(t);
    const n = this.pokes.length;

    if (this.mood === 'sleepy') return this.wake(true);
    if (this.baseMood === 'angry') return steam(this.x + this.size / 2 - 5, this.y);
    if (n >= 5) return this.rage();
    if (n >= 3) {
      this.setMood('annoyed', 2600);
      this.say(pick(LINES.annoyed));
      this.squash(0.4);
      return;
    }
    if (this.busy) return;
    this.busy = true;
    this.setMood('happy');
    this.say(pick(LINES.poke), 1800);
    await this.hop(this.x, this.y, 22);
    this.busy = false;
  }

  private wake(startled: boolean) {
    this.baseMood = 'happy';
    clearInterval(this.timers.zzz);
    if (!startled) return this.setMood('calm', 1200);
    this.setMood('surprised', 1400);
    glyph(this.x + this.size * 0.7, this.y - 4, '!', 'fx-bang');
    this.say(pick(LINES.wake));
  }

  private fallAsleep() {
    this.stop();
    this.baseMood = 'sleepy';
    this.setMood('sleepy');
    clearInterval(this.timers.zzz);
    this.timers.zzz = window.setInterval(() => {
      if (this.mood === 'sleepy') glyph(this.x + this.size * 0.62, this.y + 4, 'z');
    }, 1400);
  }

  private async lookAround() {
    this.face(-1); await sleep(rand(600, 1100));
    this.face(1); await sleep(rand(500, 900));
  }

  private async idle() {
    const roll = Math.random();

    if (this.perch === 'floor') {
      // Content scrolled underneath, or done exploring: go home.
      if (now() > this.roamUntil || !this.isFree(this.x, this.y)) return this.goHome();
      const range = this.freeFloor();
      if (!range) return this.goHome();
      if (roll < 0.55) await this.walkTo(rand(range.min, range.max));
      else await this.lookAround();
      return;
    }

    if (this.perch === 'panel') {
      if (roll < 0.4) await this.lookAround();
      return;
    }

    // On the chat button.
    if (roll < 0.22) {
      const range = this.freeFloor();
      if (range) {
        if (await this.hop(range.max - rand(0, Math.min(60, range.max - range.min)), this.floorY, 30)) {
          this.setPerch('floor');
          this.roamUntil = now() + rand(8000, 20000);
        }
        return;
      }
    }
    if (roll < 0.45) await this.lookAround();
    else if (roll < 0.58) await this.pose('stretch', 1200);
    else if (roll < 0.66) await this.pose('wave', 1200);
    else if (roll < 0.86 && this.canSay()) {
      this.setMood('curious', 2600);
      this.say(pick(LINES.thoughts), 3000);
    }
  }

  async live() {
    while (this.alive) {
      await sleep(rand(3500, 8000));
      if (!this.alive || this.held || this.busy || document.hidden || this.perch === 'air') continue;
      if (this.mood === 'sleepy') continue;
      if (now() - this.lastInput > SLEEP_AFTER && this.perch === 'dock') { this.fallAsleep(); continue; }
      this.busy = true;
      try { await this.idle(); } finally { this.busy = false; }
    }
  }

  /* ---------- chat ---------- */

  private async chat(signal: ChatSignal) {
    this.lastInput = now();
    if (this.mood === 'sleepy') this.wake(false);
    this.el.classList.toggle('think', signal === 'thinking');

    switch (signal) {
      case 'greet':
        this.hush(); // the chat shows its own greeting bubble
        this.setMood('happy');
        await this.pose('wave', 1600);
        break;
      case 'open':
        this.hush();
        if (narrow()) { this.el.classList.add('gone'); break; }
        this.stop();
        this.busy = true;
        // The panel is lazy-loaded on first open: wait for it, then for its grow transition.
        for (let i = 0; i < 30 && !panelRect(); i++) await sleep(50);
        await sleep(220);
        await this.goHome();
        this.setMood('happy');
        this.busy = false;
        break;
      case 'close':
        this.el.classList.remove('gone', 'think');
        this.stop();
        this.busy = true;
        await sleep(120);
        await this.goHome();
        this.busy = false;
        break;
      case 'typing': {
        const input = document.querySelector('.chat-form textarea')?.getBoundingClientRect();
        if (input) this.lookAt(input.left + input.width / 2, input.top);
        break;
      }
      case 'thinking':
        this.setMood('curious');
        break;
      case 'replied':
        this.setMood('happy');
        this.squash(0.3);
        break;
      case 'error':
        this.setMood('squint', 2400);
        break;
      case 'blocked':
        this.setMood('annoyed', 3000);
        break;
    }
  }

  /* ---------- input ---------- */

  bind() {
    const signal = this.events.signal;
    let candidate: { x: number; y: number } | null = null;
    let samples: { x: number; y: number; t: number }[] = [];

    this.body.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      candidate = { x: e.clientX, y: e.clientY };
      this.body.setPointerCapture(e.pointerId);
    }, { signal });

    this.body.addEventListener('pointermove', (e) => {
      if (!candidate || this.still) return;
      if (!this.held && Math.hypot(e.clientX - candidate.x, e.clientY - candidate.y) > 6) {
        this.stop();
        clearInterval(this.timers.zzz);
        this.baseMood = 'happy';
        this.held = true;
        this.busy = true;
        this.el.classList.add('held', 'air');
        this.setPerch('air');
        this.setMood('surprised');
        this.say(pick(LINES.held), 2000);
      }
      if (this.held) {
        this.place(e.clientX - this.size / 2, e.clientY - this.size * 0.25);
        samples.push({ x: e.clientX, y: e.clientY, t: now() });
        samples = samples.filter((s) => now() - s.t < 90);
      }
    }, { signal });

    const release = async () => {
      if (!candidate) return;
      candidate = null;
      if (!this.held) return this.poke();
      this.held = false;
      this.el.classList.remove('held');
      const first = samples[0];
      const last = samples[samples.length - 1];
      samples = [];
      const dt = first && last ? (last.t - first.t) / 1000 : 0;
      const vx = dt > 0.01 ? clamp((last.x - first.x) / dt, -1800, 1800) : 0;
      const vy = dt > 0.01 ? clamp((last.y - first.y) / dt, -1800, 1400) : 0;
      const speed = await this.fall(vx, vy);
      await this.afterLanding(speed);
      await sleep(600);
      await this.goHome();
      this.busy = false;
      this.lastInput = now();
    };
    this.body.addEventListener('pointerup', release, { signal });
    this.body.addEventListener('pointercancel', release, { signal });

    // Eyes follow the pointer; waking only when it comes close.
    addEventListener('pointermove', (e) => {
      this.lastInput = now();
      const { dx, dist } = this.lookAt(e.clientX, e.clientY);
      if (this.mood === 'sleepy') {
        if (dist < 160) this.wake(true);
        return;
      }
      if (this.mood === 'dizzy') return;
      if (dist < 150 && !this.busy && !this.held && this.mood !== 'angry') this.face(dx);
    }, { passive: true, signal });

    // Resting on something: Bit glances at it and, now and then, comments.
    let dwell = 0;
    addEventListener('pointerover', (e) => {
      clearTimeout(dwell);
      const target = e.target as Element | null;
      if (!target || this.el.contains(target) || target.closest('.chat, .chat-fab, .chat-hello')) return;
      for (const [selector, kind] of CONTENT_KINDS) {
        const el = target.closest(selector);
        if (!el) continue;
        dwell = window.setTimeout(() => {
          if (this.busy || this.held || this.mood === 'sleepy' || this.baseMood === 'angry' || !this.canSay()) return;
          const r = el.getBoundingClientRect();
          this.lookAt(r.left + r.width / 2, r.top + r.height / 2);
          this.face(r.left + r.width / 2 - (this.x + this.size / 2));
          this.setMood('curious', 2200);
          this.say(pick(LINES.content[kind]), 2400);
        }, DWELL_MS);
        return;
      }
    }, { passive: true, signal });

    addEventListener('keydown', () => { this.lastInput = now(); }, { signal });

    // Scrolling: Bit leans against the motion like a passenger, braces on fast flicks.
    let lastY = scrollY;
    let lastT = now();
    let lean = 0;
    let target = 0;
    let raf = 0;
    let settle = 0;
    const spring = () => {
      lean += (target - lean) * 0.18;
      target *= 0.86;
      this.flip.style.rotate = `${lean.toFixed(2)}deg`;
      if (Math.abs(lean) > 0.1 || Math.abs(target) > 0.1) raf = requestAnimationFrame(spring);
      else { this.flip.style.rotate = ''; raf = 0; }
    };
    addEventListener('scroll', () => {
      const t = now();
      const v = (scrollY - lastY) / Math.max(t - lastT, 1); // px/ms, + = down
      lastY = scrollY;
      lastT = t;
      this.lastInput = now();
      if (this.held || this.perch === 'air' || this.still) return;

      const facing = this.el.classList.contains('left') ? -1 : 1;
      target = clamp(-v * 5, -12, 12) * facing;
      if (!raf) raf = requestAnimationFrame(spring);
      this.el.style.setProperty('--ly', `${clamp(v * 2, -2, 2).toFixed(2)}px`);

      if (Math.abs(v) > 4 && this.mood !== 'sleepy') {
        this.el.classList.add('brace');
        if (!this.busy && this.canSay()) {
          this.setMood('surprised', 1200);
          this.say(pick(LINES.scrolled), 1500);
        }
      }
      clearTimeout(settle);
      settle = window.setTimeout(() => {
        this.el.classList.remove('brace');
        // Exploring the floor and content slid underneath: head home.
        if (this.perch === 'floor' && !this.busy && !this.isFree(this.x, this.y)) {
          this.busy = true;
          this.goHome().finally(() => { this.busy = false; });
        }
      }, 250);
    }, { passive: true, signal });

    addEventListener('resize', () => {
      if (this.held || this.perch === 'air') return;
      if (this.perch === 'floor') return this.place(clamp(this.x, 8, vw() - this.size - 8), this.floorY);
      const home = this.home();
      this.stop();
      this.place(home.x, home.y);
      this.setPerch(home.perch);
    }, { signal });

    addEventListener(CHAT_EVENT, (e) => { void this.chat((e as CustomEvent<ChatSignal>).detail); }, { signal });

    addEventListener('themechange', (e) => {
      const dark = (e as CustomEvent<string>).detail === 'dark';
      this.setMood(dark ? 'surprised' : 'squint', 1600);
      this.say(pick(dark ? LINES.dark : LINES.light));
    }, { signal });

    const langWatch = new MutationObserver(() => {
      this.setMood('happy');
      this.say(pick(document.documentElement.lang === 'en' ? LINES.langEn : LINES.langId));
    });
    langWatch.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
    signal.addEventListener('abort', () => langWatch.disconnect());
  }

  async leave() {
    this.stop();
    clearInterval(this.timers.zzz);
    this.say(pick(LINES.bye), 1400);
    await sleep(700);
    if (!this.still) {
      await this.el.animate(
        [{ opacity: 1, transform: `translate(${this.x}px, ${this.y}px)` }, { opacity: 0, transform: `translate(${this.x}px, ${this.y + this.size * 0.6}px)` }],
        { duration: 260, easing: 'ease-in', fill: 'forwards' },
      ).finished.catch(() => {});
    }
    this.destroy();
  }

  destroy() {
    this.alive = false;
    this.token++;
    this.events.abort();
    for (const id of Object.values(this.timers)) { clearTimeout(id); clearInterval(id); }
    delete document.documentElement.dataset.bit;
    this.el.remove();
  }

  /** Reduced motion: sits on its home, still reacts with expressions. */
  settle() {
    const home = this.home();
    this.place(home.x, home.y);
    this.setPerch(home.perch);
  }
}

export type MascotHandle = { navigated(path: string): void; destroy(): void; leave(): Promise<void> };

export function mountMascot(): MascotHandle {
  const bit = new Bit();
  bit.bind();
  if (reducedMotion()) bit.settle();
  else bit.enter().then(() => bit.live());
  return {
    navigated: (path) => { void bit.navigated(path); },
    destroy: () => bit.destroy(),
    leave: () => bit.leave(),
  };
}
