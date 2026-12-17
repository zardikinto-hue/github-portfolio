(() => {
  "use strict";

  const intensity = document.getElementById("intensity");
  const intensityValue = document.getElementById("intensity-value");
  const mode = document.getElementById("mode");
  const modeHelp = document.getElementById("mode-help");
  const pause = document.getElementById("pause");
  const reset = document.getElementById("reset");
  const monitor = document.getElementById("monitor");
  const runState = document.getElementById("run-state");
  const status = document.getElementById("signal-status");
  const description = document.getElementById("signal-description");
  const trace = document.getElementById("signal-trace");
  const guide = document.getElementById("amplitude-guide");
  const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
  const modes = {
    steady: { label: "Steady", help: "An even wave with a constant amplitude." },
    pulse: { label: "Pulse", help: "A regular wave that gently swells and settles." },
    drift: { label: "Drift", help: "A flowing wave with slowly shifting contours." }
  };
  const state = { intensity: 60, mode: "steady", paused: motionPreference.matches };
  let phase = 0;
  let frame = null;
  let lastTime = null;

  function draw() {
    const amplitude = state.intensity / 100 * 112;
    const points = [];
    for (let index = 0; index <= 240; index += 1) {
      const position = index / 240;
      let angle = position * Math.PI * 5 - phase;
      let envelope = 1;
      if (state.mode === "pulse") {
        envelope = .18 + .82 * ((1 + Math.sin(phase * .75)) / 2) ** 2;
      } else if (state.mode === "drift") {
        angle += Math.sin(position * 3 + phase * .32) * .65;
        envelope = .65 + .35 * Math.sin(position * Math.PI * 2 - phase * .22) ** 2;
      }
      const x = 24 + position * 752;
      const y = 180 - Math.sin(angle) * amplitude * envelope;
      points.push(`${index === 0 ? "M" : "L"}${x.toFixed(2)},${y.toFixed(2)}`);
    }
    trace.setAttribute("d", points.join(" "));
    guide.setAttribute("d", `M24,${(180 - amplitude).toFixed(2)} H776 M24,${(180 + amplitude).toFixed(2)} H776`);
  }

  function update(prefix = "") {
    const currentMode = modes[state.mode];
    const playback = state.paused ? "Paused" : "Running";
    intensity.value = String(state.intensity);
    intensityValue.value = `${state.intensity}%`;
    intensity.setAttribute("aria-valuetext", `${state.intensity} percent`);
    mode.value = state.mode;
    modeHelp.textContent = currentMode.help;
    pause.textContent = state.paused ? "Resume" : "Pause";
    pause.setAttribute("aria-pressed", String(state.paused));
    monitor.dataset.paused = String(state.paused);
    runState.textContent = playback;
    const summary = `${playback}. ${currentMode.label} mode. Intensity ${state.intensity}%.`;
    const motionNote = state.paused && motionPreference.matches ? " Reduced motion is enabled. Use Resume to animate." : "";
    status.textContent = `${prefix}${summary}${motionNote}`;
    description.textContent = `${summary} The dashed lines mark the amplitude limits.`;
    draw();
  }

  function stop() {
    if (frame !== null) window.cancelAnimationFrame(frame);
    frame = null;
    lastTime = null;
  }

  function schedule() {
    if (!state.paused && !document.hidden && frame === null) {
      frame = window.requestAnimationFrame(animate);
    }
  }

  function animate(time) {
    frame = null;
    if (state.paused || document.hidden) {
      lastTime = null;
      return;
    }
    if (lastTime !== null) phase += Math.min((time - lastTime) / 1000, .05) * 1.2;
    lastTime = time;
    draw();
    schedule();
  }

  intensity.addEventListener("input", () => {
    state.intensity = Math.max(0, Math.min(100, Number(intensity.value)));
    update();
  });

  mode.addEventListener("change", () => {
    if (!Object.hasOwn(modes, mode.value)) return;
    state.mode = mode.value;
    update();
  });

  pause.addEventListener("click", () => {
    state.paused = !state.paused;
    if (state.paused) stop();
    update();
    schedule();
  });

  reset.addEventListener("click", () => {
    stop();
    state.intensity = 60;
    state.mode = "steady";
    state.paused = motionPreference.matches;
    phase = 0;
    update("Reset. ");
    schedule();
  });

  motionPreference.addEventListener("change", () => {
    if (motionPreference.matches) {
      state.paused = true;
      stop();
    }
    update("Motion preference changed. ");
  });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stop();
    else schedule();
  });

  document.getElementById("signal-controls").disabled = false;
  update();
  schedule();
})();
