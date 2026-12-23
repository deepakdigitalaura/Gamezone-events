/**
 * Ismail v2.8.1 form errors (public/js/booking.js fieldErr/summary, site.js showErrs):
 * a red "Please check these N fields:" box with links to each field, plus the message
 * under every bad field. DOM-level on purpose so every form on the site shares it.
 */
export type FieldError = [id: string, msg: string];

const esc = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

function wrapOf(el: Element) {
  return (el.parentElement?.closest(".field, fieldset") ?? el.parentElement)!;
}

export function fieldErr(el: Element | null, msg: string) {
  if (!el) return;
  const wrap = wrapOf(el);
  let p = wrap.querySelector<HTMLElement>(":scope > .field-err");
  if (!p) {
    p = document.createElement("p");
    p.className = "field-err";
    p.id = (el.id || "f") + "-err";
    wrap.appendChild(p);
  }
  p.textContent = msg;
  p.hidden = !msg;
  el.setAttribute("aria-invalid", msg ? "true" : "false");
  if (msg) el.setAttribute("aria-describedby", p.id);
  wrap.classList.toggle("has-err", !!msg);
}

export function clearErrors(scope: ParentNode | null) {
  if (!scope) return;
  scope.querySelectorAll<HTMLElement>(".field-err").forEach((p) => (p.hidden = true));
  scope
    .querySelectorAll("[aria-invalid=true]")
    .forEach((i) => i.setAttribute("aria-invalid", "false"));
  scope.querySelectorAll(".has-err").forEach((w) => w.classList.remove("has-err"));
  scope.querySelectorAll<HTMLElement>(".err-summary[data-auto]").forEach((s) => (s.hidden = true));
}

/** Clears old errors in `scope`, marks each field, shows the summary box. True when nothing failed. */
export function showErrors(scope: HTMLElement | null, list: FieldError[], msg = "") {
  if (!scope) return !list.length && !msg;
  listen();
  clearErrors(scope);
  if (!list.length && !msg) return true;
  list.forEach(([id, m]) => fieldErr(document.getElementById(id), m));
  let box = scope.querySelector<HTMLElement>(".err-summary[data-auto]");
  if (!box) {
    box = document.createElement("div");
    box.className = "err-summary";
    box.setAttribute("data-auto", "");
    box.setAttribute("role", "alert");
    box.tabIndex = -1;
    // After the pane's heading + intro, like Ismail's #errN; else at the top.
    const intro = scope.querySelector(":scope h2 + p.muted, :scope h2");
    if (intro) intro.after(box);
    else scope.prepend(box);
  }
  const head =
    msg || `Please check ${list.length === 1 ? "this field" : `these ${list.length} fields`}:`;
  box.innerHTML =
    `<p><b>${esc(head)}</b></p>` +
    (list.length
      ? `<ul>${list.map(([id, m]) => `<li><a href="#${esc(id)}">${esc(m)}</a></li>`).join("")}</ul>`
      : "");
  box.hidden = false;
  box.focus();
  return false;
}

/** Native `required` / type=email checks for a plain <form noValidate>, in Ismail's words. */
export function checkForm(form: HTMLFormElement) {
  const list: FieldError[] = [];
  for (const el of Array.from(form.elements) as HTMLInputElement[]) {
    if (!el.id || el.disabled || !el.willValidate || el.validity.valid) continue;
    const label = el.labels?.[0]?.firstChild?.textContent?.trim();
    const m = el.validity.valueMissing
      ? "This field is required."
      : el.type === "email"
        ? "Enter a valid email address."
        : el.validationMessage;
    list.push([el.id, label ? `${label}: ${m}` : m]);
  }
  return showErrors(form, list);
}

let on = false;
function listen() {
  if (on || typeof document === "undefined") return;
  on = true;
  // Typing in a flagged field clears its message (Ismail clears per field on input).
  const clear = (e: Event) => {
    const t = e.target as Element;
    if (t?.closest?.(".has-err")) {
      const w = t.closest(".has-err")!;
      w.querySelectorAll<HTMLElement>(".field-err").forEach((p) => (p.hidden = true));
      w.querySelectorAll("[aria-invalid=true]").forEach((i) =>
        i.setAttribute("aria-invalid", "false"),
      );
      w.classList.remove("has-err");
    }
  };
  document.addEventListener("input", clear);
  document.addEventListener("change", clear);
  document.addEventListener("click", (e) => {
    if ((e.target as Element)?.closest?.(".times .time, .times button")) clear(e);
  });
}
