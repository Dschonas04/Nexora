import { useEffect, useState } from "react";

import { api } from "../../api/client";
import { useAbruf, useVerwaltung } from "./gemeinsam";

export default function Konfigurationsdatei() {
  const { laeuft, ausfuehren, melden } = useVerwaltung();
  const [konfig, konfigLaden] = useAbruf(() =>
    api.konfigLesen().catch((e: Error) => {
      melden(e.message, "fehler");
      throw e;
    }),
  );
  const [entwurf, setEntwurf] = useState("");
  const [hinweise, setHinweise] = useState<string[]>([]);
  useEffect(() => {
    if (!konfig) return;
    setEntwurf(konfig.content);
    setHinweise(konfig.notes);
  }, [konfig]);

  const pruefen = () =>
    ausfuehren("konfig-pruefen", async () => {
      const r = await api.konfigPruefen(entwurf);
      setHinweise(r.notes);
      if (r.notes.length === 0) melden("Der Entwurf ist in Ordnung.");
      else melden(`${r.notes.length} Auffälligkeit(en). Sie stehen unten.`, "fehler");
    });

  const speichern = () =>
    ausfuehren("konfig-speichern", async () => {
      const r = await api.konfigSchreiben(entwurf);
      melden(
        `Gespeichert. Sicherung: ${r.backup}. Wirksam wird die Änderung erst nach einem Neustart.`,
      );
      // The answer does not contain the written state, and the draft would
      // otherwise keep showing asterisks where real values stand by now.
      konfigLaden();
    });

  return (
    <>
      <h3>Konfigurationsdatei</h3>
      {konfig === null ? (
        <p className="muted">Wird geladen…</p>
      ) : !konfig.found ? (
        <p className="muted">
          Diese Instanz läuft ohne <code>config.conf</code>, also aus Umgebungsvariablen und
          Vorgaben. Es gibt hier nichts zu bearbeiten.
        </p>
      ) : (
        <>
          <p className="muted small">
            <code>{konfig.path}</code>
            {!konfig.writable && " (für den Dienst nur lesbar)"}
          </p>
          {/* The sentence stands here and not in the small print: whoever
              looks for credentials and finds asterisks otherwise takes
              them for lost and writes them anew, of all things the ones
              that are correct. */}
          <p className="muted small">
            Zugangsdaten sind maskiert. Zeilen mit <code>********</code> bleiben beim Speichern
            unverändert; einen neuen Wert einfach an diese Stelle schreiben.
          </p>
          <textarea
            className="konfig-feld"
            spellCheck={false}
            value={entwurf}
            disabled={!konfig.writable}
            onChange={(e) => setEntwurf(e.target.value)}
          />
          <div className="knopfreihe">
            <button className="btn" disabled={laeuft !== null} onClick={pruefen}>
              {laeuft === "konfig-pruefen" ? "Prüft…" : "Prüfen"}
            </button>
            <button
              className="btn btn-primary"
              disabled={laeuft !== null || !konfig.writable || entwurf === konfig.content}
              onClick={speichern}
            >
              {laeuft === "konfig-speichern" ? "Speichert…" : "Speichern"}
            </button>
            <button
              className="btn"
              disabled={entwurf === konfig.content}
              onClick={() => {
                setEntwurf(konfig.content);
                setHinweise(konfig.notes);
              }}
            >
              Änderungen verwerfen
            </button>
          </div>
          {hinweise.length > 0 && (
            <div className="warnkasten">
              <strong>Auffälligkeiten</strong>
              <ul>
                {hinweise.map((h) => (
                  <li key={h}>{h}</li>
                ))}
              </ul>
            </div>
          )}
          <details className="konfig-schluessel">
            <summary>Bekannte Schlüssel ({konfig.key.length})</summary>
            <p className="muted small">
              Alles, was diese Fassung auswertet. Unbekannte Schlüssel werden beim Start übergangen.
            </p>
            <div className="schluesselliste">
              {konfig.key.map((k) => (
                <code key={k}>{k}</code>
              ))}
            </div>
          </details>
        </>
      )}
    </>
  );
}
