import { useState } from "react";
import { torontoParts } from "@/lib/utils";
import { dollars } from "@/components/site/iz";
import { saveGroupQuote } from "@/lib/truck.functions";
import { checkForm } from "@/lib/form-errors";

type Rate = { hours: number; price: number };
const orgTypes = ["Corporate", "School", "Camp", "Church", "Community group", "Other"];

// Ismail v2.8.1 groupPrice(); hidden when the catalog failed (no rates).
export function GroupPrice({ rates, extraHour }: { rates: Rate[]; extraHour: number }) {
  const base = rates[0];
  if (!base) return null;
  return (
    <div className="start-price">
      <p className="big">
        From {dollars(base.price)} <small>for {base.hours} hours</small>
      </p>
      <p>
        {extraHour > 0 && <>Additional hours {dollars(extraHour)} each, </>}before travel, HST and
        agreed extras. Larger groups, multiple attractions and specialist staffing receive a custom
        quote.
      </p>
    </div>
  );
}

export function Steps({ list }: { list: [string, string][] }) {
  return (
    <ol className="steps">
      {list.map(([t, d]) => (
        <li key={t}>
          <h3>{t}</h3>
          <p>{d}</p>
        </li>
      ))}
    </ol>
  );
}

// Ismail v2.8.1 groupForm(); saved as a lead via saveGroupQuote.
export function GroupForm({ id, orgType, rates }: { id: string; orgType: string; rates: Rate[] }) {
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({
    orgType,
    org: "",
    name: "",
    email: "",
    phone: "",
    date: "",
    guests: "",
    duration: "",
    message: "",
    hp: "",
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) =>
    setF({ ...f, [k]: e.target.value });

  if (sent)
    return (
      <div className="enq panel" id={id}>
        <div className="enq-ok" role="status">
          <h3>Thanks, {f.name}. We’ve got your request.</h3>
          <p>
            Our team reviews group quotes during business hours and confirms resources and scope
            before sending a payable quote.
          </p>
        </div>
      </div>
    );
  return (
    <form
      className="enq panel"
      id={id}
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        if (!checkForm(e.currentTarget)) return;
        setErr("");
        setBusy(true);
        const r = await saveGroupQuote({ data: f }).catch(() => ({
          ok: false as const,
          error: "Network problem. Please try again.",
        }));
        setBusy(false);
        if (r.ok) setSent(true);
        else setErr(r.error);
      }}
    >
      <h3>Get a custom quote</h3>
      {err && (
        <div className="err-summary" role="alert">
          {err}
        </div>
      )}
      <div className="formgrid">
        <div className="field">
          <label htmlFor={`${id}-type`}>Group type</label>
          <select id={`${id}-type`} value={f.orgType} onChange={set("orgType")}>
            {orgTypes.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor={`${id}-org`}>Organization</label>
          <input id={`${id}-org`} required value={f.org} onChange={set("org")} />
        </div>
        <div className="field">
          <label htmlFor={`${id}-name`}>Full name</label>
          <input
            id={`${id}-name`}
            autoComplete="name"
            required
            value={f.name}
            onChange={set("name")}
          />
        </div>
        <div className="field">
          <label htmlFor={`${id}-email`}>Email</label>
          <input
            id={`${id}-email`}
            type="email"
            autoComplete="email"
            required
            value={f.email}
            onChange={set("email")}
          />
        </div>
        <div className="field">
          <label htmlFor={`${id}-phone`}>Phone</label>
          <input
            id={`${id}-phone`}
            type="tel"
            autoComplete="tel"
            value={f.phone}
            onChange={set("phone")}
          />
        </div>
        <div className="field">
          <label htmlFor={`${id}-date`}>Event date</label>
          <input
            id={`${id}-date`}
            type="date"
            min={torontoParts(new Date()).date}
            value={f.date}
            onChange={set("date")}
          />
        </div>
        <div className="field">
          <label htmlFor={`${id}-hours`}>Hours of gaming</label>
          <select id={`${id}-hours`} value={f.duration} onChange={set("duration")}>
            <option value="">Not sure yet</option>
            {rates.map((r) => (
              <option key={r.hours} value={String(r.hours)}>
                {r.hours} hours, from {dollars(r.price)}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor={`${id}-guests`}>Total attendance</label>
          <input
            id={`${id}-guests`}
            type="number"
            min={1}
            value={f.guests}
            onChange={set("guests")}
          />
        </div>
        <div className="field full">
          <label htmlFor={`${id}-msg`}>Message</label>
          <textarea id={`${id}-msg`} rows={3} value={f.message} onChange={set("message")} />
        </div>
      </div>
      <div className="hp" aria-hidden="true">
        <label>
          Leave this blank
          <input tabIndex={-1} autoComplete="off" value={f.hp} onChange={set("hp")} />
        </label>
      </div>
      <p className="row-actions">
        <button className="btn btn-lime" type="submit" disabled={busy}>
          {busy ? "Sending…" : "Send Enquiry"}
        </button>
      </p>
      <p className="fine">
        One request, reviewed by our team. We confirm resources and scope before sending a payable
        quote.
      </p>
    </form>
  );
}
