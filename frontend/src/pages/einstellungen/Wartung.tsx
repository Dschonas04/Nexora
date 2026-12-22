import { useState } from "react";

import { api } from "../../api/client";
import { useRueckfrage } from "../../components/Rueckfrage";
import Konfigurationsdatei from "./Konfigurationsdatei";
import Sicherung from "./Sicherung";
import { useVerwaltung } from "./gemeinsam";

export default function Wartung() {
  const frage = useRueckfrage();
  const { laeuft, ausfuehren, melden } = useVerwaltung();
  const [neustartWort, setNeustartWort] = useState("");

  const neustarten = () =>
    ausfuehren("neustart", async () => {
      await api.neustarten();
      melden(
        "Der Dienst wird beendet. Kommt er nicht von selbst wieder, startet ihn nichts neu. Dann hilft nur der Container-Verwalter.",
      );
      setNeustartWort("");
    });

  const papierkorbLeeren = async () => {
    if (
      !(await frage({
        titel: "Papierkorb leeren",
        text: "Alle Seiten im Papierkorb dieser Instanz werden endgültig gelöscht, auch die anderer Konten. Das lässt sich nicht rückgängig machen.",
        bestaetigen: "Papierkorb leeren",
        gefaehrlich: true,
      }))
    )
      return;
    await ausfuehren("papierkorb", async () => {
      const r = await api.papierkorbLeeren();
      melden(`${r.deleted} Seite(n) endgültig gelöscht.`);
    });
  };

  return (
    <>
      <Sicherung />

      <Konfigurationsdatei />

      <h3>Dienst neu starten</h3>
      <p className="muted small">
        Nötig, damit Änderungen an der Konfigurationsdatei greifen. Gelesen wird sie nur beim Start.
        Betrifft <strong>allein diesen Dienst</strong>; Oberfläche und Datenbank laufen weiter. 1-2
        s ohne Antwort.
      </p>
      <p className="muted small">
        Der Dienst beendet sich selbst. Gestartet wird er von dem, was ihn betreibt: Docker mit{" "}
        <code>restart: unless-stopped</code>, systemd, Kubernetes.{" "}
        <strong>Gibt es nichts davon, bleibt er aus.</strong>
      </p>
      <div className="knopfreihe">
        <input
          placeholder="neustart"
          value={neustartWort}
          onChange={(e) => setNeustartWort(e.target.value)}
          aria-label="Zur Bestätigung das Wort neustart eingeben"
        />
        <button
          className="btn"
          disabled={neustartWort.trim() !== "neustart" || laeuft !== null}
          onClick={neustarten}
        >
          {laeuft === "neustart" ? "Beendet…" : "Neu starten"}
        </button>
      </div>
      <p className="muted small">
        Zur Bestätigung <code>neustart</code> eintippen. Ein einzelner Knopf würde den Dienst schon
        beim Danebenklicken abschalten.
      </p>

      <h3>Papierkorb der Instanz</h3>
      <p className="muted small">
        Löscht alle Seiten im Papierkorb endgültig, auch die anderer Konten. Es gibt keine Frist und
        keinen Aufschub, der Lauf beginnt sofort.
      </p>
      <button className="btn" disabled={laeuft !== null} onClick={papierkorbLeeren}>
        {laeuft === "papierkorb" ? "Löscht…" : "Papierkorb endgültig leeren"}
      </button>
    </>
  );
}
