(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const config = { rounds: 3, workSeconds: 180, restSeconds: 60 };
  const state = { phase: "idle", round: 1, remainingMs: 180000, deadline: 0, timer: null, pausedPhase: null, soundSequence: 0 };
  const PREP_SECONDS = 10;
  const PHASE_LABELS = { idle: "LISTO PARA COMENZAR", prep: "PREPÁRATE", work: "TRABAJO", rest: "DESCANSO", paused: "PAUSADO", finished: "FINALIZADO" };

  const fullscreen = { open: false, orientation: "portrait", placeholders: new Map() };
  const fullscreenElements = ["clockFace", "clockStart", "clockPause", "clockResume", "clockNextRound", "clockRestart"];
  $("clockPause").setAttribute("aria-label", "Pausar");
  $("clockResume").setAttribute("aria-label", "Reanudar");
  $("clockRestart").setAttribute("aria-label", "Reiniciar");
  $("clockNextRound").setAttribute("aria-label", "Siguiente fase");

  function getAutomaticOrientation() {
    const desktopPointer = window.matchMedia && window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    return desktopPointer || window.innerWidth >= 768 || window.innerWidth > window.innerHeight ? "landscape" : "portrait";
  }

  function applyAutomaticOrientation() {
    if (!fullscreen.open) return;
    fullscreen.orientation = getAutomaticOrientation();
    const stage = $("clockFullscreenStage");
    stage.classList.toggle("clock-fullscreen-stage--landscape", fullscreen.orientation === "landscape");
    stage.classList.toggle("clock-fullscreen-stage--portrait", fullscreen.orientation === "portrait");
  }

  function moveIntoFullscreen() {
    const faceHost = $("clockFullscreenFaceHost");
    const controlsHost = $("clockFullscreenControls");
    for (const id of fullscreenElements) {
      const element = $(id);
      if (!fullscreen.placeholders.has(id)) {
        const marker = document.createComment(`placeholder-${id}`);
        element.parentNode.insertBefore(marker, element);
        fullscreen.placeholders.set(id, marker);
      }
      (id === "clockFace" ? faceHost : controlsHost).appendChild(element);
    }
    $("clockFullscreen").hidden = false;
    $("clockFullscreenStage").classList.toggle("clock-fullscreen-stage--landscape", fullscreen.orientation === "landscape");
    $("clockFullscreenStage").classList.toggle("clock-fullscreen-stage--portrait", fullscreen.orientation === "portrait");
    $("clockOrientationToggle").setAttribute("aria-label", `Cambiar orientación a ${fullscreen.orientation === "portrait" ? "horizontal" : "vertical"}`);
    fullscreen.open = true;
    render();
  }

  function restoreFromFullscreen() {
    if (!fullscreen.open) return;
    for (const id of fullscreenElements) {
      const marker = fullscreen.placeholders.get(id);
      const element = $(id);
      if (marker && marker.parentNode) marker.parentNode.insertBefore(element, marker);
      if (marker && marker.parentNode) marker.parentNode.removeChild(marker);
      fullscreen.placeholders.delete(id);
    }
    $("clockFullscreen").hidden = true;
    fullscreen.open = false;
    render();
  }

  async function openFullscreen() {
    if (fullscreen.open) return;
    // En escritorio se prioriza horizontal; en móvil se adapta a la orientación real del viewport.
    fullscreen.orientation = getAutomaticOrientation();
    const stage = $("clockFullscreenStage");
    stage.classList.toggle("clock-fullscreen-stage--landscape", fullscreen.orientation === "landscape");
    stage.classList.toggle("clock-fullscreen-stage--portrait", fullscreen.orientation === "portrait");
    moveIntoFullscreen();
    try {
      const overlay = $("clockFullscreen");
      if (overlay.requestFullscreen) await overlay.requestFullscreen();
    } catch (_) { /* El overlay adaptable sigue funcionando si Fullscreen API no está disponible. */ }
  }

  async function closeFullscreen() {
    if (document.fullscreenElement === $("clockFullscreen") && document.exitFullscreen) {
      try { await document.exitFullscreen(); } catch (_) { /* Restaurar igualmente la interfaz. */ }
    }
    restoreFromFullscreen();
  }

  function toggleOrientation() {
    fullscreen.orientation = fullscreen.orientation === "portrait" ? "landscape" : "portrait";
    const stage = $("clockFullscreenStage");
    stage.classList.toggle("clock-fullscreen-stage--landscape", fullscreen.orientation === "landscape");
    stage.classList.toggle("clock-fullscreen-stage--portrait", fullscreen.orientation === "portrait");
    $("clockOrientationToggle").setAttribute("aria-label", `Cambiar orientación a ${fullscreen.orientation === "portrait" ? "horizontal" : "vertical"}`);
    $("clockOrientationToggle").title = `Cambiar a orientación ${fullscreen.orientation === "portrait" ? "horizontal" : "vertical"}`;
  }

  function readConfig() {
    const rounds = Number($("roundCount").value);
    const workMinutes = Number($("workMinutes").value);
    const restMinutes = Number($("restMinutes").value);
    if (!Number.isInteger(rounds) || rounds < 1 || rounds > 20) return "Los asaltos deben ser un entero entre 1 y 20.";
    if (!Number.isInteger(workMinutes) || workMinutes < 1 || workMinutes > 15) return "El trabajo debe ser un entero entre 1 y 15 minutos.";
    if (!Number.isInteger(restMinutes) || restMinutes < 0 || restMinutes > 10) return "El descanso debe ser un entero entre 0 y 10 minutos.";
    config.rounds = rounds;
    config.workSeconds = workMinutes * 60;
    config.restSeconds = restMinutes * 60;
    return "";
  }

  function mmss(ms) {
    const seconds = Math.max(0, Math.ceil(ms / 1000));
    return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
  }

  const SOUND_FILES = {
    start: "sounds/campana-inicio.wav",
    end: "sounds/campana-fin-asalto.wav",
    warning: "sounds/campana-aviso-doble.wav"
  };

  const activeSounds = new Set();

  function stopSounds() {
    state.soundSequence += 1;
    for (const audio of activeSounds) {
      try { audio.pause(); audio.currentTime = 0; } catch (_) {}
    }
    activeSounds.clear();
  }

  function playSound(kind, repetitions = 1, sequence = state.soundSequence) {
    if (typeof Audio === "undefined" || !SOUND_FILES[kind] || repetitions < 1) return Promise.resolve();
    const playOne = () => new Promise(resolve => {
      if (state.soundSequence !== sequence) { resolve(); return; }
      let settled = false;
      let audio;
      const finishPlayback = (failed = false) => {
        if (settled) return;
        settled = true;
        if (audio) {
          activeSounds.delete(audio);
          audio.removeEventListener("ended", onEnded);
          audio.removeEventListener("error", onError);
          audio.removeEventListener("pause", onPause);
        }
        if (failed) $("clockMessage").textContent = "No se pudo reproducir la campana. Comprueba el audio del dispositivo y vuelve a iniciar el temporizador.";
        resolve();
      };
      const onEnded = () => finishPlayback();
      const onError = () => finishPlayback(true);
      const onPause = () => { if (audio && !audio.ended) finishPlayback(); };
      try {
        audio = new Audio(SOUND_FILES[kind]);
        activeSounds.add(audio);
        audio.preload = "auto";
        audio.addEventListener("ended", onEnded, { once: true });
        audio.addEventListener("error", onError, { once: true });
        audio.addEventListener("pause", onPause);
        const playback = audio.play();
        if (playback && typeof playback.catch === "function") playback.catch(() => finishPlayback(true));
      } catch (_) { finishPlayback(true); }
    });
    let chain = Promise.resolve();
    for (let i = 0; i < repetitions; i++) {
      chain = chain.then(() => state.soundSequence === sequence ? playOne() : undefined);
    }
    return chain;
  }

  // Al cambiar de fase se cancela cualquier señal anterior antes de iniciar la nueva.
  function playWorkStart() {
    stopSounds();
    const sequence = state.soundSequence;
    // El WAV ya contiene las tres campanadas; reproducirlo una sola vez.
    playSound("start", 1, sequence);
  }

  function playWorkEnd() {
    stopSounds();
    const sequence = state.soundSequence;
    // El archivo de aviso contiene exactamente dos golpes.
    playSound("warning", 1, sequence);
  }

  function render() {
    if (typeof CustomEvent === "function") window.dispatchEvent?.(new CustomEvent("boxing-clock-state", { detail: { phase: state.phase } }));
    const remaining = state.phase === "paused" ? state.remainingMs :
      ["prep", "work", "rest"].includes(state.phase) ? Math.max(0, state.deadline - Date.now()) : state.remainingMs;
    $("clockPhase").textContent = PHASE_LABELS[state.phase] || PHASE_LABELS.idle;
    const phaseElement = $("clockPhase");
    phaseElement.classList.remove("clock-phase--prep", "clock-phase--work", "clock-phase--rest", "clock-phase--paused", "clock-phase--finished", "clock-phase--idle");
    phaseElement.classList.add(`clock-phase--${state.phase}`);
    const fullscreenStage = $("clockFullscreenStage");
    for (const phase of ["prep", "work", "rest", "paused", "finished", "idle"]) {
      fullscreenStage.classList.toggle(`clock-fullscreen-stage--${phase}`, state.phase === phase);
    }
    $("clockTime").textContent = mmss(remaining);
    $("clockRound").textContent = state.phase === "finished" ? `${config.rounds} asaltos completados` : `Asalto ${Math.min(state.round, config.rounds)} de ${config.rounds}`;
    $("clockStart").disabled = !["idle", "finished"].includes(state.phase);
    $("clockPause").disabled = !["prep", "work", "rest"].includes(state.phase);
    $("clockResume").disabled = state.phase !== "paused";
    // Pausar permanece visible desde el inicio; solo se habilita durante una fase activa.
    $("clockPause").hidden = false;
    $("clockResume").hidden = state.phase !== "paused" && !fullscreen.open;
    $("clockNextRound").disabled = !["prep", "work", "rest"].includes(state.phase);
    for (const id of ["roundCount", "workMinutes", "restMinutes"]) $(id).disabled = !["idle", "finished"].includes(state.phase);
  }

  function stopTick() {
    if (state.timer !== null) clearInterval(state.timer);
    state.timer = null;
  }

  function beginPhase(phase, seconds) {
    state.phase = phase;
    state.remainingMs = seconds * 1000;
    state.deadline = Date.now() + state.remainingMs;
    render();
  }

  function finish() {
    stopTick();
    state.phase = "finished";
    state.soundSequence += 1;
    state.remainingMs = 0;
    state.pausedPhase = null;
    playWorkEnd();
    $("clockMessage").textContent = "Entrenamiento finalizado.";
    render();
  }

  function transition(now) {
    if (state.phase === "prep") {
      playWorkStart();
      beginPhase("work", config.workSeconds);
    } else if (state.phase === "work") {
      if (state.round >= config.rounds) { finish(); return; }
      playWorkEnd();
      if (config.restSeconds === 0) {
        state.round += 1;
        beginPhase("work", config.workSeconds);
      } else beginPhase("rest", config.restSeconds);
    } else if (state.phase === "rest") {
      playWorkStart();
      state.round += 1;
      beginPhase("work", config.workSeconds);
    }
  }

  function tick() {
    let guard = 0;
    const now = Date.now();
    while (["prep", "work", "rest"].includes(state.phase) && now >= state.deadline && guard++ < 50) {
      const oldDeadline = state.deadline;
      transition(now);
      if (state.phase === "finished") break;
      // Carry over the previous deadline to avoid extending a phase after delayed ticks.
      const phaseDuration = state.phase === "prep" ? PREP_SECONDS * 1000 : state.phase === "work" ? config.workSeconds * 1000 : config.restSeconds * 1000;
      if (["prep", "work", "rest"].includes(state.phase)) state.deadline = oldDeadline + phaseDuration;
    }
    render();
  }

  function start() {
    const error = readConfig();
    $("clockError").textContent = error;
    if (error) return;
    stopTick();
    state.soundSequence += 1;
    state.round = 1;
    $("clockMessage").textContent = "Cuenta previa de 10 segundos.";
    beginPhase("prep", PREP_SECONDS);
    state.timer = setInterval(tick, 100);
  }

  function nextPhase() {
    if (!["prep", "work", "rest"].includes(state.phase)) return;
    if (state.phase === "prep") {
      playWorkStart();
      beginPhase("work", config.workSeconds);
      return;
    }
    if (state.phase === "work") {
      if (state.round >= config.rounds) { finish(); return; }
      playWorkEnd();
      if (config.restSeconds > 0) {
        beginPhase("rest", config.restSeconds);
      } else {
        state.round += 1;
        beginPhase("work", config.workSeconds);
      }
      return;
    }
    // Desde descanso, pasar al trabajo del siguiente asalto.
    playWorkStart();
    state.round += 1;
    beginPhase("work", config.workSeconds);
  }

  function pause() {
    if (!["prep", "work", "rest"].includes(state.phase)) return;
    state.remainingMs = Math.max(0, state.deadline - Date.now());
    state.pausedPhase = state.phase;
    state.phase = "paused";
    stopTick(); render();
  }

  function resume() {
    if (state.phase !== "paused" || !state.pausedPhase) return;
    state.phase = state.pausedPhase;
    state.deadline = Date.now() + state.remainingMs;
    state.pausedPhase = null;
    state.timer = setInterval(tick, 100);
    render();
  }

  function restart() {
    stopTick();
    state.soundSequence += 1;
    const error = readConfig();
    $("clockError").textContent = error;
    if (error) { state.phase = "idle"; state.round = 1; state.remainingMs = config.workSeconds * 1000; render(); return; }
    state.phase = "idle"; state.round = 1; state.remainingMs = config.workSeconds * 1000;
    state.deadline = 0; state.pausedPhase = null;
    $("clockMessage").textContent = "Temporizador reiniciado. Pulsa Iniciar para comenzar la cuenta previa.";
    render();
  }

  $("clockStart").addEventListener("click", start);
  $("clockPause").addEventListener("click", pause);
  $("clockResume").addEventListener("click", resume);
  $("clockRestart").addEventListener("click", restart);
  $("clockNextRound").addEventListener("click", nextPhase);
  for (const id of ["roundCount", "workMinutes", "restMinutes"]) $(id).addEventListener("change", () => {
    if (!["idle", "finished"].includes(state.phase)) return;
    const error = readConfig(); $("clockError").textContent = error;
    if (!error) restart();
  });
  $("clockFullscreenOpen").addEventListener("click", openFullscreen);
  $("clockFullscreenClose").addEventListener("click", closeFullscreen);
  window.addEventListener?.("resize", applyAutomaticOrientation, { passive: true });
  window.addEventListener?.("orientationchange", applyAutomaticOrientation, { passive: true });
  document.addEventListener("fullscreenchange", () => {
    if (fullscreen.open && document.fullscreenElement !== $("clockFullscreen")) restoreFromFullscreen();
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && fullscreen.open && !document.fullscreenElement) restoreFromFullscreen();
  });

  readConfig();
  state.remainingMs = config.workSeconds * 1000;
  render();
})();
