(() => {
  "use strict";

  const homeMenu = document.getElementById("homeMenu");
  const trainingModule = document.getElementById("trainingModule");
  const boxingModule = document.getElementById("boxingModule");
  const trainingStatus = document.getElementById("status");
  const controls = {
    openTraining: document.getElementById("openTrainingButton"),
    openBoxing: document.getElementById("openBoxingButton"),
    trainingHome: document.getElementById("trainingHomeButton"),
    boxingHome: document.getElementById("boxingHomeButton")
  };

  function showView(name, focusTarget) {
    const isHome = name === "home";
    const isTraining = name === "training";
    homeMenu.hidden = !isHome;
    trainingModule.hidden = !isTraining;
    boxingModule.hidden = !(name === "boxing");
    if (trainingStatus) trainingStatus.hidden = !isTraining;
    if (focusTarget) focusTarget.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }

  controls.openTraining.addEventListener("click", () => showView("training", controls.trainingHome));
  controls.openBoxing.addEventListener("click", () => showView("boxing", controls.boxingHome));
  controls.trainingHome.addEventListener("click", () => showView("home", controls.openTraining));
  controls.boxingHome.addEventListener("click", () => showView("home", controls.openBoxing));

  // Actualizaciones PWA: detectar y preparar; instalar solo cuando el usuario lo solicite.
  if (typeof navigator !== "undefined" && "serviceWorker" in navigator && window.isSecureContext) {
    let updatePending = false;
    let reloadScheduled = false;
    let waitingWorker = null;
    const notice = document.getElementById("updateNotice");
    const noticeTitle = document.getElementById("updateNoticeTitle");
    const noticeMessage = document.getElementById("updateNoticeMessage");
    const updateNow = document.getElementById("updateNowButton");
    const updateLater = document.getElementById("updateLaterButton");

    function clockIsActive() {
      const phase = document.getElementById("clockPhase")?.textContent || "";
      return ["PREPÁRATE", "TRABAJO", "DESCANSO", "PAUSADO"].includes(phase.trim());
    }

    function showUpdateNotice(worker) {
      waitingWorker = worker;
      updatePending = true;
      if (notice) notice.hidden = false;
      if (noticeTitle) noticeTitle.textContent = "Nueva versión disponible";
      if (noticeMessage) noticeMessage.textContent = clockIsActive()
        ? "La actualización está lista. Se aplicará cuando finalice el temporizador."
        : "Hay una actualización lista. Pulsa «Actualizar ahora» para instalarla.";
      if (updateNow) updateNow.disabled = clockIsActive();
    }

    function reloadWhenSafe() {
      if (!updatePending || reloadScheduled || clockIsActive()) return;
      reloadScheduled = true;
      window.location.reload();
    }

    updateNow?.addEventListener("click", () => {
      if (!waitingWorker) return;
      if (clockIsActive()) {
        if (noticeMessage) noticeMessage.textContent = "Termina o reinicia el temporizador antes de actualizar para no interrumpir la sesión.";
        if (updateNow) updateNow.disabled = true;
        return;
      }
      updateNow.disabled = true;
      if (noticeMessage) noticeMessage.textContent = "Instalando actualización…";
      waitingWorker.postMessage({ type: "SKIP_WAITING" });
    });
    updateLater?.addEventListener("click", () => {
      if (notice) notice.hidden = true;
    });

    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (updatePending) reloadWhenSafe();
    });
    window.addEventListener("boxing-clock-state", () => {
      if (updatePending && !clockIsActive()) {
        if (noticeMessage) noticeMessage.textContent = "La actualización está lista. Pulsa «Actualizar ahora» para aplicarla.";
        if (updateNow) updateNow.disabled = false;
      }
    });

    async function checkForUpdate(registration) {
      try { await registration.update(); }
      catch (error) { console.info("Comprobación de actualización no disponible.", error); }
      if (registration.waiting && navigator.serviceWorker.controller) showUpdateNotice(registration.waiting);
    }

    function observeRegistration(registration) {
      if (registration.waiting && navigator.serviceWorker.controller) showUpdateNotice(registration.waiting);
      registration.addEventListener("updatefound", () => {
        const installing = registration.installing;
        if (!installing) return;
        installing.addEventListener("statechange", () => {
          if (installing.state === "installed" && navigator.serviceWorker.controller && registration.waiting) {
            showUpdateNotice(registration.waiting);
          }
        });
      });
    }

    window.addEventListener("load", async () => {
      try {
        const registration = await navigator.serviceWorker.register("./service-worker.js", {
          scope: "./", updateViaCache: "none"
        });
        observeRegistration(registration);
        await checkForUpdate(registration);
        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState === "visible" && navigator.onLine) checkForUpdate(registration);
        });
        window.addEventListener("focus", () => { if (navigator.onLine) checkForUpdate(registration); });
        window.addEventListener("online", () => checkForUpdate(registration));
        window.setInterval(() => {
          if (document.visibilityState === "visible" && navigator.onLine) checkForUpdate(registration);
        }, 5 * 60 * 1000);
      } catch (error) { console.warn("No se pudo registrar el Service Worker.", error); }
    }, { once: true });
  }

  // La aplicación siempre comienza en el menú; no se reinicia el estado de los módulos.
  showView("home", null);
})();
