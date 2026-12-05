"use strict";

const $ = id => document.getElementById(id);
const storageKey = "proxmark3-campana-v2";
const history = [];
let cursor = 0;
let active = 0;
let step = 0;
let hints = 0;
let state;

function loadScores() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey)) || {};
    return Object.fromEntries(Object.entries(saved).filter(([id, value]) =>
      /^[0-5]$/.test(id) && Number.isInteger(value) && value >= 1 && value <= 3));
  } catch {
    return {};
  }
}
const scores = loadScores();

const tags = {
  none: { label: "Sin etiqueta" },
  lf: { label: "Ficha A · Inventario", band: "lf", family: "EM410x · 125 kHz", id: "DEMO-A" },
  text: { label: "Ficha B · Nota", band: "hf", family: "NTAG213 · NFC-A · Tipo 2", id: "DEMO-B" },
  vicinity: { label: "Ficha C · Estantería", band: "hf", family: "ISO 15693 · NFC-V · Tipo 5", id: "DEMO-C" },
  locked: { label: "Ficha D · Archivo sellado", band: "hf", family: "NTAG213 · NFC-A · Tipo 2", id: "DEMO-D" }
};

const descriptions = {
  "hw version": "Consulta la versión de referencia del banco.",
  "lf search": "Busca etiquetas LF conocidas.",
  "hf search": "Busca etiquetas HF conocidas.",
  "hf 14a info": "Identifica una etiqueta NFC-A.",
  "hf mfu info": "Identifica una Ultralight o NTAG.",
  "hf mfu ndefread": "Lee registros NDEF de una etiqueta compatible.",
  "lab report LF|HF": "Documenta la banda de la ficha A.",
  "lab report TEXTO": "Documenta el texto que has recuperado.",
  "lab write TEXTO": "Escribe un texto ficticio en una etiqueta compatible.",
  "lab policy": "Consulta la política activa del controlador ficticio.",
  "lab inspect": "Inspecciona la configuración del lector ficticio.",
  "lab measure": "Mide el acoplamiento bajo las condiciones elegidas.",
  "lab access garaje|almacen": "Solicita acceso al controlador ficticio.",
  "lab enroll": "Da de alta la credencial ficticia con permiso de garaje.",
  "lab revoke": "Revoca la credencial emitida.",
  "clear": "Limpia la pantalla de la terminal."
};

const missions = [
  ["Identificar", "Han mezclado tres etiquetas de inventario. Usa evidencia de ambas bandas y registra la clasificación de la ficha A.", [
    ["Detecta una ficha HF", "Coloca la ficha C y ejecuta hf search.", "hf-other"],
    ["Identifica la ficha A", "Coloca la ficha A y ejecuta lf search.", "lf"],
    ["Registra su banda", "Puedes escribir lab report LF en la terminal.", "report-lf"]
  ]],
  ["Leer", "Una etiqueta de mensajería guarda la referencia de un envío. Identifica el chip, recupera el registro y transcribe el valor exacto.", [
    ["Inspecciona la ficha B", "La ficha de la nota responde a hf mfu info o hf 14a info.", "mfu"],
    ["Lee el NDEF", "Usa hf mfu ndefread con la ficha B.", "read"],
    ["Entrega el texto exacto", "Usa lab report seguido del texto mostrado.", "report-text"]
  ]],
  ["Escribir", "El archivo sellado debe quedar protegido. Demuestra que rechaza cambios, escribe Ruta verde en la ficha de trabajo y verifica la escritura.", [
    ["Comprueba el bloqueo de la ficha D", "Selecciona la ficha D y prueba lab write Ruta verde.", "locked"],
    ["Actualiza la ficha B", "Cambia a la ficha B y usa lab write Ruta verde.", "write"],
    ["Relee el mensaje guardado", "Con la ficha B, ejecuta hf mfu ndefread.", "verify"]
  ]],
  ["Evaluar", "Revisa un controlador de acceso que todavía usa una identidad pública. Lee su política y elige una mejora defensiva.", [
    ["Consulta la política vigente", "Ejecuta lab policy.", "policy"],
    ["Selecciona un diseño de autorización", "Exige autenticación y permiso, y conserva el registro de acceso.", "decision"]
  ]],
  ["Garaje", "El encargado ha autorizado un alta temporal para una sola puerta. Comprueba los permisos, emite la credencial y ensaya su revocación.", [
    ["Verifica la denegación previa al alta", "Solicita lab access garaje.", "unissued"],
    ["Emite una credencial autorizada", "El alta del ejercicio se ejecuta con lab enroll.", "enroll"],
    ["Comprueba el permiso de garaje", "Solicita lab access garaje.", "permit"],
    ["Prueba la puerta fuera de alcance", "Solicita lab access almacen.", "wrong-door"],
    ["Revoca la credencial", "Ejecuta lab revoke.", "revoke"],
    ["Verifica la denegación final", "Vuelve a solicitar lab access garaje.", "revoked"]
  ]],
  ["Diagnóstico", "La ficha A funciona de forma intermitente. Antes de concluir que falla, mide el banco, corrige el montaje y repite la búsqueda.", [
    ["Inspecciona el montaje", "Ejecuta lab inspect.", "inspect"],
    ["Registra el acoplamiento deficiente", "Coloca la ficha A y ejecuta lab measure con el montaje inicial.", "weak"],
    ["Corrige el montaje y repite la medida", "Selecciona Cerca y centrada y ejecuta lab measure.", "strong"],
    ["Repite la búsqueda LF", "Con la ficha A centrada, ejecuta lf search.", "lf"]
  ]]
];

function makeButton(label, action) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.addEventListener("click", action);
  return button;
}

function log(message) {
  const line = document.createElement("div");
  line.textContent = message;
  $("log").append(line);
  if ($("log").childElementCount > 100) $("log").firstElementChild.remove();
  $("log").scrollTop = $("log").scrollHeight;
}

function render() {
  const objectives = missions[active][2];
  $("progress").textContent = Object.keys(scores).length + " / " + missions.length +
    " misiones completadas · " + Object.values(scores).reduce((sum, score) => sum + score, 0) +
    " / " + missions.length * 3 + " estrellas";
  for (const [index, button] of [...$("missions").children].entries()) {
    button.setAttribute("aria-pressed", index === active);
    button.textContent = missions[index][0] + (scores[index] ? " · " + "★".repeat(scores[index]) : "");
  }
  $("objectives").replaceChildren();
  objectives.forEach(([label], index) => {
    const item = document.createElement("li");
    item.textContent = (index < step ? "✓ " : index === step ? "→ " : "○ ") + label;
    if (index === step) item.setAttribute("aria-current", "step");
    $("objectives").append(item);
  });
  $("hint").disabled = step === objectives.length;
  $("next").hidden = step !== objectives.length || active === missions.length - 1;
  $("choices").hidden = active !== 3 || step !== 1;
}

function earn(event) {
  const goals = missions[active][2];
  if (goals[step]?.[2] !== event) return;
  step++;
  $("hint-text").textContent = "";
  $("feedback").textContent = "Evidencia registrada.";
  if (step === goals.length) {
    const stars = Math.max(1, 3 - hints);
    scores[active] = Math.max(scores[active] || 0, stars);
    try { localStorage.setItem(storageKey, JSON.stringify(scores)); } catch {}
    $("feedback").textContent = "Expediente cerrado · " + stars + " / 3 estrellas en este intento.";
  }
  render();
}

function start(index) {
  active = index;
  step = hints = 0;
  state = {
    note: ["Turno ámbar", "Caja norte", "Banco azul"][Math.floor(Math.random() * 3)],
    credential: "unissued",
    hinted: new Set()
  };
  $("mission").textContent = missions[index][0];
  $("brief").textContent = missions[index][1];
  $("tag").value = "none";
  $("placement").value = index === 5 ? "far" : "near";
  $("feedback").textContent = "";
  $("hint-text").textContent = "";
  $("log").replaceChildren();
  $("cmd").value = "";
  log("Banco virtual listo. Escribe help para consultar los comandos.");
  render();
}

function search(band, tag) {
  if (!tag.band) return "Lector vacío. Coloca una ficha.";
  if (tag.band !== band) return "Sin coincidencias en esta banda. Prueba la otra banda.";
  if ($("placement").value === "far") return "La señal es demasiado débil. Revisa el montaje.";
  if (tag === tags.vicinity) earn("hf-other");
  if (tag === tags.lf) earn("lf");
  return "Detectada: " + tag.family + " · " + tag.id;
}

function readNdef(tag) {
  if (tag === tags.locked) return "Registro de texto (es): Archivo de control.";
  if (tag !== tags.text) return "Coloca una ficha NDEF compatible.";
  earn("read");
  if (state.note === "Ruta verde") earn("verify");
  return "Registro de texto (es): " + state.note;
}

function writeText(tag, value) {
  if (active !== 2) return "La escritura está disponible en la misión Escribir.";
  if (!value || new TextEncoder().encode(value).length > 32) return "Introduce entre 1 y 32 bytes de texto.";
  if (tag === tags.locked) {
    earn("locked");
    return "Escritura denegada: archivo sellado. Su contenido se conserva.";
  }
  if (tag !== tags.text) return "Coloca la ficha de trabajo B.";
  state.note = value;
  if (value === "Ruta verde") earn("write");
  return "Texto guardado. Vuelve a leer para verificar el valor.";
}

function garage(command) {
  if (active !== 4) return "Controlador disponible en la misión Garaje.";
  if (command === "lab enroll") {
    if (step !== 1) return "Para cursar el alta, documenta primero la denegación inicial.";
    state.credential = "active";
    earn("enroll");
    return "Alta registrada · GARAJE-DEMO-01 · Permiso: garaje.";
  }
  if (command === "lab revoke") {
    if (step !== 4) return "Verifica los permisos de ambas puertas antes de revocar.";
    state.credential = "revoked";
    earn("revoke");
    return "Revocación confirmada por el controlador.";
  }
  const door = command.slice(11).trim() || "garaje";
  if (door !== "garaje" && door !== "almacen") return "Usa garaje o almacen.";
  if (state.credential === "unissued") {
    if (door === "garaje") earn("unissued");
    return "Denegado: falta el alta.";
  }
  if (state.credential === "revoked") {
    if (door === "garaje") earn("revoked");
    return "Denegado: credencial revocada.";
  }
  if (door === "almacen") {
    earn("wrong-door");
    return "Denegado: la credencial carece de permiso para almacén.";
  }
  earn("permit");
  return "Autorizado: permiso activo para garaje.";
}

function execute(command) {
  const tag = tags[$("tag").value];
  const cmd = command.toLowerCase();
  if (cmd === "help") return Object.keys(descriptions).join("\n");
  if (cmd.startsWith("help ")) {
    const name = cmd.slice(5);
    const key = Object.keys(descriptions).find(entry => entry.toLowerCase() === name ||
      entry.toLowerCase().startsWith(name + " "));
    return key ? key + " · " + descriptions[key] : "Comando fuera del temario.";
  }
  if (cmd === "hw version") return "Banco virtual · Referencia Iceman v4.23346";
  if (cmd === "lf search" || cmd === "hf search") return search(cmd.slice(0, 2), tag);
  if (cmd === "hf mfu info" || cmd === "hf 14a info") {
    if (tag !== tags.text && tag !== tags.locked) return "Se necesita una ficha NFC-A compatible.";
    if (tag === tags.text) earn("mfu");
    return tag.family + " · " + tag.id;
  }
  if (cmd === "hf mfu ndefread") return readNdef(tag);
  if (cmd === "lab write" || cmd.startsWith("lab write ")) return writeText(tag, command.slice(9).trim());
  if (cmd.startsWith("lab report ")) {
    if (active === 0 && step === 2 && cmd === "lab report lf") {
      earn("report-lf");
      return "Informe aceptado: EM410x en LF.";
    }
    if (active === 1 && step === 2 && command.slice(11).trim() === state.note) {
      earn("report-text");
      return "Informe aceptado: valor exacto confirmado.";
    }
    return "Informe pendiente. Revisa los pasos y el dato observado.";
  }
  if (cmd === "lab policy") {
    earn("policy");
    return "Controlador DEMO · Criterio actual: igualdad de UID público · Autenticación: ausente.";
  }
  if (cmd === "lab inspect") {
    earn("inspect");
    return "Montaje: " + $("placement").selectedOptions[0].textContent + " · Canal de medida virtual.";
  }
  if (cmd === "lab measure") {
    if (!tag.band) return "Coloca una ficha para medir.";
    const near = $("placement").value === "near";
    if (tag === tags.lf) earn(near ? "strong" : "weak");
    return near ? "Acoplamiento estable · 86 / 100." : "Acoplamiento débil · 21 / 100.";
  }
  if (cmd === "lab enroll" || cmd === "lab revoke" || cmd === "lab access" || cmd.startsWith("lab access ")) {
    return garage(cmd);
  }
  return "Comando fuera del temario. Escribe help.";
}

for (const [id, tag] of Object.entries(tags)) $("tag").add(new Option(tag.label, id));
missions.forEach(([label], index) => $("missions").append(makeButton(label, () => start(index))));
$("restart").addEventListener("click", () => start(active));
$("next").addEventListener("click", () => {
  start(active + 1);
  $("mission").focus();
});
$("hint").addEventListener("click", () => {
  const goal = missions[active][2][step];
  if (!goal) return;
  if (!state.hinted.has(step)) {
    state.hinted.add(step);
    hints++;
  }
  $("hint-text").textContent = goal[1];
});
$("choices").append(
  makeButton("UID + registro", () => { $("feedback").textContent = "El registro deja constancia, pero el UID público no autentica."; }),
  makeButton("Autenticación + permiso", () => earn("decision"))
);
$("console").addEventListener("submit", event => {
  event.preventDefault();
  const command = $("cmd").value.trim();
  if (!command) return;
  history.push(command);
  cursor = history.length;
  if (command.toLowerCase() === "clear") $("log").replaceChildren();
  else {
    log("pm3~$ " + command);
    log(execute(command));
  }
  $("cmd").value = "";
  $("cmd").focus();
});
$("cmd").addEventListener("keydown", event => {
  if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
  event.preventDefault();
  cursor = Math.max(0, Math.min(history.length, cursor + (event.key === "ArrowUp" ? -1 : 1)));
  $("cmd").value = history[cursor] || "";
});
start(missions.findIndex((_, index) => !scores[index]) < 0 ? 0 : missions.findIndex((_, index) => !scores[index]));