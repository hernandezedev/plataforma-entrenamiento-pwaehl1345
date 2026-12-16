(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const config = { rounds: 3, workSeconds: 180, restSeconds: 60 };
  const state = { phase: "idle", round: 1, remainingMs: 180000, deadline: 0, timer: null, pausedPhase: null, audio: null };
  const PREP_SECONDS = 10;
  const PHASE_LABELS = { idle: "LISTO PARA COMENZAR", prep: "PREPÁRATE", work: "TRABAJO", rest: "DESCANSO", paused: "PAUSADO", finished: "FINALIZADO" };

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

  function ring(frequency = 880, duration = 0.32) {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!state.audio) state.audio = new AudioCtx();
      if (state.audio.state === "suspended") state.audio.resume();
      const oscillator = state.audio.createOscillator();
      const gain = state.audio.createGain();
      oscillator.type = "sine";
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, state.audio.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.22, state.audio.currentTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, state.audio.currentTime + duration);
      oscillator.connect(gain); gain.connect(state.audio.destination);
      oscillator.start(); oscillator.stop(state.audio.currentTime + duration + 0.03);
    } catch (_) {
      $("clockMessage").textContent = "El navegador no permitió reproducir el aviso sonoro. Mantén la aplicación abierta y revisa los permisos de audio del navegador.";
    }
  }

  function render() {
    const remaining = state.phase === "paused" ? state.remainingMs :
      ["prep", "work", "rest"].includes(state.phase) ? Math.max(0, state.deadline - Date.now()) : state.remainingMs;
    $("clockPhase").textContent = PHASE_LABELS[state.phase] || PHASE_LABELS.idle;
    $("clockTime").textContent = mmss(remaining);
    $("clockRound").textContent = state.phase === "finished" ? `${config.rounds} asaltos completados` : `Asalto ${Math.min(state.round, config.rounds)} de ${config.rounds}`;
    $("clockStart").disabled = !["idle", "finished"].includes(state.phase);
    $("clockPause").disabled = !["prep", "work", "rest"].includes(state.phase);
    $("clockResume").disabled = state.phase !== "paused";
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
    state.remainingMs = 0;
    state.pausedPhase = null;
    ring(660, 0.65);
    $("clockMessage").textContent = "Entrenamiento finalizado.";
    render();
  }

  function transition(now) {
    if (state.phase === "prep") {
      ring(880, 0.28);
      beginPhase("work", config.workSeconds);
    } else if (state.phase === "work") {
      ring(660, 0.4);
      if (state.round >= config.rounds) { finish(); return; }
      if (config.restSeconds === 0) {
        state.round += 1;
        beginPhase("work", config.workSeconds);
      } else beginPhase("rest", config.restSeconds);
    } else if (state.phase === "rest") {
      ring(880, 0.28);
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
    state.round = 1;
    // Construct/resume audio in direct response to the user's click.
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx && !state.audio) state.audio = new AudioCtx();
      if (state.audio && state.audio.state === "suspended") state.audio.resume();
    } catch (_) { /* render and timer remain usable without audio */ }
    $("clockMessage").textContent = "Cuenta previa de 10 segundos.";
    beginPhase("prep", PREP_SECONDS);
    state.timer = setInterval(tick, 100);
  }

  function skipToNextRound() {
    if (!["prep", "work", "rest"].includes(state.phase)) return;
    if (state.round >= config.rounds) {
      finish();
      $("clockMessage").textContent = "Último asalto omitido. Temporizador finalizado.";
      return;
    }
    state.round += 1;
    ring(880, 0.28);
    $("clockMessage").textContent = "Se omitió el resto de la fase actual. Comienza el siguiente asalto.";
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
  $("clockNextRound").addEventListener("click", skipToNextRound);
  for (const id of ["roundCount", "workMinutes", "restMinutes"]) $(id).addEventListener("change", () => {
    if (!["idle", "finished"].includes(state.phase)) return;
    const error = readConfig(); $("clockError").textContent = error;
    if (!error) restart();
  });
  readConfig();
  state.remainingMs = config.workSeconds * 1000;
  render();
})();
