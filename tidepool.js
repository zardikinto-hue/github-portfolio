(() => {
  'use strict';

  const canvas = document.getElementById('tidepool-canvas');
  if (!canvas) return;

  const ctx = canvas.getContext('2d', { alpha: false });
  const feedButton = document.getElementById('feed');
  const pauseButton = document.getElementById('pause');
  const resetButton = document.getElementById('reset');
  const status = document.getElementById('tidepool-status');
  const motionReadout = document.getElementById('motion-readout');
  const particleCount = document.getElementById('particle-count');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const MAX_PARTICLES = 30;
  const MAX_RIPPLES = 12;
  const fishes = [
    { u: .22, v: .39, scale: 1.02, speed: .78, phase: .5, sway: .065, dir: 1, style: 'lantern', body: '#f2b25b', fin: '#d66d45' },
    { u: .61, v: .54, scale: .78, speed: .54, phase: 2.3, sway: .045, dir: -1, style: 'silver', body: '#8be2d5', fin: '#4fa6a5' },
    { u: .79, v: .30, scale: .62, speed: .96, phase: 4.1, sway: .08, dir: 1, style: 'ember', body: '#d97c5c', fin: '#f2b25b' }
  ];
  const plants = [
    { u: .04, h: .35, lean: -.16, color: '#398f88', phase: .1 },
    { u: .13, h: .23, lean: .1, color: '#4fb1a1', phase: 1.7 },
    { u: .88, h: .28, lean: -.08, color: '#3c9e91', phase: 2.5 },
    { u: .96, h: .43, lean: .12, color: '#6acbb8', phase: 4.3 }
  ];
  const state = {
    width: 1,
    height: 1,
    dpr: 1,
    time: 0,
    lastTime: 0,
    paused: reducedMotion,
    hidden: document.hidden,
    raf: 0,
    wasRunningBeforeHidden: false,
    particles: [],
    ripples: []
  };

  function setStatus(title, detail) {
    status.innerHTML = `<strong>${title}</strong> ${detail}`;
  }

  function updateUI() {
    pauseButton.textContent = state.paused ? 'Resume' : 'Pause';
    pauseButton.setAttribute('aria-pressed', String(state.paused));
    motionReadout.textContent = state.paused ? 'still preview' : 'water moving';
    particleCount.textContent = String(state.particles.length).padStart(2, '0');
    document.querySelector('.tank').dataset.paused = String(state.paused);
  }

  function schedule() {
    if (!state.paused && !state.hidden && !state.raf) state.raf = requestAnimationFrame(frame);
  }

  function setPaused(next, announce = true) {
    state.paused = next;
    if (state.paused) {
      if (state.raf) cancelAnimationFrame(state.raf);
      state.raf = 0;
    } else {
      state.lastTime = performance.now();
      schedule();
    }
    updateUI();
    if (announce) {
      setStatus(state.paused ? 'Tidepool paused.' : 'Tidepool moving.', state.paused ? 'Resume whenever you want to watch the drift.' : 'Click the water or use Feed the fish to add a little life.');
    }
    draw();
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    state.width = Math.max(1, rect.width);
    state.height = Math.max(1, rect.height);
    state.dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(state.width * state.dpr);
    canvas.height = Math.round(state.height * state.dpr);
    ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
    draw();
  }

  function pointFromEvent(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * state.width,
      y: ((event.clientY - rect.top) / rect.height) * state.height
    };
  }

  function feedAt(point) {
    const x = point ? Math.max(24, Math.min(state.width - 24, point.x)) : state.width * (.38 + Math.random() * .24);
    const y = point ? Math.max(30, Math.min(state.height * .56, point.y)) : state.height * .16;
    const room = MAX_PARTICLES - state.particles.length;
    if (room <= 0) {
      setStatus('The water is full.', 'Let the existing food drift away before feeding again.');
      return;
    }
    const amount = Math.min(6, room);
    for (let i = 0; i < amount; i += 1) {
      state.particles.push({
        x: x + (Math.random() - .5) * 30,
        y: y + (Math.random() - .5) * 12,
        vx: (Math.random() - .5) * 9,
        vy: 7 + Math.random() * 11,
        size: 2 + Math.random() * 1.8,
        life: 4.8 + Math.random() * 1.5,
        phase: Math.random() * Math.PI * 2
      });
    }
    state.ripples.push({ x, y, radius: 5, life: 1 });
    if (state.ripples.length > MAX_RIPPLES) state.ripples.shift();
    updateUI();
    setStatus('Food released.', `${amount} small particles are drifting through the water.`);
    draw();
  }

  function reset() {
    state.time = 0;
    state.particles.length = 0;
    state.ripples.length = 0;
    updateUI();
    setStatus('Tidepool reset.', state.paused ? 'The scene is ready when you are.' : 'The current is moving from the beginning.');
    draw();
  }

  function update(dt) {
    state.time += dt;
    for (let i = state.particles.length - 1; i >= 0; i -= 1) {
      const particle = state.particles[i];
      particle.life -= dt;
      particle.vy += 14 * dt;
      particle.x += particle.vx * dt + Math.sin(state.time * 1.6 + particle.phase) * dt * 4;
      particle.y += particle.vy * dt;
      if (particle.life <= 0 || particle.y > state.height * .87) state.particles.splice(i, 1);
    }
    for (let i = state.ripples.length - 1; i >= 0; i -= 1) {
      const ripple = state.ripples[i];
      ripple.life -= dt * .75;
      ripple.radius += dt * 26;
      if (ripple.life <= 0) state.ripples.splice(i, 1);
    }
    updateUI();
  }

  function drawBackground() {
    const w = state.width;
    const h = state.height;
    const gradient = ctx.createLinearGradient(0, 0, 0, h);
    gradient.addColorStop(0, '#0c252c');
    gradient.addColorStop(.52, '#12444c');
    gradient.addColorStop(1, '#10292d');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);

    const glow = ctx.createRadialGradient(w * .48, -h * .1, 0, w * .48, -h * .1, h * .92);
    glow.addColorStop(0, 'rgba(121, 224, 211, .2)');
    glow.addColorStop(1, 'rgba(121, 224, 211, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.globalAlpha = .09;
    for (let i = -2; i < 8; i += 1) {
      const drift = Math.sin(state.time * .16 + i * 1.4) * 12;
      const x = (i / 6) * w + drift;
      ctx.fillStyle = i % 2 ? '#79e0d3' : '#e9e4d9';
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + w * .1, 0);
      ctx.lineTo(x + w * .28, h * .72);
      ctx.lineTo(x + w * .2, h * .72);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = .13;
    ctx.strokeStyle = '#a5eee1';
    ctx.lineWidth = 1;
    for (let i = 0; i < 8; i += 1) {
      const y = h * (.15 + i * .075) + Math.sin(state.time * .28 + i) * 3;
      ctx.beginPath();
      ctx.moveTo(w * (.08 + i * .08), y);
      ctx.bezierCurveTo(w * (.25 + i * .08), y - 5, w * (.34 + i * .08), y + 5, w * (.53 + i * .08), y - 1);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawFloor() {
    const w = state.width;
    const h = state.height;
    const floorY = h * .84;
    const floor = ctx.createLinearGradient(0, floorY, 0, h);
    floor.addColorStop(0, 'rgba(13, 21, 24, .05)');
    floor.addColorStop(1, 'rgba(13, 21, 24, .7)');
    ctx.fillStyle = floor;
    ctx.fillRect(0, floorY, w, h - floorY);
    ctx.fillStyle = 'rgba(242, 178, 91, .34)';
    for (let i = 0; i < 34; i += 1) {
      const x = (i / 34) * w + Math.sin(i * 8.2) * 4;
      const y = floorY + 8 + (i % 5) * 4;
      ctx.fillRect(x, y, 2 + (i % 3), 1);
    }
    ctx.fillStyle = 'rgba(9, 24, 26, .65)';
    ctx.beginPath();
    ctx.ellipse(w * .56, floorY + 18, w * .1, h * .025, -.08, 0, Math.PI * 2);
    ctx.ellipse(w * .76, floorY + 16, w * .06, h * .018, .1, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawPlant(plant) {
    const x = plant.u * state.width;
    const base = state.height * .87;
    const top = base - state.height * plant.h;
    const sway = Math.sin(state.time * .45 + plant.phase) * 7;
    ctx.save();
    ctx.strokeStyle = plant.color;
    ctx.fillStyle = plant.color;
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(1.5, state.width / 430);
    ctx.beginPath();
    ctx.moveTo(x, base);
    ctx.bezierCurveTo(x + plant.lean * 28, base - state.height * .12, x + sway, top + state.height * .1, x + sway, top);
    ctx.stroke();
    for (let i = 0; i < 3; i += 1) {
      const leafY = top + state.height * (.11 + i * .12);
      const leafX = x + sway * (i / 3);
      const side = i % 2 ? -1 : 1;
      ctx.beginPath();
      ctx.ellipse(leafX + side * 10, leafY, 12, 4, side * .45, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawFish(fish, index) {
    const w = state.width;
    const h = state.height;
    const scale = Math.max(.58, Math.min(1.15, w / 650)) * fish.scale;
    const x = fish.u * w + Math.sin(state.time * fish.speed + fish.phase) * w * fish.sway;
    const y = fish.v * h + Math.sin(state.time * fish.speed * .8 + fish.phase) * h * .025;
    const bob = Math.sin(state.time * fish.speed * 1.6 + fish.phase) * .08;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(bob * (fish.dir > 0 ? 1 : -1));
    ctx.scale(fish.dir * scale, scale);
    ctx.globalAlpha = .25;
    ctx.fillStyle = '#071316';
    ctx.beginPath();
    ctx.ellipse(-1, 14, 37, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    ctx.fillStyle = fish.fin;
    ctx.beginPath();
    ctx.moveTo(-26, 0);
    ctx.lineTo(-49, -16);
    ctx.lineTo(-43, 1);
    ctx.lineTo(-49, 16);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = .8;
    ctx.beginPath();
    ctx.moveTo(-9, -11);
    ctx.quadraticCurveTo(-2, -28, 10, -15);
    ctx.quadraticCurveTo(4, -10, -9, -11);
    ctx.fill();
    ctx.globalAlpha = 1;

    ctx.fillStyle = fish.body;
    ctx.beginPath();
    if (fish.style === 'silver') {
      ctx.moveTo(-28, 0);
      ctx.bezierCurveTo(-15, -17, 18, -16, 33, -1);
      ctx.bezierCurveTo(18, 15, -15, 17, -28, 0);
    } else if (fish.style === 'ember') {
      ctx.moveTo(-29, 0);
      ctx.bezierCurveTo(-18, -13, 16, -18, 29, 0);
      ctx.bezierCurveTo(16, 17, -18, 13, -29, 0);
    } else {
      ctx.moveTo(-30, 0);
      ctx.bezierCurveTo(-18, -21, 20, -19, 32, 0);
      ctx.bezierCurveTo(20, 19, -18, 21, -30, 0);
    }
    ctx.fill();
    ctx.strokeStyle = 'rgba(233, 228, 217, .6)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    if (fish.style === 'lantern') {
      ctx.strokeStyle = 'rgba(13, 21, 24, .42)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-12, -16); ctx.lineTo(-12, 16);
      ctx.moveTo(1, -17); ctx.lineTo(1, 17);
      ctx.stroke();
    } else if (fish.style === 'silver') {
      ctx.fillStyle = 'rgba(233, 228, 217, .5)';
      ctx.beginPath();
      ctx.arc(-5, -3, 4, 0, Math.PI * 2);
      ctx.arc(9, 0, 3, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.strokeStyle = 'rgba(13, 21, 24, .35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(2, -1, 12, -.9, .7);
      ctx.stroke();
    }
    ctx.fillStyle = '#0d1518';
    ctx.beginPath();
    ctx.arc(21, -4, fish.style === 'ember' ? 3 : 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e9e4d9';
    ctx.beginPath();
    ctx.arc(22, -5, 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(233, 228, 217, .7)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(29, 5); ctx.quadraticCurveTo(35, 8, 30, 9);
    ctx.stroke();
    if (index === 1) {
      ctx.strokeStyle = 'rgba(121, 224, 211, .75)';
      ctx.beginPath();
      ctx.moveTo(-42, 3); ctx.lineTo(-56, 11);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawParticles() {
    ctx.save();
    for (const particle of state.particles) {
      ctx.globalAlpha = Math.min(1, particle.life) * .9;
      ctx.fillStyle = '#f2b25b';
      ctx.beginPath();
      ctx.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawRipples() {
    ctx.save();
    for (const ripple of state.ripples) {
      ctx.globalAlpha = ripple.life * .55;
      ctx.strokeStyle = '#f2b25b';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(ripple.x, ripple.y, ripple.radius * 1.8, ripple.radius * .55, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function draw() {
    if (!ctx) return;
    ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
    drawBackground();
    drawFloor();
    for (const plant of plants) drawPlant(plant);
    drawParticles();
    fishes.forEach(drawFish);
    drawRipples();
  }

  function frame(now) {
    state.raf = 0;
    if (state.paused || state.hidden) return;
    const dt = Math.min(.033, Math.max(0, (now - state.lastTime) / 1000));
    state.lastTime = now;
    update(dt);
    draw();
    schedule();
  }

  feedButton.addEventListener('click', () => feedAt());
  pauseButton.addEventListener('click', () => setPaused(!state.paused));
  resetButton.addEventListener('click', reset);
  canvas.addEventListener('click', event => feedAt(pointFromEvent(event)));
  canvas.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      feedAt();
    }
  });
  document.addEventListener('visibilitychange', () => {
    state.hidden = document.hidden;
    if (state.hidden) {
      state.wasRunningBeforeHidden = !state.paused;
      setPaused(true, false);
      setStatus('Tidepool paused.', 'The tab is hidden, so the water is resting.');
    } else if (state.wasRunningBeforeHidden) {
      setPaused(false, false);
      setStatus('Tidepool moving.', 'The current continues where you left it.');
    } else {
      draw();
    }
  });
  window.addEventListener('resize', resize, { passive: true });

  resize();
  updateUI();
  if (reducedMotion) {
    setStatus('Still preview.', 'Reduced motion is on. Press Resume when you are ready.');
    draw();
  } else {
    setPaused(false, false);
    setStatus('Tidepool moving.', 'Click the water or use Feed the fish to add a little life.');
  }
})();
