import { Fragment, useState } from "react";

import { Rechner, api } from "../../api/client";
import Fenster from "../../components/Fenster";
import Listenkopf from "../../components/Listenkopf";
import { useRueckfrage } from "../../components/Rueckfrage";
import { passt, useAbruf } from "./gemeinsam";

export default function EigeneRechner() {
  const frage = useRueckfrage();
  // Every ten seconds: the service only re-measures every fifteen anyway and
  // answers from memory in between, asking more often would bring nothing.
  const [rechner, rechnerLaden] = useAbruf(api.rechner, 10000);
  const [filter, setFilter] = useState("");
  const [offen, setOffen] = useState(false);
  const [neu, setNeu] = useState({ name: "", ziel: "", notiz: "" });
  const [fehler, setFehler] = useState("");

  const sichtbar = (rechner?.hosts ?? []).filter((r) => passt(filter, r.name, r.target, r.comment));

  const tun = async (aktion: () => Promise<unknown>) => {
    setFehler("");
    try {
      await aktion();
      rechnerLaden();
    } catch (e) {
      setFehler((e as Error).message);
    }
  };

  const anlegen = async () => {
    await tun(async () => {
      await api.rechnerAnlegen({
        name: neu.name.trim(),
        target: neu.ziel.trim(),
        comment: neu.notiz.trim(),
      });
      setNeu({ name: "", ziel: "", notiz: "" });
    });
    setOffen(false);
  };

  const entfernen = async (r: Rechner) => {
    if (
      await frage({
        titel: "Rechner entfernen",
        text: `${r.name} verschwindet aus der Übersicht. Der Rechner selbst merkt davon nichts.`,
        bestaetigen: "Entfernen",
      })
    )
      await tun(() => api.rechnerLoeschen(r.id));
  };

  return (
    <>
      <Listenkopf
        titel="Eigene Rechner"
        zahl={
          rechner === null
            ? "wird geladen"
            : `${rechner.hosts.length} eingetragen · ` +
              `${rechner.hosts.filter((r) => r.state === "antwortet").length} antworten`
        }
        filter={filter}
        setFilter={setFilter}
        platzhalter="Filtern nach Name oder Adresse"
      >
        <button className="btn btn-primary" onClick={() => setOffen(true)}>
          Rechner hinzufügen
        </button>
      </Listenkopf>
      <p className="muted small">
        Adressen, an denen diese Instanz selbst eine TCP-Verbindung versucht. Auf der Gegenseite
        läuft kein Agent, es gibt keinen Zugang zum fremden Rechner. Hier steht nur, was Nexora
        selbst gesehen hat.
      </p>
      <div className="tabelle-rollen">
        <table className="tabelle verbund-tabelle">
          <thead>
            <tr>
              <th>Name</th>
              <th>Adresse</th>
              <th>Zustand</th>
              <th>Antwort</th>
              <th>Fassung</th>
              <th>Zertifikat</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {sichtbar.map((r) => (
              <Fragment key={r.id}>
                <tr
                  className={
                    r.state === "antwortet" ? "laeuft" : r.state === "still" ? "fehlt" : "aus"
                  }
                >
                  <td>{r.name}</td>
                  <td className="muted einzeilig">{r.target}</td>
                  <td>{r.state}</td>
                  <td className="muted einzeilig">{r.response || "-"}</td>
                  <td className="muted">{r.version || "-"}</td>
                  {/* Below thirty days the cell turns red: an expired
                      certificate is the most frequent reason a service in
                      one's own house suddenly stops being reachable, and
                      the only one that could be seen weeks in
                      advance. */}
                  <td
                    className={
                      r.daysUntilExpiry !== undefined && r.daysUntilExpiry < 30
                        ? "fehler-text einzeilig"
                        : "muted einzeilig"
                    }
                  >
                    {r.certificate || "-"}
                  </td>
                  <td className="zeilen-aktionen">
                    <button className="btn-schlicht gefaehrlich" onClick={() => entfernen(r)}>
                      Entfernen
                    </button>
                  </td>
                </tr>
                {(r.note || r.comment) && (
                  <tr className="verbund-hinweis">
                    <td colSpan={7}>
                      {r.comment ? `${r.comment}${r.note ? " · " : ""}` : ""}
                      {r.note}
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
            {sichtbar.length === 0 && (
              <tr>
                <td colSpan={7} className="muted">
                  {(rechner?.hosts ?? []).length === 0
                    ? "Noch kein Rechner eingetragen."
                    : "Kein Rechner passt auf den Filter."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {fehler && <div className="fehler">{fehler}</div>}

      {offen && (
        <Fenster
          titel="Rechner hinzufügen"
          unter="Eine Adresse, an der diese Instanz anklopft"
          schliessen={() => setOffen(false)}
          fuss={
            <>
              <span className="fuss-luecke" />
              <button className="btn" onClick={() => setOffen(false)}>
                Abbrechen
              </button>
              <button className="btn btn-primary" disabled={!neu.ziel.trim()} onClick={anlegen}>
                Hinzufügen
              </button>
            </>
          }
        >
          <div className="fenster-felder">
            <label>
              <span>Name</span>
              <input
                placeholder="optional"
                value={neu.name}
                onChange={(e) => setNeu({ ...neu, name: e.target.value })}
              />
            </label>
            <label>
              <span>Notiz</span>
              <input
                placeholder="optional"
                value={neu.notiz}
                onChange={(e) => setNeu({ ...neu, notiz: e.target.value })}
              />
            </label>
            <label className="feld-breit">
              <span>Adresse</span>
              <input
                placeholder="10.0.0.5:22 oder https://10.0.0.5:8006"
                value={neu.ziel}
                onChange={(e) => setNeu({ ...neu, ziel: e.target.value })}
              />
            </label>
          </div>
          <p className="muted small">
            Erkannt wird aus dem Banner: SSH nennt seine Fassung, HTTP die Kopfzeile{" "}
            <code>Server</code>, TLS das Zertifikat samt Ablauf. Antwortet ein Dienst nicht, bleibt
            das Feld leer. Geraten wird nichts.
          </p>
        </Fenster>
      )}
    </>
  );
}
