import { useRef, useState } from "react";
import { getAddress, getAddressSuggestions } from "@/lib/maps.functions";

type Hint = { placeId: string; text: string };

function useHints(cities: boolean) {
  const [hints, setHints] = useState<Hint[]>([]);
  const session = useRef(crypto.randomUUID());
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const ask = (q: string) => {
    clearTimeout(timer.current);
    if (q.trim().length < 3) return setHints([]);
    timer.current = setTimeout(() => {
      void getAddressSuggestions({ data: { q, session: session.current, cities } }).then(setHints);
    }, 300);
  };
  return { hints, setHints, session, ask };
}

/** Free-text address with Google suggestions (native datalist); picking one fills street + city. */
export function AddressInput({
  id,
  value,
  onChange,
}: {
  id?: string;
  value: string;
  onChange: (e: { address: string; city?: string }) => void;
}) {
  const { hints, setHints, session, ask } = useHints(false);

  const type = (q: string) => {
    onChange({ address: q });
    const picked = hints.find((h) => h.text === q);
    if (!picked) return ask(q);
    setHints([]);
    void getAddress({ data: { placeId: picked.placeId, session: session.current } }).then((a) => {
      session.current = crypto.randomUUID();
      if (a?.address) onChange({ address: a.address, ...(a.city && { city: a.city }) });
    });
  };

  return (
    <>
      <input
        id={id}
        className="field"
        placeholder="123 Maple Ave"
        autoComplete="street-address"
        list="address-hints"
        value={value}
        onChange={(e) => type(e.target.value)}
      />
      <datalist id="address-hints">
        {hints.map((h) => (
          <option key={h.placeId} value={h.text} />
        ))}
      </datalist>
    </>
  );
}

/** Same suggestions, limited to cities/towns; the picked label is trimmed to just the city name. */
export function CityInput({
  value,
  onChange,
}: {
  value: string;
  onChange: (city: string) => void;
}) {
  const { hints, setHints, ask } = useHints(true);

  const type = (q: string) => {
    const picked = hints.find((h) => h.text === q);
    if (picked) {
      setHints([]);
      return onChange(q.split(",")[0]!.trim());
    }
    onChange(q);
    ask(q);
  };

  return (
    <>
      <input
        className="field"
        placeholder="Mississauga"
        autoComplete="address-level2"
        list="city-hints"
        value={value}
        onChange={(e) => type(e.target.value)}
      />
      <datalist id="city-hints">
        {hints.map((h) => (
          <option key={h.placeId} value={h.text} />
        ))}
      </datalist>
    </>
  );
}
