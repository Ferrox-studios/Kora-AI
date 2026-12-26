import { useEffect, useRef } from 'react';

const SPACE_BACKDROP = '/src/assets/images/deep_space_backdrop_1798225107211.jpg';

interface MistBlob {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  color: string;
  phase: number;
  phaseSpeed: number;
}

interface TwinkleStar {
  x: number;
  y: number;
  r: number;
  alpha: number;
  speed: number;
  phase: number;
}

interface Comet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  length: number;
  life: number;
  maxLife: number;
}

export function SpaceBackdrop() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    // Soft drifting volumetric cosmic mist clouds
    const mistBlobs: MistBlob[] = [
      {
        x: width * 0.22,
        y: height * 0.72,
        r: Math.max(width, height) * 0.44,
        vx: 0.085,
        vy: -0.04,
        color: '64, 88, 152',
        phase: 0.4,
        phaseSpeed: 0.00045,
      },
      {
        x: width * 0.78,
        y: height * 0.26,
        r: Math.max(width, height) * 0.4,
        vx: -0.07,
        vy: 0.035,
        color: '92, 68, 138',
        phase: 2.1,
        phaseSpeed: 0.00038,
      },
      {
        x: width * 0.55,
        y: height * 0.62,
        r: Math.max(width, height) * 0.36,
        vx: 0.055,
        vy: 0.03,
        color: '48, 92, 128',
        phase: 4.3,
        phaseSpeed: 0.0005,
      },
      {
        x: width * 0.35,
        y: height * 0.18,
        r: Math.max(width, height) * 0.32,
        vx: -0.05,
        vy: -0.025,
        color: '122, 108, 168',
        phase: 1.5,
        phaseSpeed: 0.00042,
      },
    ];

    // Subtle deep-field twinkling stars inside the same parallax plane as the photo
    const stars: TwinkleStar[] = Array.from({ length: 60 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 0.5 + Math.random() * 0.95,
      alpha: 0.2 + Math.random() * 0.42,
      speed: 0.0007 + Math.random() * 0.0015,
      phase: Math.random() * Math.PI * 2,
    }));

    // Occasional distant tiny comets
    const comets: Comet[] = [];
    let nextCometAt = performance.now() + 2400 + Math.random() * 3400;

    const spawnComet = () => {
      const fromLeft = Math.random() < 0.6;
      const angle = fromLeft
        ? 0.28 + Math.random() * 0.28
        : Math.PI - (0.28 + Math.random() * 0.28);
      const speed = 0.26 + Math.random() * 0.22;
      comets.push({
        x: fromLeft
          ? -40 + Math.random() * width * 0.4
          : width * 0.6 + Math.random() * width * 0.45,
        y: -20 + Math.random() * height * 0.38,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        length: 52 + Math.random() * 52,
        life: 0,
        maxLife: 2400 + Math.random() * 1600,
      });
    };

    let rafId = 0;
    let lastTime = performance.now();

    const frame = (now: number) => {
      const dt = Math.min(50, now - lastTime);
      lastTime = now;

      ctx.clearRect(0, 0, width, height);

      // 1. Drifting cosmic mist
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      for (const blob of mistBlobs) {
        blob.x += blob.vx * (dt * 0.06);
        blob.y += blob.vy * (dt * 0.06);
        blob.phase += blob.phaseSpeed * dt;

        const pad = blob.r * 0.6;
        if (blob.x < -pad) blob.x = width + pad;
        if (blob.x > width + pad) blob.x = -pad;
        if (blob.y < -pad) blob.y = height + pad;
        if (blob.y > height + pad) blob.y = -pad;

        const breathe = 0.095 + 0.04 * Math.sin(blob.phase);
        const grad = ctx.createRadialGradient(
          blob.x,
          blob.y,
          0,
          blob.x,
          blob.y,
          blob.r
        );
        grad.addColorStop(0, `rgba(${blob.color}, ${breathe.toFixed(3)})`);
        grad.addColorStop(0.45, `rgba(${blob.color}, ${(breathe * 0.42).toFixed(3)})`);
        grad.addColorStop(1, `rgba(${blob.color}, 0)`);

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(blob.x, blob.y, blob.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // 2. Gentle twinkling stars locked to background space plane
      for (const s of stars) {
        s.phase += s.speed * dt;
        const opacity = s.alpha * (0.45 + 0.55 * (0.5 + 0.5 * Math.sin(s.phase)));
        ctx.fillStyle = `rgba(232, 240, 255, ${opacity.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // 3. Occasional distant tiny comets
      if (now >= nextCometAt) {
        spawnComet();
        nextCometAt = now + 5200 + Math.random() * 6800;
      }

      for (let i = comets.length - 1; i >= 0; i--) {
        const c = comets[i];
        c.life += dt;
        c.x += c.vx * dt;
        c.y += c.vy * dt;

        const progress = c.life / c.maxLife;
        if (progress >= 1) {
          comets.splice(i, 1);
          continue;
        }

        const env =
          progress < 0.18
            ? progress / 0.18
            : progress > 0.72
              ? (1 - progress) / 0.28
              : 1;
        const alpha = Math.max(0, Math.min(1, env)) * 0.75;

        const mag = Math.hypot(c.vx, c.vy) || 1;
        const tailX = c.x - (c.vx / mag) * c.length;
        const tailY = c.y - (c.vy / mag) * c.length;

        const tailGrad = ctx.createLinearGradient(c.x, c.y, tailX, tailY);
        tailGrad.addColorStop(0, `rgba(235, 244, 255, ${alpha.toFixed(3)})`);
        tailGrad.addColorStop(0.35, `rgba(170, 200, 255, ${(alpha * 0.35).toFixed(3)})`);
        tailGrad.addColorStop(1, 'rgba(170, 200, 255, 0)');

        ctx.strokeStyle = tailGrad;
        ctx.lineWidth = 1.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(c.x, c.y);
        ctx.lineTo(tailX, tailY);
        ctx.stroke();

        const headGrad = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, 4);
        headGrad.addColorStop(0, `rgba(255, 255, 255, ${alpha.toFixed(3)})`);
        headGrad.addColorStop(0.4, `rgba(185, 215, 255, ${(alpha * 0.4).toFixed(3)})`);
        headGrad.addColorStop(1, 'rgba(185, 215, 255, 0)');
        ctx.fillStyle = headGrad;
        ctx.beginPath();
        ctx.arc(c.x, c.y, 4, 0, Math.PI * 2);
        ctx.fill();
      }

      rafId = window.requestAnimationFrame(frame);
    };

    window.addEventListener('resize', resize);
    rafId = window.requestAnimationFrame(frame);

    return () => {
      window.removeEventListener('resize', resize);
      window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#030408]"
      aria-hidden="true"
    >
      {/* Single unified parallax layer so photo, mist, stars, and comets move together */}
      <div className="kora-space-bg absolute inset-0 w-full h-full">
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse at 20% 80%, rgba(45, 58, 102, 0.25), transparent 55%), radial-gradient(ellipse at 82% 18%, rgba(56, 44, 88, 0.24), transparent 52%), #030408',
          }}
        />
        <img
          src={SPACE_BACKDROP}
          alt=""
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-85 select-none"
        />
        <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />
      </div>
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 50%, rgba(3,4,8,0.06) 0%, rgba(3,4,8,0.46) 100%)',
        }}
      />
    </div>
  );
}
