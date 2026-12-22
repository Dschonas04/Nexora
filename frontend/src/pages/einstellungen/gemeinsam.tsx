// What the parts of the administration share: the state of the instance, one
// line for messages, and the small pieces of layout.
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

import { SystemZustand } from "../../api/client";
import { Teil } from "./bereiche";

export interface Verwaltung {
  zustand: SystemZustand;
  /** One setting with its field, description and origin. */
  feld: (schluessel: string) => React.ReactNode;
  /** The value a setting's field shows right now, saved or not. */
  eingestellt: (schluessel: string) => string;
  /** Fetch settings and state again. */
  neuLaden: () => void;
  melden: (text: string, type?: "ok" | "fehler") => void;
  /** Name of the action that is running, for disabled buttons. */
  laeuft: string | null;
  /** Runs an action under a name and puts its error into the message line. */
  ausfuehren: (name: string, tun: () => Promise<void>) => Promise<void>;
  /** Leads to a part, on this page or on another one. */
  zuTeil: (teil: Teil) => void;
}

export const VerwaltungKontext = createContext<Verwaltung | null>(null);

export function useVerwaltung(): Verwaltung {
  const v = useContext(VerwaltungKontext);
  if (!v) throw new Error("useVerwaltung outside of EinstellungenView");
  return v;
}

/**
 * Fetches something when the part appears and, with `takt`, again every so many
 * milliseconds while it is on the screen. A part that is not open asks for
 * nothing. When `bei` changes, a filter for instance, it is fetched again. The
 * value is null until the first answer and after a failed one.
 */
export function useAbruf<T>(holen: () => Promise<T>, takt = 0, bei = "") {
  const [wert, setWert] = useState<T | null>(null);
  const frisch = useRef(holen);
  frisch.current = holen;
  const laden = useCallback(() => {
    frisch
      .current()
      .then(setWert)
      .catch(() => setWert(null));
  }, []);
  useEffect(() => {
    laden();
    if (!takt) return;
    const uhr = window.setInterval(laden, takt);
    return () => window.clearInterval(uhr);
  }, [laden, takt, bei]);
  return [wert, laden, setWert] as const;
}

/** Whether a filter text occurs in one of the values. An empty filter fits all. */
export function passt(filter: string, ...werte: (string | undefined)[]): boolean {
  return werte.join(" ").toLowerCase().includes(filter.trim().toLowerCase());
}

export function kachel(wert: React.ReactNode, titel: string) {
  return (
    <div className="kachel" key={titel}>
      <div className="kachel-wert">{wert}</div>
      <div className="kachel-titel">{titel}</div>
    </div>
  );
}

// One figure, set large. The value in proportional numerals, not in
// tabular ones: at this size "121" looks gappy with tabular figures. Equal-width
// numerals belong in columns that sit one below the other.
export function kennzahl(titel: string, wert: React.ReactNode, unten?: React.ReactNode) {
  return (
    <div className="kennzahl" key={titel}>
      <div className="kennzahl-titel">{titel}</div>
      <div className="kennzahl-wert">{wert}</div>
      <div className="kennzahl-fuss muted small">{unten ?? "\u00a0"}</div>
    </div>
  );
}

export function bytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

// A point in time as one reads it out: date and clock time, without seconds and
// without a time zone; the question is "when was that me", not "what time was it
// in UTC".
export function zeitpunkt(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
