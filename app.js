(() => {
  const $ = id => document.getElementById(id);
  const state = { students: [], exercises: [], records: [], skipped: [], phase: "setup", studentIndex: 0, exerciseIndex: 0 };
  const STORAGE_KEY = "control-circuitos-v1";
  const LIMITS = { students: 500, exercises: 100, titleLength: 100, nameLength: 80 };
  let storageBlocked = false;
  let recoveryRaw = null;

  function showStorageMessage(message) {
    const node = $("storageMessage");
    if (node) node.textContent = message;
  }

  function downloadText(filename, text, type = "application/json") {
    const blob = new Blob([text], { type });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url; link.download = filename;
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportBackup() {
    if (storageBlocked && recoveryRaw === null) {
      showStorageMessage("No se puede generar un respaldo fiable porque el almacenamiento no se pudo leer. No se ha modificado el dato existente.");
      return;
    }
    if (recoveryRaw !== null) {
      downloadText("control-circuitos-recuperacion.txt", recoveryRaw, "text/plain;charset=utf-8");
      showStorageMessage("Se descargó el contenido original de almacenamiento para recuperación. No lo edites antes de conservar una copia.");
      return;
    }
    const data = {
      format: "control-circuitos-backup", version: 1, exportedAt: new Date().toISOString(),
      students: state.students, exercises: state.exercises, records: state.records, skipped: state.skipped,
      phase: state.phase, studentIndex: state.studentIndex, exerciseIndex: state.exerciseIndex,
      sessionTitle: $("sessionTitle").value, sessionDate: $("sessionDate").value, sessionTime: $("sessionTime").value
    };
    downloadText("control-circuitos-respaldo.json", JSON.stringify(data, null, 2));
    showStorageMessage("Respaldo JSON descargado. Conserva el archivo en un lugar seguro.");
  }
  const today = new Date();
  const dateLocal = `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,"0")}-${String(today.getDate()).padStart(2,"0")}`;
  $("sessionDate").value = dateLocal;
  $("sessionTime").value = `${String(today.getHours()).padStart(2,"0")}:${String(today.getMinutes()).padStart(2,"0")}`;

  function save() {
    const data = {
      students: state.students, exercises: state.exercises, records: state.records, skipped: state.skipped,
      phase: state.phase, studentIndex: state.studentIndex, exerciseIndex: state.exerciseIndex,
      sessionTitle: $("sessionTitle").value, sessionDate: $("sessionDate").value, sessionTime: $("sessionTime").value
    };
    if (storageBlocked) {
      showStorageMessage("Guardado bloqueado para proteger los datos existentes. Descarga el respaldo de recuperación y recarga la aplicación antes de continuar.");
      return false;
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      showStorageMessage("");
      return true;
    } catch (error) {
      showStorageMessage("No se pudieron guardar los cambios en este navegador. Libera espacio o exporta un respaldo antes de continuar.");
      return false;
    }
  }
  function restore() {
    let raw;
    try {
      raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
    } catch (_) {
      storageBlocked = true;
      showStorageMessage("No se pudo leer el almacenamiento local. No se guardarán cambios para evitar sobrescribir datos.");
      return;
    }
    try {
      const data = JSON.parse(raw);
      if (!data || !Array.isArray(data.students) || !Array.isArray(data.exercises) || !Array.isArray(data.records)) throw new Error("Estructura inválida");
      if (data.students.length > LIMITS.students || data.exercises.length > LIMITS.exercises || data.records.length > LIMITS.students * LIMITS.exercises) throw new Error("Se superaron los límites permitidos");
      if (data.students.some(v => typeof v !== "string" || !v.trim() || v.length > LIMITS.nameLength) ||
          data.exercises.some(v => typeof v !== "string" || !v.trim() || v.length > LIMITS.nameLength)) throw new Error("Nombres inválidos");
      const unique = list => new Set(list.map(v => v.toLocaleLowerCase())).size === list.length;
      if (!unique(data.students) || !unique(data.exercises)) throw new Error("Hay nombres duplicados");
      // Treat localStorage as untrusted input: it can be edited by the user or by other scripts
      // running on the same origin. Accept only bounded strings and valid result objects.
      const students = data.students;
      const exercises = data.exercises;
      const validRecords = data.records;
      const validSkipped = data.skipped === undefined ? [] : data.skipped;
      if (!Array.isArray(validSkipped) || validSkipped.length > LIMITS.students * LIMITS.exercises) throw new Error("Lista de ausencias inválida");
      const pairs = new Set();
      for (const r of validRecords) {
        if (!r || typeof r !== "object" || !students.includes(r.student) || !exercises.includes(r.exercise) || !Number.isSafeInteger(r.value) || r.value < 0) throw new Error("Registro inválido");
        const key = JSON.stringify([r.student, r.exercise]);
        if (pairs.has(key)) throw new Error("Hay registros duplicados para un alumno y ejercicio");
        pairs.add(key);
      }
      for (const skipped of validSkipped) {
        if (!skipped || typeof skipped !== "object" || !students.includes(skipped.student) || !exercises.includes(skipped.exercise)) throw new Error("Ausencia inválida");
        const key = JSON.stringify([skipped.student, skipped.exercise]);
        if (pairs.has(key)) throw new Error("Hay parejas duplicadas entre resultados y ausencias");
        pairs.add(key);
      }
      state.students = students;
      state.exercises = exercises;
      state.records = validRecords;
      state.skipped = validSkipped;
      state.phase = ["setup","measure","complete"].includes(data.phase) ? data.phase : "setup";
      state.studentIndex = Number.isInteger(data.studentIndex) && data.studentIndex >= 0 && data.studentIndex < Math.max(1, students.length) ? data.studentIndex : 0;
      state.exerciseIndex = Number.isInteger(data.exerciseIndex) && data.exerciseIndex >= 0 && data.exerciseIndex < Math.max(1, exercises.length) ? data.exerciseIndex : 0;
      if (typeof data.sessionTitle === "string") $("sessionTitle").value = data.sessionTitle.slice(0, 100);
      if (typeof data.sessionDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(data.sessionDate)) $("sessionDate").value = data.sessionDate;
      if (typeof data.sessionTime === "string" && /^\d{2}:\d{2}$/.test(data.sessionTime)) $("sessionTime").value = data.sessionTime;
      // Ignore impossible or inconsistent restored workflows rather than rendering them.
      const accounted = state.records.length + state.skipped.length;
      if (!students.length || !exercises.length || (state.phase === "complete" && accounted !== students.length * exercises.length)) state.phase = "setup";
      if (state.phase === "measure" && accounted >= students.length * exercises.length) state.phase = "complete";
    } catch (error) {
      storageBlocked = true;
      recoveryRaw = raw;
      showStorageMessage("Los datos guardados están dañados o no cumplen las reglas actuales. No se sobrescribirán. Usa «Descargar respaldo» para conservar el contenido original y revisarlo.");
    }
  }
  function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
  function recordFor(student, exercise) { return state.records.find(r => r.student === student && r.exercise === exercise); }
  function skippedFor(student, exercise) { return state.skipped.some(r => r.student === student && r.exercise === exercise); }
  function advanceMeasurement() {
    if (state.studentIndex < state.students.length - 1) state.studentIndex++;
    else if (state.exerciseIndex < state.exercises.length - 1) { state.studentIndex = 0; state.exerciseIndex++; }
    else state.phase = "complete";
  }
  function renderNames(listId, items, type) {
    const list = $(listId);
    list.innerHTML = "";
    items.forEach((name, i) => {
      const li = document.createElement("li");
      const index = document.createElement("span"); index.className = "list-index"; index.textContent = String(i + 1);
      const label = document.createElement("span"); label.className = "list-name"; label.textContent = name;
      const remove = document.createElement("button"); remove.type = "button"; remove.className = "remove"; remove.setAttribute("aria-label", `Eliminar ${name}`); remove.title = "Eliminar"; remove.textContent = "×";
      li.append(index, label, remove);
      remove.addEventListener("click", () => {
        if (state.phase !== "setup") return;
        if (type === "student") state.students.splice(i,1); else state.exercises.splice(i,1);
        save(); render();
      });
      list.appendChild(li);
    });
  }
  function renderSummary() {
    $("studentCount").textContent = state.students.length;
    $("exerciseCount").textContent = state.exercises.length;
    $("recordCount").textContent = `${state.records.length + state.skipped.length}/${state.students.length * state.exercises.length}`;
    $("status").textContent = state.phase === "setup" ? "Configuración" : state.phase === "measure" ? "En curso" : "Finalizado";
  }
  function renderMeasure() {
    const exercise = state.exercises[state.exerciseIndex];
    $("exercisePosition").textContent = state.exerciseIndex + 1;
    $("currentExercise").textContent = exercise || "";
    $("currentStudent").textContent = state.students[state.studentIndex] || "";
    const accounted = state.records.length + state.skipped.length;
    $("measureProgress").textContent = `${accounted} / ${state.students.length * state.exercises.length}`;
    $("progressBar").style.width = `${accounted / Math.max(1,state.students.length * state.exercises.length) * 100}%`;
    const list = $("measureStudentList"); list.innerHTML = "";
    state.students.forEach((student, i) => {
      const r = recordFor(student, exercise);
      const skipped = skippedFor(student, exercise);
      const li = document.createElement("li");
      if (r) li.classList.add("done");
      if (skipped) li.classList.add("absent");
      const marker = document.createElement("span"); marker.className = (r || skipped) ? "check" : "list-index"; marker.textContent = r ? "✓" : skipped ? "—" : String(i + 1);
      const label = document.createElement("span"); label.className = "list-name"; label.textContent = student;
      li.append(marker, label);
      if (r) { const result = document.createElement("strong"); result.textContent = String(r.value); li.appendChild(result); }
      else if (skipped) { const result = document.createElement("strong"); result.textContent = "Ausente"; li.appendChild(result); }
      else if (i === state.studentIndex) { const current = document.createElement("span"); current.className = "current-label"; current.textContent = "ACTUAL"; li.appendChild(current); }
      list.appendChild(li);
    });
  }
  function formatDate(date) {
    if (!date) return "";
    const parts = date.split("-");
    return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : date;
  }
  function renderResults() {
    $("resultTitle").textContent = $("sessionTitle").value.trim() || "Circuito de entrenamiento";
    $("resultDateTime").textContent = `Fecha: ${formatDate($("sessionDate").value)} · Hora: ${$("sessionTime").value}`;
    const table = $("resultsTable");
    table.innerHTML = "";
    const thead = document.createElement("thead");
    const hr = document.createElement("tr");
    ["Alumno", ...state.exercises].forEach(name => { const th = document.createElement("th"); th.textContent = name; hr.appendChild(th); });
    thead.appendChild(hr); table.appendChild(thead);
    const tbody = document.createElement("tbody");
    state.students.forEach(student => {
      const tr = document.createElement("tr");
      [student, ...state.exercises.map(exercise => {
        const r = recordFor(student, exercise); return r ? r.value : skippedFor(student, exercise) ? "Ausente" : "";
      })].forEach(value => { const td = document.createElement("td"); td.textContent = value; tr.appendChild(td); });
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
  }
  function render() {
    renderSummary();
    $("setupPanel").classList.toggle("hidden", state.phase !== "setup");
    $("measurePanel").classList.toggle("hidden", state.phase !== "measure");
    $("resultsPanel").classList.toggle("hidden", state.phase !== "complete");
    renderNames("studentList", state.students, "student");
    renderNames("exerciseList", state.exercises, "exercise");
    if (state.phase === "measure") renderMeasure();
    if (state.phase === "complete") renderResults();
    $("startButton").disabled = !state.students.length || !state.exercises.length;
    $("startButton").style.opacity = $("startButton").disabled ? ".5" : "1";
  }
  $("studentForm").addEventListener("submit", e => {
    e.preventDefault();
    const input = $("studentInput"), name = input.value.trim();
    $("setupError").textContent = "";
    if (!name) return;
    if (state.students.length >= LIMITS.students) { $("setupError").textContent = `El límite es de ${LIMITS.students} alumnos.`; return; }
    if (name.length > LIMITS.nameLength) { $("setupError").textContent = `El nombre no puede superar ${LIMITS.nameLength} caracteres.`; return; }
    if (state.students.some(s => s.toLocaleLowerCase() === name.toLocaleLowerCase())) { $("setupError").textContent = "Ese alumno ya está registrado."; return; }
    state.students.push(name); input.value = ""; save(); render(); input.focus();
  });
  $("exerciseForm").addEventListener("submit", e => {
    e.preventDefault();
    const input = $("exerciseInput"), name = input.value.trim();
    $("setupError").textContent = "";
    if (!name) return;
    if (state.exercises.length >= LIMITS.exercises) { $("setupError").textContent = `El límite es de ${LIMITS.exercises} ejercicios.`; return; }
    if (name.length > LIMITS.nameLength) { $("setupError").textContent = `El nombre no puede superar ${LIMITS.nameLength} caracteres.`; return; }
    if (state.exercises.some(s => s.toLocaleLowerCase() === name.toLocaleLowerCase())) { $("setupError").textContent = "Ese ejercicio ya está registrado."; return; }
    state.exercises.push(name); input.value = ""; save(); render(); input.focus();
  });
  $("startButton").addEventListener("click", () => {
    $("setupError").textContent = "";
    if (!state.students.length || !state.exercises.length) { $("setupError").textContent = "Agrega al menos un alumno y un ejercicio."; return; }
    if ((state.records.length || state.skipped.length) && !confirm("Ya existen resultados o ausencias guardados. ¿Descartarlos e iniciar una medición nueva?")) return;
    state.records = []; state.skipped = []; state.studentIndex = 0; state.exerciseIndex = 0; state.phase = "measure";
    $("resultInput").value = ""; $("measureError").textContent = ""; save(); render();
    $("resultInput").focus();
  });
  $("measurementForm").addEventListener("submit", e => {
    e.preventDefault();
    const raw = $("resultInput").value;
    const value = Number(raw);
    if (raw.trim() === "" || !Number.isFinite(value) || value < 0 || !Number.isInteger(value)) {
      $("measureError").textContent = "Introduce un número entero igual o mayor que cero."; return;
    }
    const student = state.students[state.studentIndex], exercise = state.exercises[state.exerciseIndex];
    if (recordFor(student, exercise) || skippedFor(student, exercise)) { $("measureError").textContent = "Este alumno ya fue procesado para el ejercicio actual."; return; }
    state.records.push({student, exercise, value});
    $("measureError").textContent = "";
    advanceMeasurement();
    $("resultInput").value = ""; save(); render();
    if (state.phase === "measure") $("resultInput").focus();
  });
  $("skipStudentButton").addEventListener("click", () => {
    if (state.phase !== "measure") return;
    const student = state.students[state.studentIndex], exercise = state.exercises[state.exerciseIndex];
    if (!student || !exercise) return;
    if (recordFor(student, exercise) || skippedFor(student, exercise)) {
      $("measureError").textContent = "Este alumno ya fue procesado para el ejercicio actual.";
      return;
    }
    if (!confirm(`¿Marcar a ${student} como ausente en «${exercise}» y continuar?`)) return;
    state.skipped.push({ student, exercise });
    $("measureError").textContent = "";
    $("resultInput").value = "";
    advanceMeasurement(); save(); render();
    if (state.phase === "measure") $("resultInput").focus();
  });
  $("cancelButton").addEventListener("click", () => {
    if (!confirm("¿Cancelar la medición? Se perderán los resultados de esta sesión.")) return;
    state.records = []; state.skipped = []; state.studentIndex = 0; state.exerciseIndex = 0; state.phase = "setup"; save(); render();
  });
  $("csvButton").addEventListener("click", async () => {
    const rows = [
      [$("sessionTitle").value.trim() || "Circuito de entrenamiento"],
      [`Fecha: ${formatDate($("sessionDate").value)}`, `Hora: ${$("sessionTime").value}`],
      ["Alumno", ...state.exercises],
      ...state.students.map(s => [s, ...state.exercises.map(e => { const r = recordFor(s,e); return r ? r.value : skippedFor(s,e) ? "Ausente" : ""; })])
    ];
    // Prevent spreadsheet formula injection when the copied data is pasted into Excel/Sheets.
    const safeCell = cell => {
      let text = String(cell).replace(/[\t\r\n]/g, " ");
      if (/^[\s]*[=+\-@]/.test(text)) text = "'" + text;
      return text;
    };
    const text = rows.map(row => row.map(safeCell).join("\t")).join("\n");
    try {
      await navigator.clipboard.writeText(text);
      $("exportMessage").textContent = "Tabla copiada. Puedes pegarla en Excel, Word o un documento.";
    } catch (_) {
      const area = document.createElement("textarea"); area.value = text; document.body.appendChild(area); area.select();
      const ok = document.execCommand("copy"); area.remove();
      $("exportMessage").textContent = ok ? "Tabla copiada. Puedes pegarla en Excel o Word." : "No se pudo copiar automáticamente. Selecciona y copia los datos manualmente.";
    }
  });
  $("pdfButton").addEventListener("click", () => window.print());
  $("backupButton").addEventListener("click", exportBackup);
  $("newSessionButton").addEventListener("click", () => {
    if (!confirm("¿Iniciar una nueva sesión? Se conservarán los alumnos y ejercicios, pero se borrarán los resultados actuales.")) return;
    state.records = []; state.skipped = []; state.studentIndex = 0; state.exerciseIndex = 0; state.phase = "setup";
    const now = new Date();
    $("sessionDate").value = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,"0")}-${String(now.getDate()).padStart(2,"0")}`;
    $("sessionTime").value = `${String(now.getHours()).padStart(2,"0")}:${String(now.getMinutes()).padStart(2,"0")}`;
    save(); render();
  });
  ["sessionTitle","sessionDate","sessionTime"].forEach(id => $(id).addEventListener("change", save));
  restore(); render();
})();
