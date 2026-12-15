/**
 * 4-7-8 呼吸引导光球的 Canvas 渲染器。
 *
 * 职责边界：只负责“画”。呼吸阶段和剩余秒数由组件通过 setState 推入，
 * 两次推入之间用时间差插值，所以父组件继续用 1 秒的 setInterval 计时，
 * 画面仍然是连续的 60fps。
 */

const TAU = Math.PI * 2;

/** 两端慢、中间快，比线性更接近真实吸气的手感。 */
const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

const clamp01 = (value) => Math.min(Math.max(value, 0), 1);

/** 固定种子的伪随机：每次刷新粒子分布一致，不会换一张脸。 */
function seeded(seed) {
  let state = seed % 2147483647;
  if (state <= 0) {
    state += 2147483646;
  }
  return () => {
    state = (state * 16807) % 2147483647;
    return (state - 1) / 2147483646;
  };
}

export function createBreathOrb(canvas) {
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { setState() {}, resize() {}, destroy() {} };
  }

  const reducedMotion = window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false;

  const random = seeded(20261215);
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));

  // 环绕光球的星尘：黄金角铺开角度，避免随机分布挤成一团
  const ring = Array.from({ length: 152 }, (_, index) => ({
    angle: index * goldenAngle + random() * 0.55,
    orbit: 0.97 + random() * 0.33,
    size: 0.6 + random() * 1.5,
    spin: (0.02 + random() * 0.09) * (random() > 0.5 ? 1 : -1),
    twinkle: 0.5 + random() * 1.7,
    phase: random() * TAU,
    glow: index % 18 === 0,
  }));

  // 球体内部的细微尘埃
  const innerDust = Array.from({ length: 40 }, () => ({
    angle: random() * TAU,
    orbit: 0.15 + random() * 0.75,
    size: 0.5 + random() * 1.1,
    twinkle: 0.6 + random() * 1.4,
    phase: random() * TAU,
  }));

  let pulses = [];

  let running = false;
  let phaseKey = 'INHALE';
  let phaseSeconds = 4;
  let secondsLeft = 4;

  // 当前阶段最后一次计时跳变的时间点，用来把 1 秒刻度插值成连续进度
  let tickAt = performance.now();
  let remainingAtTick = 4;

  let breath = 0.3;

  let width = 0;
  let height = 0;
  let size = 0;
  let centerX = 0;
  let centerY = 0;
  let maxRadius = 0;

  let frameId = 0;
  let destroyed = false;

  const resizeObserver = new ResizeObserver(() => resize());
  resizeObserver.observe(canvas);

  function resize() {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) {
      return;
    }
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = rect.width;
    height = rect.height;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    size = Math.min(width, height);
    centerX = width / 2;
    centerY = height / 2;
    maxRadius = size * 0.335;
  }

  function setState(next = {}) {
    const now = performance.now();

    if (typeof next.running === 'boolean' && next.running !== running) {
      running = next.running;
      tickAt = now;
      remainingAtTick = typeof next.secondsLeft === 'number' ? next.secondsLeft : phaseSeconds;
      if (running) {
        pulses.push({ at: now });
      }
    }

    if (typeof next.phaseSeconds === 'number' && next.phaseSeconds > 0) {
      phaseSeconds = next.phaseSeconds;
    }

    if (typeof next.phaseKey === 'string' && next.phaseKey !== phaseKey) {
      phaseKey = next.phaseKey;
      tickAt = now;
      remainingAtTick = phaseSeconds;
      if (running) {
        pulses.push({ at: now });
      }
    }

    if (typeof next.secondsLeft === 'number' && next.secondsLeft !== secondsLeft) {
      secondsLeft = next.secondsLeft;
      tickAt = now;
      remainingAtTick = next.secondsLeft;
    }
  }

  /** 阶段内进度 0~1：以秒表刻度为基准，用距上次跳变的时间补齐这一秒。 */
  function phaseProgress(now) {
    if (!running) {
      return 0;
    }
    const elapsed = phaseSeconds - remainingAtTick + (now - tickAt) / 1000;
    return clamp01(elapsed / phaseSeconds);
  }

  function drawHalo(radius, b) {
    const outer = radius * 1.42;
    const glow = ctx.createRadialGradient(centerX, centerY, radius * 0.86, centerX, centerY, outer);
    glow.addColorStop(0, `rgba(116, 190, 163, ${0.12 + 0.1 * b})`);
    glow.addColorStop(0.45, `rgba(148, 214, 190, ${0.05 + 0.05 * b})`);
    glow.addColorStop(1, 'rgba(170, 225, 205, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(centerX, centerY, outer, 0, TAU);
    ctx.fill();
  }

  function drawRipples(now, radius) {
    // 常态的两圈慢波纹
    for (let index = 0; index < 2; index += 1) {
      const progress = (now / 6800 + index / 2) % 1;
      const alpha = 0.13 * (1 - progress) ** 2;
      if (alpha < 0.005) {
        continue;
      }
      ctx.beginPath();
      ctx.strokeStyle = `rgba(96, 164, 142, ${alpha})`;
      ctx.lineWidth = 1.1;
      ctx.arc(centerX, centerY, radius * (1.02 + progress * 0.3), 0, TAU);
      ctx.stroke();
    }

    // 阶段切换时荡开的一圈
    pulses = pulses.filter((pulse) => now - pulse.at < 1500);
    for (const pulse of pulses) {
      const progress = (now - pulse.at) / 1500;
      ctx.beginPath();
      ctx.strokeStyle = `rgba(96, 164, 142, ${0.3 * (1 - progress) ** 2})`;
      ctx.lineWidth = 1.6 * (1 - progress) + 0.4;
      ctx.arc(centerX, centerY, radius * (1.02 + progress * 0.42), 0, TAU);
      ctx.stroke();
    }
  }

  function drawRing(now, radius, b) {
    for (const particle of ring) {
      const angle = particle.angle + (reducedMotion ? 0 : now * 0.001 * particle.spin);
      const orbit = radius * (particle.orbit + b * 0.05) + (1 - b) * size * 0.04;
      const x = centerX + Math.cos(angle) * orbit;
      const y = centerY + Math.sin(angle) * orbit * 0.93;
      const twinkle = 0.45 + 0.55 * Math.sin(now * 0.001 * particle.twinkle + particle.phase);
      const alpha = Math.min(0.7, 0.12 + twinkle * 0.5) * (0.6 + b * 0.4);

      if (particle.glow) {
        const haloRadius = particle.size * 6;
        const halo = ctx.createRadialGradient(x, y, 0, x, y, haloRadius);
        halo.addColorStop(0, `rgba(255, 255, 255, ${alpha * 0.75})`);
        halo.addColorStop(0.28, `rgba(146, 214, 188, ${alpha * 0.4})`);
        halo.addColorStop(1, 'rgba(146, 214, 188, 0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(x, y, haloRadius, 0, TAU);
        ctx.fill();

        ctx.beginPath();
        ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(0.95, alpha * 1.5)})`;
        ctx.arc(x, y, particle.size * 0.8, 0, TAU);
        ctx.fill();
        continue;
      }

      ctx.beginPath();
      ctx.fillStyle = `rgba(88, 164, 140, ${alpha * 0.72})`;
      ctx.arc(x, y, particle.size, 0, TAU);
      ctx.fill();
    }
  }

  function drawBody(now, radius, b) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(centerX, centerY, radius, 0, TAU);
    ctx.clip();

    // 球体本身：左上高光 → 薄荷绿 → 边缘加深，做出琉璃的体积感
    const base = ctx.createRadialGradient(
      centerX - radius * 0.34,
      centerY - radius * 0.38,
      radius * 0.04,
      centerX,
      centerY,
      radius * 1.16,
    );
    base.addColorStop(0, '#fdfffe');
    base.addColorStop(0.2, '#ebfaf4');
    base.addColorStop(0.5, '#cbeade');
    base.addColorStop(0.78, '#a2d6c3');
    base.addColorStop(0.93, '#82c2ac');
    base.addColorStop(1, '#6fb49c');
    ctx.fillStyle = base;
    ctx.fillRect(centerX - radius, centerY - radius, radius * 2, radius * 2);

    // 内部流动的柔光，避免球面像一块死渐变
    ctx.globalCompositeOperation = 'lighter';
    for (let index = 0; index < 3; index += 1) {
      const angle = now * 0.001 * (0.16 + index * 0.05) + index * 2.1;
      const distance = radius * (0.34 + Math.sin(now * 0.0003 + index) * 0.07);
      const x = centerX + Math.cos(angle) * distance;
      const y = centerY + Math.sin(angle) * distance * 0.8;
      const blobRadius = radius * (0.5 + 0.07 * Math.cos(now * 0.0004 + index));
      const blob = ctx.createRadialGradient(x, y, 0, x, y, blobRadius);
      blob.addColorStop(0, `rgba(255, 255, 255, ${0.1 + 0.03 * b})`);
      blob.addColorStop(0.6, 'rgba(200, 245, 228, 0.05)');
      blob.addColorStop(1, 'rgba(200, 245, 228, 0)');
      ctx.fillStyle = blob;
      ctx.beginPath();
      ctx.arc(x, y, blobRadius, 0, TAU);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';

    // 边缘收暗，做出球面厚度
    const shade = ctx.createRadialGradient(centerX, centerY, radius * 0.6, centerX, centerY, radius);
    shade.addColorStop(0, 'rgba(28, 78, 64, 0)');
    shade.addColorStop(0.8, 'rgba(28, 78, 64, 0.04)');
    shade.addColorStop(1, 'rgba(22, 64, 52, 0.18)');
    ctx.fillStyle = shade;
    ctx.fillRect(centerX - radius, centerY - radius, radius * 2, radius * 2);

    // 底部反光
    const bounce = ctx.createRadialGradient(
      centerX + radius * 0.08,
      centerY + radius * 0.6,
      0,
      centerX + radius * 0.08,
      centerY + radius * 0.6,
      radius * 0.6,
    );
    bounce.addColorStop(0, 'rgba(226, 255, 243, 0.38)');
    bounce.addColorStop(1, 'rgba(226, 255, 243, 0)');
    ctx.fillStyle = bounce;
    ctx.fillRect(centerX - radius, centerY - radius, radius * 2, radius * 2);

    // 内部尘埃
    for (const particle of innerDust) {
      const angle = particle.angle + (reducedMotion ? 0 : now * 0.00003);
      const distance = radius * particle.orbit;
      const x = centerX + Math.cos(angle) * distance;
      const y = centerY + Math.sin(angle) * distance;
      const twinkle = 0.5 + 0.5 * Math.sin(now * 0.001 * particle.twinkle + particle.phase);
      const alpha = (0.1 + twinkle * 0.35) * (0.55 + b * 0.45);
      ctx.beginPath();
      ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
      ctx.arc(x, y, particle.size, 0, TAU);
      ctx.fill();
    }

    // 左上高光
    ctx.save();
    ctx.translate(centerX - radius * 0.33, centerY - radius * 0.42);
    ctx.rotate(-0.5);
    ctx.scale(1, 0.52);
    const specular = ctx.createRadialGradient(0, 0, 0, 0, 0, radius * 0.33);
    specular.addColorStop(0, 'rgba(255, 255, 255, 0.55)');
    specular.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = specular;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.33, 0, TAU);
    ctx.fill();
    ctx.restore();

    ctx.beginPath();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.arc(centerX - radius * 0.44, centerY - radius * 0.5, radius * 0.03, 0, TAU);
    ctx.fill();

    // 玻璃反光弧：左上主光带 + 右下反射光
    ctx.beginPath();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.lineWidth = radius * 0.032;
    ctx.lineCap = 'round';
    ctx.arc(centerX, centerY, radius * 0.9, Math.PI * 1.04, Math.PI * 1.42);
    ctx.stroke();

    ctx.beginPath();
    ctx.strokeStyle = 'rgba(226, 255, 243, 0.18)';
    ctx.lineWidth = radius * 0.012;
    ctx.arc(centerX, centerY, radius * 0.93, Math.PI * 0.2, Math.PI * 0.4);
    ctx.stroke();
    ctx.lineCap = 'butt';

    ctx.restore();

    // 球体描边
    const rim = ctx.createLinearGradient(
      centerX - radius,
      centerY - radius,
      centerX + radius,
      centerY + radius,
    );
    rim.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
    rim.addColorStop(0.45, 'rgba(255, 255, 255, 0.22)');
    rim.addColorStop(1, 'rgba(255, 255, 255, 0.5)');
    ctx.beginPath();
    ctx.strokeStyle = rim;
    ctx.lineWidth = 1.4;
    ctx.arc(centerX, centerY, radius - 0.8, 0, TAU);
    ctx.stroke();
  }

  function drawArc(progress) {
    const accent = '46, 110, 92';
    const ringRadius = maxRadius + size * 0.075;

    ctx.beginPath();
    ctx.strokeStyle = `rgba(${accent}, 0.08)`;
    ctx.lineWidth = 1.2;
    ctx.arc(centerX, centerY, ringRadius, 0, TAU);
    ctx.stroke();

    if (!running || progress <= 0) {
      return;
    }

    const start = -Math.PI / 2;
    const end = start + TAU * progress;

    ctx.beginPath();
    ctx.strokeStyle = `rgba(${accent}, 0.42)`;
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.arc(centerX, centerY, ringRadius, start, end);
    ctx.stroke();
    ctx.lineCap = 'butt';

    const headX = centerX + Math.cos(end) * ringRadius;
    const headY = centerY + Math.sin(end) * ringRadius;
    const glow = ctx.createRadialGradient(headX, headY, 0, headX, headY, 6);
    glow.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
    glow.addColorStop(0.4, `rgba(${accent}, 0.45)`);
    glow.addColorStop(1, `rgba(${accent}, 0)`);
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(headX, headY, 6, 0, TAU);
    ctx.fill();

    ctx.beginPath();
    ctx.fillStyle = `rgba(${accent}, 0.8)`;
    ctx.arc(headX, headY, 1.6, 0, TAU);
    ctx.fill();
  }

  function frame(now) {
    if (destroyed) {
      return;
    }
    if (!width || !height) {
      resize();
    }

    const progress = phaseProgress(now);
    let target;
    if (!running) {
      target = reducedMotion ? 0.3 : 0.3 + 0.06 * Math.sin(now / 2600);
    } else if (phaseKey === 'INHALE') {
      target = easeInOut(progress);
    } else if (phaseKey === 'HOLD') {
      target = 1;
    } else {
      target = 1 - easeInOut(progress);
    }
    breath = reducedMotion ? target : breath + (target - breath) * 0.16;

    const radius = maxRadius * (0.8 + 0.2 * breath);

    ctx.clearRect(0, 0, width, height);
    drawHalo(radius, breath);
    drawRipples(now, radius);
    drawRing(now, radius, breath);
    drawBody(now, radius, breath);
    drawArc(progress);

    frameId = window.requestAnimationFrame(frame);
  }

  resize();
  frameId = window.requestAnimationFrame(frame);

  return {
    setState,
    resize,
    destroy() {
      destroyed = true;
      window.cancelAnimationFrame(frameId);
      resizeObserver.disconnect();
      pulses = [];
    },
  };
}