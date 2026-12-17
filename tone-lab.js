(() => {
  "use strict";

  const toneSelect = document.getElementById("tone");
  const frequency = document.getElementById("frequency");
  const frequencyValue = document.getElementById("frequency-value");
  const volume = document.getElementById("volume");
  const volumeValue = document.getElementById("volume-value");
  const playButton = document.getElementById("play");
  const stopButton = document.getElementById("stop");
  const status = document.getElementById("status");
  const stage = document.getElementById("stage");
  const stageState = document.getElementById("stage-state");
  const toneName = document.getElementById("tone-name");
  const tones = {
    sine: {
      name: "Soft sine",
      help: "A smooth fundamental with a quiet second harmonic.",
      filter: 1500,
      parts: [{ type: "sine", ratio: 1, level: 1 }, { type: "sine", ratio: 2, level: .1 }]
    },
    rounded: {
      name: "Rounded triangle",
      help: "A mellow triangle tone, softened by a low-pass filter.",
      filter: 900,
      parts: [{ type: "triangle", ratio: 1, level: 1 }]
    },
    airy: {
      name: "Airy harmonics",
      help: "A light sine tone with gentle, higher partials.",
      filter: 2400,
      parts: [{ type: "sine", ratio: 1, level: 1 }, { type: "sine", ratio: 2.01, level: .16 }, { type: "sine", ratio: 3.02, level: .045 }]
    }
  };

  let audioContext = null;
  let currentVoice = null;
  let heldInput = null;
  let clickReleaseTimer = null;
  let nextVoiceId = 0;
  let lastHandledKeyAt = -Infinity;

  function setStatus(message) {
    status.textContent = message;
  }

  function currentTone() {
    return tones[toneSelect.value] || tones.sine;
  }

  function level() {
    return Number(volume.value) / 100;
  }

  function ensureAudioContext() {
    const AudioContextType = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextType) throw new Error("Web Audio is not available in this browser.");
    if (audioContext === null) audioContext = new AudioContextType();
    return audioContext.state === "suspended" ? audioContext.resume().then(() => audioContext) : Promise.resolve(audioContext);
  }

  function disconnectVoice(voice) {
    if (voice.cleaned) return;
    voice.cleaned = true;
    voice.sources.forEach((source) => {
      source.onended = null;
      try { source.disconnect(); } catch (_) {}
    });
    voice.nodes.forEach((node) => {
      try { node.disconnect(); } catch (_) {}
    });
    if (currentVoice === voice) currentVoice = null;
    if (heldInput && heldInput.voiceId === voice.id) heldInput = null;
    stage.dataset.playing = "false";
    stageState.textContent = "Ready";
    setStatus("Ready. Hold the play button to hear the selected tone.");
  }

  function beginRelease(voice) {
    if (!voice || voice.releasing || voice.cleaned) return;
    voice.releasing = true;
    const now = voice.context.currentTime;
    const gate = voice.gate.gain;
    try {
      if (typeof gate.cancelAndHoldAtTime === "function") {
        gate.cancelAndHoldAtTime(now);
      } else {
        gate.cancelScheduledValues(now);
        const attackProgress = Math.max(0, Math.min(1, (now - voice.startedAt) / .035));
        gate.setValueAtTime(Math.max(.0001, attackProgress), now);
      }
      gate.setTargetAtTime(.0001, now, .018);
    } catch (_) {}
    const stopAt = Math.max(now, Math.min(now + .14, voice.endsAt));
    voice.sources.forEach((source) => {
      try { source.stop(stopAt); } catch (_) {}
    });
  }

  function stopAll(message = "Stopped. Hold the play button when you are ready.") {
    heldInput = null;
    if (clickReleaseTimer !== null) {
      window.clearTimeout(clickReleaseTimer);
      clickReleaseTimer = null;
    }
    if (currentVoice) beginRelease(currentVoice);
    if (currentVoice) {
      stageState.textContent = "Releasing";
      stage.dataset.playing = "false";
    }
    setStatus(message);
  }

  function startVoice(context, id) {
    if (!heldInput || heldInput.id !== id || document.hidden) return;
    const tone = currentTone();
    const baseFrequency = Number(frequency.value);
    const startedAt = context.currentTime;
    const voice = {
      id,
      context,
      startedAt,
      endsAt: startedAt + 2,
      sources: [],
      nodes: [],
      gate: context.createGain(),
      level: context.createGain(),
      ended: 0,
      releasing: false,
      cleaned: false
    };
    voice.nodes.push(voice.gate, voice.level);

    try {
      const filter = context.createBiquadFilter();
      voice.nodes.push(filter);
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(tone.filter, startedAt);
      filter.Q.setValueAtTime(.55, startedAt);
      voice.gate.gain.setValueAtTime(.0001, startedAt);
      voice.gate.gain.linearRampToValueAtTime(1, startedAt + .035);
      voice.gate.gain.setValueAtTime(1, voice.endsAt - .12);
      voice.gate.gain.linearRampToValueAtTime(.0001, voice.endsAt);
      voice.level.gain.setValueAtTime(level(), startedAt);
      filter.connect(voice.gate);
      voice.gate.connect(voice.level);
      voice.level.connect(context.destination);
      voice.filter = filter;
      currentVoice = voice;
      heldInput.voiceId = id;

      tone.parts.forEach((part) => {
        const source = context.createOscillator();
        voice.sources.push(source);
        const partial = context.createGain();
        voice.nodes.push(partial);
        source.type = part.type;
        source.frequency.setValueAtTime(baseFrequency * part.ratio, startedAt);
        partial.gain.setValueAtTime(part.level, startedAt);
        source.connect(partial);
        partial.connect(filter);
        source.onended = () => {
          voice.ended += 1;
          if (voice.ended === voice.sources.length) disconnectVoice(voice);
        };
        source.start(startedAt);
        source.stop(voice.endsAt);
      });

      stage.dataset.playing = "true";
      stageState.textContent = "Playing · 2 sec max";
      setStatus(`Playing ${tone.name} at ${baseFrequency} hertz. Release to stop; each sound ends within 2 seconds.`);
    } catch (error) {
      voice.sources.forEach((source) => {
        try { source.stop(); } catch (_) {}
      });
      disconnectVoice(voice);
      heldInput = null;
      stage.dataset.playing = "false";
      setStatus(`Audio could not start: ${error.message}`);
    }
  }

  function beginInput(kind, details = {}) {
    if (heldInput || currentVoice || document.hidden) return;
    const id = ++nextVoiceId;
    heldInput = { id, kind, ...details };
    setStatus("Starting audio…");
    let contextPromise;
    try {
      contextPromise = ensureAudioContext();
    } catch (error) {
      heldInput = null;
      setStatus(`Audio could not start: ${error.message}`);
      return;
    }
    contextPromise.then((context) => startVoice(context, id)).catch((error) => {
      if (heldInput && heldInput.id === id) heldInput = null;
      setStatus(`Audio could not start: ${error.message}`);
    });
  }

  function updateFrequency() {
    const value = Number(frequency.value);
    frequencyValue.value = `${value} Hz`;
    if (!currentVoice || currentVoice.releasing) return;
    const now = currentVoice.context.currentTime;
    const tone = currentTone();
    currentVoice.sources.forEach((source, index) => {
      const part = tone.parts[index];
      if (!part) return;
      source.frequency.setTargetAtTime(value * part.ratio, now, .018);
    });
  }

  function updateVolume() {
    volumeValue.value = `${volume.value}%`;
    if (!currentVoice || currentVoice.releasing) return;
    currentVoice.level.gain.setTargetAtTime(level(), currentVoice.context.currentTime, .025);
  }

  toneSelect.addEventListener("change", () => {
    const tone = currentTone();
    toneName.textContent = tone.name;
    document.getElementById("tone-help").textContent = tone.help;
    stopAll(`${tone.name} selected. Press and hold to play.`);
  });

  frequency.addEventListener("input", updateFrequency);
  volume.addEventListener("input", updateVolume);

  playButton.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    beginInput("pointer", { pointerId: event.pointerId });
    if (heldInput && heldInput.kind === "pointer" && heldInput.pointerId === event.pointerId) {
      try { playButton.setPointerCapture(event.pointerId); } catch (_) {}
    }
  });

  function endPointer(event) {
    if (!heldInput || heldInput.kind !== "pointer" || heldInput.pointerId !== event.pointerId) return;
    stopAll("Released. Hold the play button to listen again.");
  }

  document.addEventListener("pointerup", endPointer, true);
  document.addEventListener("pointercancel", endPointer, true);
  playButton.addEventListener("lostpointercapture", endPointer);

  playButton.addEventListener("keydown", (event) => {
    if (event.code !== "Space" && event.code !== "Enter") return;
    event.preventDefault();
    if (event.repeat) return;
    lastHandledKeyAt = performance.now();
    beginInput("key", { code: event.code });
  });

  window.addEventListener("keyup", (event) => {
    if ((event.code === "Space" || event.code === "Enter") && event.target === playButton) {
      event.preventDefault();
      lastHandledKeyAt = performance.now();
    }
    if (!heldInput || heldInput.kind !== "key" || heldInput.code !== event.code) return;
    stopAll("Released. Hold the play button to listen again.");
  });

  playButton.addEventListener("click", (event) => {
    if (event.detail !== 0 || heldInput || currentVoice) return;
    if (performance.now() - lastHandledKeyAt < 500) return;
    beginInput("assistive");
    if (!heldInput) return;
    clickReleaseTimer = window.setTimeout(() => {
      clickReleaseTimer = null;
      stopAll("Finished. Hold the play button to listen again.");
    }, 260);
  });

  stopButton.addEventListener("click", () => stopAll("Stop all. The sound is releasing."));
  window.addEventListener("blur", () => stopAll("Window lost focus. Sound stopped."));
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stopAll("Page hidden. Sound stopped.");
  });

  updateFrequency();
  updateVolume();
})();
