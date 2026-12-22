import { useState } from "react";

import { api } from "../../api/client";
import Listenkopf from "../../components/Listenkopf";
import { useLizenz } from "../../lizenz";
import { passt, useVerwaltung } from "./gemeinsam";

const ZUSATZ: Record<string, string> = {
  versionen: "Version history",
  anhaenge: "Attachments",
  freigeben: "Sharing and public links",
  pruefspur: "Audit log",
  gruppen: "Groups and space permissions",
  sso: "SSO over OIDC",
  ldap: "LDAP und Active Directory",
  anhangsuche: "Full text in attachments",
  export: "Space export",
  kommentare: "Comments",
  konflikte: "Conflict detection",
  echtzeit: "Editing together",
  webablage: "Spaces by read link",
};

/**
 * Days remaining until the expiry date, or null when no usable date is there --
 * perpetual, empty or unreadable. A negative value does not occur: an expired
 * licence is no longer valid and the banner says so itself then.
 */
function restlaufzeit(bis: string): number | null {
  if (!bis) return null;
  const ziel = Date.parse(bis);
  if (Number.isNaN(ziel)) return null;
  const tage = Math.ceil((ziel - Date.now()) / 86400000);
  return tage > 0 ? tage : null;
}

export default function Lizenz() {
  const { zustand: z, laeuft, ausfuehren, melden, neuLaden } = useVerwaltung();
  const { lizenz: lizenzJetzt, neuLaden: lizenzNeuLaden } = useLizenz();
  const [filter, setFilter] = useState("");
  const [schluessel, setFeld] = useState("");
  const [ausstellen, setAusstellen] = useState({ inhaber: "", stufe: "pro", ablauf: "" });
  const [ausgestellt, setAusgestellt] = useState("");

  const einlesen = () =>
    ausfuehren("lizenz", async () => {
      const l = await api.lizenzEinlesen(schluessel.trim());
      lizenzNeuLaden();
      neuLaden();
      setFeld("");
      melden(
        l.valid
          ? `Lizenz für ${l.holder} übernommen${l.tier ? ` (Stufe ${l.tier})` : ""}.`
          : "Lizenz entfernt. Es gilt wieder der freie Umfang.",
      );
    });

  const signieren = () =>
    ausfuehren("ausstellen", async () => {
      setAusgestellt("");
      const r = await api.lizenzAusstellen({
        holder: ausstellen.inhaber.trim(),
        tier: ausstellen.stufe,
        expires: ausstellen.ablauf || undefined,
      });
      setAusgestellt(r.key);
      melden("Schlüssel ausgestellt.");
    });

  return (
    <>
      <h3>Lizenz</h3>
      {/* A band instead of a two-column table: holder, tier and
          remaining term are what one looks for first here, and they stand
          side by side in one row instead of one below the other. */}
      <div className="lizenz-kopf">
        <div className="lizenz-felder">
          <div>
            <span className="lizenz-feldname">Zustand</span>
            <span className="lizenz-feldwert">
              {z.license.valid ? "Aktiv" : "Keine gültige Lizenz"}
            </span>
          </div>
          <div>
            <span className="lizenz-feldname">Inhaber</span>
            <span className="lizenz-feldwert">{z.license.holder || "-"}</span>
          </div>
          <div>
            <span className="lizenz-feldname">Stufe</span>
            <span className="lizenz-feldwert">{lizenzJetzt?.tier || "Free"}</span>
          </div>
          <div>
            <span className="lizenz-feldname">Laufzeit</span>
            <span className="lizenz-feldwert">
              {z.license.expiresAt || "unbefristet"}
              {restlaufzeit(z.license.expiresAt) !== null && (
                <span className="muted small">
                  {" "}
                  · noch {restlaufzeit(z.license.expiresAt)} Tage
                </span>
              )}
            </span>
          </div>
          <div>
            <span className="lizenz-feldname">Umfang</span>
            <span className="lizenz-feldwert">
              {(z.license.unlocked ?? []).length} von {z.license.all} Funktionen
            </span>
          </div>
        </div>
      </div>
      {!z.license.valid && (
        <div className="warnkasten">
          <strong>{z.license.reason || "Kein Schlüssel hinterlegt."}</strong>
          <div className="muted small">
            Nexora läuft im Free-Umfang, mit Versionen, Anhängen, Kommentaren und Konflikterkennung.
            Pro- und Business-Funktionen antworten mit 402.
          </div>
        </div>
      )}

      {/* A list, not a matrix. A table stood here with one column per
          licence tier and a little box in every cell -- that answered the
          question of what a change would bring, and not the one asked of
          this page: what is running right now and what is not. */}
      <Listenkopf
        titel="Funktionsumfang"
        zahl={`${(z.license.unlocked ?? []).length} von ${Object.keys(ZUSATZ).length} frei`}
        filter={filter}
        setFilter={setFilter}
        platzhalter="Filtern nach Funktion"
      />
      <p className="muted small">
        Geprüft wird immer die einzelne Funktion, nie die Stufe. Ein Schlüssel kann eine Stufe und
        zusätzlich einzelne Funktionen enthalten.
      </p>
      <table className="tabelle">
        <thead>
          <tr>
            <th>Funktion</th>
            <th>Name im Schlüssel</th>
            <th>Zustand</th>
          </tr>
        </thead>
        <tbody>
          {Object.entries(ZUSATZ)
            .filter(([k, titel]) => passt(filter, k, titel))
            .map(([k, titel]) => {
              const frei = (z.license.unlocked ?? []).includes(k);
              return (
                <tr key={k}>
                  <td>{titel}</td>
                  <td className="muted small">
                    <code>{k}</code>
                  </td>
                  <td className={frei ? undefined : "muted"}>{frei ? "frei" : "gesperrt"}</td>
                </tr>
              );
            })}
        </tbody>
      </table>

      <h3>Schlüssel einlesen</h3>
      <p className="muted small">
        Wird geprüft und in der Datenbank abgelegt. Sofort wirksam, übersteht den Neustart, hat
        Vorrang vor <code>config.conf</code>. Leer nimmt die Lizenz zurück.
      </p>
      <textarea
        className="konfig-feld"
        rows={3}
        placeholder="<Daten>.<Signatur>"
        value={schluessel}
        onChange={(e) => setFeld(e.target.value)}
      />
      <div className="knopfreihe">
        <button className="btn" disabled={laeuft !== null} onClick={einlesen}>
          {laeuft === "lizenz" ? "Wird geprüft…" : "Einlesen"}
        </button>
      </div>

      {lizenzJetzt?.canIssue ? (
        <>
          <h3>Schlüssel ausstellen</h3>
          <p className="muted small">
            Möglich, weil hier ein privater Signierschlüssel liegt (
            <code>NEXORA_SIGNIERSCHLUESSEL</code>). Ohne ihn erscheint dieser Abschnitt nicht.
          </p>
          <div className="knopfreihe">
            <input
              placeholder="Inhaber"
              value={ausstellen.inhaber}
              onChange={(e) => setAusstellen({ ...ausstellen, inhaber: e.target.value })}
            />
            <select
              value={ausstellen.stufe}
              onChange={(e) => setAusstellen({ ...ausstellen, stufe: e.target.value })}
            >
              {(lizenzJetzt?.tiers ?? []).map((st) => (
                <option key={st.name} value={st.name}>
                  {st.name}
                </option>
              ))}
            </select>
            <input
              type="date"
              value={ausstellen.ablauf}
              onChange={(e) => setAusstellen({ ...ausstellen, ablauf: e.target.value })}
              aria-label="Gültig bis, leer heißt ein Jahr"
            />
            <button
              className="btn"
              disabled={laeuft !== null || ausstellen.inhaber.trim() === ""}
              onClick={signieren}
            >
              {laeuft === "ausstellen" ? "Wird signiert…" : "Ausstellen"}
            </button>
          </div>
          <p className="muted small">
            Ohne Datum gilt ein Jahr, länger wird nicht ausgestellt. Geprüft wird offline, ohne
            Rückfrage beim Herausgeber. Ein ausgegebener Schlüssel lässt sich deshalb nicht
            zurückrufen, nur das Ablaufdatum begrenzt ihn.
          </p>
          {ausgestellt && (
            <textarea className="konfig-feld" rows={3} readOnly value={ausgestellt} />
          )}
        </>
      ) : (
        <p className="muted small">
          Diese Installation kann keine Schlüssel ausstellen, der private Signierschlüssel liegt
          beim Herausgeber.
        </p>
      )}
    </>
  );
}
