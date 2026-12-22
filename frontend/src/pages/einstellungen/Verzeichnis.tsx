// The directory. Its setup sits in config.conf and can only be read from here;
// what can be done from here is to try it out.
import { useState } from "react";

import { LDAPTestErgebnis, api } from "../../api/client";
import Fenster from "../../components/Fenster";
import { useAbruf, useVerwaltung } from "./gemeinsam";

export default function Verzeichnis() {
  const { laeuft, ausfuehren } = useVerwaltung();
  const [l] = useAbruf(api.ldapEinrichtung);
  const [offen, setOffen] = useState(false);
  const [probe, setProbe] = useState({ benutzer: "", passwort: "" });
  const [ergebnis, setErgebnis] = useState<LDAPTestErgebnis | null>(null);

  const testen = () =>
    ausfuehren("ldap", async () => {
      setErgebnis(null);
      setErgebnis(
        await api
          .ldapTesten(probe.benutzer.trim(), probe.passwort)
          .catch((e: Error) => ({ ok: false, errors: e.message })),
      );
    });

  if (!l) return <p className="muted">Wird geladen…</p>;

  const zeile = (titel: string, wert: React.ReactNode) => (
    <tr key={titel}>
      <td>{titel}</td>
      <td className="zahl">{wert}</td>
    </tr>
  );
  const oderNichts = (v: string) =>
    v ? <code>{v}</code> : <span className="muted">nicht gesetzt</span>;

  return (
    <>
      <h3>Einrichtung</h3>
      <p className="muted small">
        Aus <code>config.conf</code>, hier nur lesbar. Das Passwort des Dienstkontos gehört in die
        Datei, nicht in die Datenbank: ein Dump nimmt jede Datenbankzeile mit. Geändert wird es
        unter Wartung, wirksam nach einem Neustart.
      </p>
      <table className="tabelle uebersicht-tabelle">
        <tbody>
          {zeile("Eingeschaltet", l.active ? "ja" : <span className="muted">nein</span>)}
          {zeile(
            "In der Lizenz enthalten",
            l.licensed ? "ja" : <span className="muted">nein</span>,
          )}
          {zeile("Server", oderNichts(l.server))}
          {zeile(
            "Verbindung verschlüsselt",
            l.encrypted ? (
              l.startTLS ? (
                "ja, StartTLS"
              ) : (
                "ja, ldaps"
              )
            ) : (
              <span className="fehler-text">nein</span>
            ),
          )}
          {zeile(
            "Zertifikat wird geprüft",
            l.tlsVerify ? "ja" : <span className="fehler-text">nein</span>,
          )}
          {zeile("Dienstkonto", oderNichts(l.bindDN))}
          {zeile(
            "Passwort dazu",
            l.bindPasswordSet ? "hinterlegt" : <span className="muted">keins</span>,
          )}
          {zeile("Suchwurzel", oderNichts(l.baseDN))}
          {zeile("Filter", <code>{l.userFilter}</code>)}
          {zeile("Feld für den Namen", oderNichts(l.fieldName))}
          {zeile("Feld für die Adresse", oderNichts(l.fieldEmail))}
          {zeile("Gruppe für Administratoren", oderNichts(l.adminGroup))}
        </tbody>
      </table>

      {l.active && !l.encrypted && (
        <div className="warnkasten">
          <strong>Die Verbindung ist unverschlüsselt</strong>
          <div className="muted small">
            Ohne StartTLS und ohne <code>ldaps://</code> gehen die Zugangsdaten jedes Anmeldenden im
            Klartext über das Netz. Wer mitliest, liest sie mit.
          </div>
        </div>
      )}
      {l.active && !l.licensed && (
        <div className="warnkasten">
          <strong>Eingeschaltet, aber nicht freigeschaltet</strong>
          <div className="muted small">
            Die Einrichtung steht, die Anmeldung über das Verzeichnis antwortet aber mit 402. So
            sieht es für den Benutzer nach einem Defekt aus.
          </div>
        </div>
      )}

      <h3>Verbindung prüfen</h3>
      <p className="muted small">
        Ohne Passwort wird nur gesucht: Verbindung, Dienstkonto, Filter und Feldnamen. Mit Passwort
        kommt der Bind dazu. Ein Konto wird dabei nicht angelegt.
      </p>
      <div className="knopfreihe">
        <button className="btn" disabled={!l.active} onClick={() => setOffen(true)}>
          Verzeichnis fragen
        </button>
      </div>
      {!l.active && (
        <p className="muted small">
          Solange <code>ldap_aktiv</code> aus ist, gibt es nichts zu fragen.
        </p>
      )}
      {offen && (
        <Fenster
          titel="Verzeichnis fragen"
          unter="Sucht den Eintrag, legt kein Konto an"
          schliessen={() => setOffen(false)}
          fuss={
            <>
              <span className="fuss-luecke" />
              <button className="btn" onClick={() => setOffen(false)}>
                Schließen
              </button>
              <button
                className="btn btn-primary"
                disabled={laeuft === "ldap" || !probe.benutzer.trim() || !l.active}
                onClick={testen}
              >
                {laeuft === "ldap" ? "Fragt…" : "Fragen"}
              </button>
            </>
          }
        >
          <div className="fenster-felder">
            <label>
              <span>Benutzer</span>
              <input
                placeholder="Anmeldename oder Adresse"
                value={probe.benutzer}
                onChange={(e) => setProbe({ ...probe, benutzer: e.target.value })}
              />
            </label>
            <label>
              <span>Passwort</span>
              <input
                type="password"
                placeholder="leer lassen: nur suchen"
                value={probe.passwort}
                onChange={(e) => setProbe({ ...probe, passwort: e.target.value })}
              />
            </label>
          </div>

          {ergebnis && !ergebnis.ok && (
            <div className="fehler">{ergebnis.errors || ergebnis.note}</div>
          )}
          {ergebnis?.ok && (
            <div className="hinweis-ok">
              {ergebnis.result?.passwordChecked
                ? "Gefunden, und das Passwort wurde angenommen."
                : "Gefunden. Das Passwort wurde nicht geprüft."}
            </div>
          )}
          {ergebnis?.result?.dn && (
            <table className="tabelle uebersicht-tabelle">
              <tbody>
                {zeile("Eintrag", <code>{ergebnis.result.dn}</code>)}
                {zeile("Name", ergebnis.result.name || <span className="muted">leer</span>)}
                {zeile("Adresse", ergebnis.result.email || <span className="muted">leer</span>)}
                {zeile(
                  "Würde Administrator",
                  ergebnis.result.admin ? "ja" : <span className="muted">nein</span>,
                )}
                {zeile(
                  "Gruppen",
                  ergebnis.result.groups.length === 0 ? (
                    <span className="muted">keine</span>
                  ) : (
                    <span className="ldap-gruppen">{ergebnis.result.groups.join(", ")}</span>
                  ),
                )}
              </tbody>
            </table>
          )}
        </Fenster>
      )}
    </>
  );
}
