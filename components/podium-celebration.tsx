'use client';

import {useEffect, useRef} from 'react';

const COLORS = [
  ['#ffd34c', '#fff5ab', '#9f5513'],
  ['#eaa16b', '#ffe0b7', '#843417'],
  ['#cbd8f1', '#fffcf3', '#68799e'],
  ['#6ebcff', '#c9edff', '#2549a4'],
  ['#ff7786', '#ffb5bb', '#9c324d'],
] as const;

type Particle = {
  kind: 'paper' | 'ribbon' | 'spark';
  launch: {x: number; y: number};
  delay: number;
  life: number;
  vx: number;
  vy: number;
  drag: number;
  gravity: number;
  size: number;
  phase: number;
  spin: number;
  color: (typeof COLORS)[number];
};

const ANGLE = -1.12;
const BARREL_LENGTH = 45;
const BARREL_RIM = 10;
const FIRING_TIMES = [0.15, 0.32] as const;
const MOUTH = {
  x: Math.cos(ANGLE) * BARREL_LENGTH,
  y: Math.sin(ANGLE) * BARREL_LENGTH,
};

function random(min: number, max: number) {
  return min + Math.random() * (max - min);
}

function createBurst(firingTime: number, compact: boolean, verticalBoost: number) {
  const counts = compact ? [66, 10, 12] : [100, 16, 20];
  const kinds = ['paper', 'ribbon', 'spark'] as const;

  return kinds.flatMap((kind, index) =>
    Array.from({length: counts[index]}, (): Particle => {
      const spark = kind === 'spark';
      const ribbon = kind === 'ribbon';
      const angle = ANGLE + random(-.67, .67);
      const speed = random(245, spark ? 590 : 700);

      return {
        kind,
        launch: {x: MOUTH.x + random(-5, 5), y: MOUTH.y + random(-3, 3)},
        delay: firingTime + random(0, spark ? .055 : .28),
        life: spark ? random(.2, .48) : random(1.9, 2.85),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed * verticalBoost,
        drag: random(.95, 1.65),
        gravity: spark ? 70 : random(165, 255),
        size: spark ? random(.6, 1.55) : random(3.5, ribbon ? 7 : 10),
        phase: random(0, Math.PI * 2),
        spin: random(4, 12),
        color: COLORS[Math.floor(Math.random() * COLORS.length)],
      };
    }),
  );
}

function position(piece: Particle, age: number) {
  const travel = -Math.expm1(-piece.drag * age) / piece.drag;
  const flutter = Math.min(age, .65) * Math.sin(age * piece.spin + piece.phase);
  return {
    x: piece.launch.x + piece.vx * travel + flutter * (piece.kind === 'ribbon' ? 19 : 7),
    y: piece.launch.y + piece.vy * travel + piece.gravity * age * age / 2,
  };
}

function drawRibbon(ctx: CanvasRenderingContext2D, piece: Particle, age: number) {
  const segments = 17;
  const trail = Math.min(.37, age);
  let previous = position(piece, age);
  let previousEdge = {x: 0, y: 0};

  for (let i = 1; i <= segments; i++) {
    const progress = i / segments;
    const angle = progress * 10 + age * piece.spin + piece.phase;
    const point = position(piece, age - progress * trail);
    point.x += Math.sin(angle) * Math.sin(Math.PI * progress) * piece.size * 1.7;
    const twist = Math.cos(angle);
    const tangent = Math.atan2(point.y - previous.y, point.x - previous.x);
    const width = piece.size * Math.max(.10, Math.abs(twist)) * Math.sin(Math.PI * progress ** .75);
    const edge = {x: -Math.sin(tangent) * width / 2, y: Math.cos(tangent) * width / 2};

    ctx.fillStyle = twist > .4 ? piece.color[1] : twist < -.15 ? piece.color[2] : piece.color[0];
    ctx.beginPath();
    ctx.moveTo(previous.x + previousEdge.x, previous.y + previousEdge.y);
    ctx.lineTo(point.x + edge.x, point.y + edge.y);
    ctx.lineTo(point.x - edge.x, point.y - edge.y);
    ctx.lineTo(previous.x - previousEdge.x, previous.y - previousEdge.y);
    ctx.closePath();
    ctx.fill();

    previous = point;
    previousEdge = edge;
  }
}

function drawParticle(ctx: CanvasRenderingContext2D, piece: Particle, time: number) {
  const age = time - piece.delay;
  if (age <= 0 || age >= piece.life) return;

  ctx.globalAlpha = Math.min(1, (piece.life - age) / (piece.kind === 'spark' ? .24 : .52));
  const point = position(piece, age);

  if (piece.kind === 'ribbon') {
    drawRibbon(ctx, piece, age);
  } else if (piece.kind === 'spark') {
    const tail = position(piece, Math.max(0, age - .024));
    ctx.strokeStyle = piece.color[1];
    ctx.lineWidth = piece.size;
    ctx.beginPath();
    ctx.moveTo(tail.x, tail.y);
    ctx.lineTo(point.x, point.y);
    ctx.stroke();
  } else {
    const flip = Math.cos(age * piece.spin + piece.phase);
    ctx.save();
    ctx.translate(point.x, point.y);
    ctx.rotate(piece.phase + age * (piece.spin - 8));
    ctx.scale(1, Math.max(.15, Math.abs(flip)));
    ctx.fillStyle = flip > .5 ? piece.color[1] : flip < -.25 ? piece.color[2] : piece.color[0];
    ctx.fillRect(-piece.size / 2, -piece.size / 4, piece.size, piece.size / 2);
    ctx.restore();
  }

  ctx.globalAlpha = 1;
}

function drawLauncher(ctx: CanvasRenderingContext2D, time: number) {
  const age = time - FIRING_TIMES[0];
  const kick = age > 0 ? Math.sin(age * 37) * Math.exp(-age * 14) : 0;

  ctx.save();
  ctx.rotate(ANGLE);
  ctx.translate(-kick * 4, 0);

  const foil = ctx.createLinearGradient(0, -BARREL_RIM, 0, BARREL_RIM);
  foil.addColorStop(0, '#fff2ad');
  foil.addColorStop(.27, '#e6a638');
  foil.addColorStop(.48, '#fff3b3');
  foil.addColorStop(.66, '#b56b22');
  foil.addColorStop(1, '#59311b');
  ctx.fillStyle = foil;
  ctx.beginPath();
  ctx.moveTo(0, -6);
  ctx.lineTo(BARREL_LENGTH, -BARREL_RIM);
  ctx.lineTo(BARREL_LENGTH, BARREL_RIM);
  ctx.lineTo(0, 6);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#fff0a9';
  ctx.fillRect(3, -6, 2, 12);
  ctx.beginPath();
  ctx.ellipse(BARREL_LENGTH, 0, 4.6, BARREL_RIM, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#2b1c24';
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = '#ffe398';
  ctx.stroke();

  if (age > 0 && age < .24) {
    const radius = 9 + age * 125;
    const flash = ctx.createRadialGradient(BARREL_LENGTH, 0, 0, BARREL_LENGTH, 0, radius);
    flash.addColorStop(0, '#fffbea');
    flash.addColorStop(.25, '#ffce6b');
    flash.addColorStop(1, '#ffac4300');
    ctx.globalAlpha = (1 - age / .24) ** 2;
    ctx.fillStyle = flash;
    ctx.fillRect(BARREL_LENGTH - radius, -radius, radius * 2, radius * 2);
  }

  ctx.restore();
}

export default function PodiumCelebration() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    let width = 0;
    let height = 0;
    let ratio = 1;
    let startedAt: number | undefined;
    let bursts: Particle[][] = [];
    let duration = 0;
    let hasEnteredView = false;

    function draw(time: number) {
      if (!ctx || !width || !height) return;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, width, height);
      const scale = Math.min(1.13, Math.max(.65, width / 840));

      bursts.forEach((pieces, side) => {
        const mirrored = side === 1;
        const edge = 15 * scale;
        ctx.save();
        ctx.translate(mirrored ? width - edge : edge, height - 32 * scale);
        ctx.scale(mirrored ? -scale : scale, scale);
        drawLauncher(ctx, time - side * .07);
        pieces.forEach((piece) => drawParticle(ctx, piece, time - side * .07));
        ctx.restore();
      });
    }

    function render(now: number) {
      startedAt ??= now;
      const time = (now - startedAt) / 1000;
      draw(time);
      if (time < duration) frame = window.requestAnimationFrame(render);
    }

    function resize() {
      if (!canvas || !ctx) return;
      const bounds = canvas.getBoundingClientRect();
      width = bounds.width;
      height = bounds.height;
      ratio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);

      if (!motion.matches && startedAt !== undefined) {
        draw((performance.now() - startedAt) / 1000);
      }
    }

    function play() {
      if (!canvas || !ctx) return;
      window.cancelAnimationFrame(frame);
      startedAt = undefined;
      resize();
      if (motion.matches || !hasEnteredView) return;

      const compact = width < 680;
      const verticalBoost = compact ? 1.65 : 1.5;
      bursts = [0, 1].map(() =>
        FIRING_TIMES.flatMap((delay, volley) =>
          createBurst(delay, compact || volley > 0, verticalBoost),
        ),
      );
      duration = Math.max(...bursts.flat().map((piece) => piece.delay + piece.life)) + .07;
      frame = window.requestAnimationFrame(render);
    }

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(canvas);
    const visibilityObserver = new IntersectionObserver(([entry]) => {
      if (!entry || entry.intersectionRatio < .2) return;
      hasEnteredView = true;
      visibilityObserver.disconnect();
      play();
    }, {threshold: .2});
    visibilityObserver.observe(canvas.parentElement ?? canvas);
    motion.addEventListener('change', play);

    return () => {
      window.cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      visibilityObserver.disconnect();
      motion.removeEventListener('change', play);
    };
  }, []);

  return <canvas ref={canvasRef} className="podium-celebration" aria-hidden="true" />;
}
