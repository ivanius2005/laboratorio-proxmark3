"use strict";

const $ = id => document.getElementById(id);
const tags = {
  none: { label: "Sin etiqueta" },
  lf: { label: "Ficha A · Inventario", band: "lf", family: "EM410x · 125 kHz" },
  text: { label: "Ficha B · Nota", band: "hf", family: "NTAG213 · NFC-A · Tipo 2", note: "Banco azul" },
  vicinity: { label: "Ficha C · Estantería", band: "hf", family: "ISO 15693 · NFC-V · Tipo 5" }
};
const missions = [
  ["Identificar", "Encuentra la ficha EM410x. Prueba lf search o hf search y elige la banda de la ficha detectada."],
  ["Leer", "Lee el registro ficticio de la ficha B con hf mfu ndefread. Luego indica el texto exacto."],
  ["Escribir", "Selecciona la ficha B, escribe lab write Prueba verde y verifica el resultado con hf mfu ndefread."],
  ["Evaluar", "El controlador de prueba compara un identificador público. Dictamina qué demuestra ese diseño."],
  ["Garaje", "Comprueba el estado inicial con lab access. Con autorización, emite una credencial nueva usando lab enroll y vuelve a comprobar el acceso."]
];
const done = new Set();
const history = [];
let mission = 0, cursor = 0, identified, read, written, enrolled, denied;
let note;
const descriptions = {
  "hw version": "Muestra la versión del cliente y del equipo.",
  "lf search": "Busca etiquetas LF conocidas.",
  "hf search": "Busca etiquetas HF conocidas.",
  "hf 14a info": "Describe una etiqueta ISO 14443-A.",
  "hf mfu info": "Describe una Ultralight o NTAG.",
  "hf mfu ndefread": "Lee registros NDEF de una etiqueta compatible.",
  "lab write TEXTO": "Guarda texto ficticio en la ficha B.",
  "lab enroll": "Emite una credencial ficticia con permiso.",
  "lab access": "Consulta la decisión del controlador ficticio."
};

function button(label, action) {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = label;
  b.addEventListener("click", action);
  return b;
}

function log(message) {
  const line = document.createElement("div");
  line.textContent = message;
  $("log").append(line);
  if ($("log").childElementCount > 100) $("log").firstElementChild.remove();
  $("log").scrollTop = $("log").scrollHeight;
}

function finish(message) {
  done.add(mission);
  $("progress").textContent = done.size + " / " + missions.length + " misiones completadas";
  $("feedback").textContent = "Completada. " + message;
}

function choice(label, success, failure, explanation) {
  $("choices").append(button(label, () => {
    if (success()) finish(explanation);
    else $("feedback").textContent = failure;
  }));
}

function start(index) {
  mission = index;
  identified = read = written = enrolled = denied = false;
  note = tags.text.note;
  $("tag").value = "none";
  $("mission").textContent = missions[index][0];
  $("brief").textContent = missions[index][1];
  $("progress").textContent = done.size + " / " + missions.length + " misiones completadas";
  $("feedback").textContent = "";
  $("choices").replaceChildren();
  $("log").replaceChildren();
  $("cmd").value = "";
  [...$("missions").children].forEach((b, i) => b.setAttribute("aria-pressed", i === index));
  log("Entorno local. Escribe help o help seguido de un comando.");
  if (index === 0) {
    choice("LF", () => identified, "Detecta primero EM410x con la búsqueda de banda adecuada.", "EM410x pertenece a LF.");
    choice("HF", () => false, "Revisa la frecuencia indicada por la terminal.", "");
  }
  if (index === 1) {
    choice("Banco azul", () => read, "Lee primero el NDEF de la ficha B.", "Has recuperado el contenido de un registro.");
    choice("Banco verde", () => false, "Compara la respuesta con el texto de la terminal.", "");
  }
  if (index === 3) {
    choice("Solo identifica", () => true, "", "La decisión necesita una prueba de autenticidad y una política de permisos.");
    choice("Demuestra autenticidad", () => false, "Un identificador público no demuestra posesión de un secreto.", "");
  }
}

function execute(command) {
  const tag = tags[$("tag").value];
  const cmd = command.toLowerCase();
  if (cmd === "help") return Object.keys(descriptions).join("\n");
  if (cmd.startsWith("help ")) {
    const key = cmd.slice(5);
    return descriptions[key] || (key === "lab write" ? descriptions["lab write TEXTO"] : "Comando fuera del temario.");
  }
  if (cmd === "hw version") return "Banco virtual · Referencia Iceman v4.23346";
  if (cmd === "lf search" || cmd === "hf search") {
    if (cmd.slice(0, 2) !== tag.band) return "Sin coincidencias en esta banda.";
    if (mission === 0 && tag === tags.lf) identified = true;
    return "Detectada: " + tag.family;
  }
  if (cmd === "hf 14a info" || cmd === "hf mfu info") {
    return tag === tags.text ? tag.family : "Se necesita una ficha compatible con este comando.";
  }
  if (cmd === "hf mfu ndefread") {
    if (tag !== tags.text) return "Selecciona la ficha B.";
    if (mission === 1 && note === tags.text.note) read = true;
    if (mission === 2 && written && note === "Prueba verde") finish("Texto leído tras la escritura.");
    return "Registro de texto (es): " + note;
  }
  if (cmd === "lab write" || cmd.startsWith("lab write ")) {
    if (mission !== 2 || tag !== tags.text) return "Disponible en Escribir con la ficha B.";
    const value = command.slice(9).trim();
    if (!value || new TextEncoder().encode(value).length > 32) return "Introduce entre 1 y 32 bytes de texto.";
    note = value;
    written = true;
    return "Texto guardado. Vuelve a leer para verificar.";
  }
  if (cmd === "lab enroll" || cmd === "lab access") {
    if (mission !== 4) return "Disponible en Garaje.";
    if (cmd === "lab enroll") {
      if (!denied) return "Comprueba primero el estado con lab access.";
      if (enrolled) return "GARAJE-DEMO-01 ya tiene permiso.";
      enrolled = true;
      return "Emitida GARAJE-DEMO-01 · Permiso: garaje · Alta registrada.";
    }
    if (!enrolled) {
      denied = true;
      return "Denegado: el controlador aún no tiene una credencial emitida para este ejercicio.";
    }
    finish("El controlador reconoció el permiso emitido.");
    return "Autorizado: GARAJE-DEMO-01 · Permiso de garaje activo.";
  }
  return "Comando fuera del temario. Escribe help.";
}

for (const [id, tag] of Object.entries(tags)) $("tag").add(new Option(tag.label, id));
missions.forEach(([label], i) => $("missions").append(button(label, () => start(i))));
$("restart").addEventListener("click", () => start(mission));
$("console").addEventListener("submit", event => {
  event.preventDefault();
  const command = $("cmd").value.trim();
  if (!command) return;
  history.push(command);
  cursor = history.length;
  log("pm3~$ " + command);
  log(execute(command));
  $("cmd").value = "";
  $("cmd").focus();
});
$("cmd").addEventListener("keydown", event => {
  if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
  event.preventDefault();
  cursor = Math.max(0, Math.min(history.length, cursor + (event.key === "ArrowUp" ? -1 : 1)));
  $("cmd").value = history[cursor] || "";
});
start(0);