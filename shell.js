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

  // Registro PWA: requiere HTTPS o localhost; el fallo no bloquea los módulos.
  if (typeof navigator !== "undefined" && "serviceWorker" in navigator && window.isSecureContext) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./service-worker.js", { scope: "./" })
        .catch((error) => console.warn("No se pudo registrar el Service Worker.", error));
    }, { once: true });
  }

  // La aplicación siempre comienza en el menú; no se reinicia el estado de los módulos.
  showView("home", null);
})();
