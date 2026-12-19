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

  // Actualizaciones PWA: buscar versiones nuevas al abrir, volver al primer plano
  // y periódicamente. No recargar durante un asalto para no interrumpir el cronómetro.
  if (typeof navigator !== "undefined" && "serviceWorker" in navigator && window.isSecureContext) {
    let updatePending = false;
    let reloadScheduled = false;

    function clockIsActive() {
      const phase = document.getElementById("clockPhase")?.textContent || "";
      const activeLabels = ["PREPÁRATE", "TRABAJO", "DESCANSO", "PAUSADO"];
      return activeLabels.includes(phase.trim());
    }

    function reloadWhenSafe() {
      if (!updatePending || reloadScheduled || clockIsActive()) return;
      reloadScheduled = true;
      window.location.reload();
    }

    navigator.serviceWorker.addEventListener("controllerchange", () => {
      updatePending = true;
      reloadWhenSafe();
    });
    window.addEventListener("boxing-clock-state", (event) => {
      if (["idle", "finished"].includes(event.detail?.phase)) reloadWhenSafe();
    });

    async function checkForUpdate(registration) {
      try {
        await registration.update();
      } catch (error) {
        // La aplicación continúa operativa offline; se reintentará al recuperar conexión.
        console.info("Comprobación de actualización no disponible.", error);
      }
    }

    window.addEventListener("load", async () => {
      try {
        const registration = await navigator.serviceWorker.register("./service-worker.js", {
          scope: "./",
          updateViaCache: "none"
        });
        await checkForUpdate(registration);
        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState === "visible" && navigator.onLine) checkForUpdate(registration);
        });
        window.addEventListener("focus", () => {
          if (navigator.onLine) checkForUpdate(registration);
        });
        window.addEventListener("online", () => checkForUpdate(registration));
        window.setInterval(() => {
          if (document.visibilityState === "visible" && navigator.onLine) checkForUpdate(registration);
        }, 5 * 60 * 1000);
      } catch (error) {
        console.warn("No se pudo registrar el Service Worker.", error);
      }
    }, { once: true });
  }

  // La aplicación siempre comienza en el menú; no se reinicia el estado de los módulos.
  showView("home", null);
})();
