import { useState } from "react";

import { api } from "../../api/client";
import KurzeZeilen from "../../components/Kurzliste";
import Listenkopf from "../../components/Listenkopf";
import { useAbruf, zeitpunkt } from "./gemeinsam";

// The routes a sign-in comes in through. The backend writes the short names,
// the spelled-out ones stand here.
const WEG_TITEL: Record<string, string> = {
  passwort: "Password",
  ldap: "Directory",
  sso: "SSO",
};

// Turn the browser's user agent into the one word that fits in a table. The
// full string stays in the field's title: for the question "was that me" a
// "Firefox on Linux" is enough, and for anything beyond it one needs the
// original anyway.
function geraet(ua: string): string {
  if (!ua) return "";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\//.test(ua)
      ? "Opera"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /Chrome\//.test(ua)
          ? "Chrome"
          : /Safari\//.test(ua)
            ? "Safari"
            : /curl|wget|python|go-http/i.test(ua)
              ? "Skript"
              : "unbekannt";
  const system = /Android/.test(ua)
    ? "Android"
    : /iPhone|iPad/.test(ua)
      ? "iOS"
      : /Windows/.test(ua)
        ? "Windows"
        : /Macintosh/.test(ua)
          ? "macOS"
          : /Linux/.test(ua)
            ? "Linux"
            : "";
  return system ? `${browser} auf ${system}` : browser;
}

export default function Anmeldungen() {
  const [filter, setFilter] = useState({ only: "", ip: "", days: 30 });
  const [a, laden] = useAbruf(
    () => api.anmeldungen({ ...filter, limit: 300 }),
    0,
    JSON.stringify(filter),
  );

  const zs = a?.summary;
  return (
    <>
      <h3>Letzte Woche</h3>
      <table className="tabelle">
        <tbody>
          <tr>
            <td>Angemeldet, 24 Stunden</td>
            <td className="zahl">{zs?.successes24h ?? 0}</td>
          </tr>
          <tr>
            <td>Fehlgeschlagen, 24 Stunden</td>
            <td className="zahl">{zs?.failures24h ?? 0}</td>
          </tr>
          <tr>
            <td>Angemeldet, 7 Tage</td>
            <td className="zahl">{zs?.successes7d ?? 0}</td>
          </tr>
          <tr>
            <td>Fehlgeschlagen, 7 Tage</td>
            <td className="zahl">{zs?.failures7d ?? 0}</td>
          </tr>
          <tr>
            <td>Verschiedene Adressen, 24 Stunden</td>
            <td className="zahl">{zs?.addresses24h ?? 0}</td>
          </tr>
        </tbody>
      </table>

      <Listenkopf
        titel="Herkunft"
        zahl={`${(a?.sources ?? []).length} ${
          (a?.sources ?? []).length === 1 ? "Adresse" : "Adressen"
        }`}
      />
      <p className="muted small">
        Adressen der letzten sieben Tage, nach Fehlversuchen absteigend. Auffällig ist eine Adresse,
        die viele verschiedene Konten probiert.
      </p>
      <div className="tabelle-rollen">
        <table className="tabelle">
          <thead>
            <tr>
              <th>Adresse</th>
              <th>Versuche</th>
              <th>davon fehl</th>
              <th>Konten</th>
              <th>zuletzt</th>
              <th />
            </tr>
          </thead>
          <tbody>
            <KurzeZeilen
              alle={a?.sources ?? []}
              spalten={6}
              zeile={(h) => (
                <tr key={h.ip} className={h.failed >= 10 ? "auffaellig" : undefined}>
                  <td>
                    <code>{h.ip}</code>
                  </td>
                  <td className="zahl">{h.attempts}</td>
                  <td className="zahl">{h.failed}</td>
                  <td className="zahl">{h.accounts}</td>
                  <td className="einzeilig">{zeitpunkt(h.last)}</td>
                  <td>
                    <button
                      className="btn-schlicht"
                      onClick={() => setFilter({ ...filter, ip: h.ip })}
                    >
                      nur diese
                    </button>
                  </td>
                </tr>
              )}
            />
            {(a?.sources ?? []).length === 0 && (
              <tr>
                <td colSpan={6} className="muted">
                  Kein Versuch in den letzten sieben Tagen.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* The filter of this list is not a text field but the period and
          the result -- the question one asks a sign-in list is not "what
          was their name" but "what went wrong in the last few days".
          That is why it stands below the head and not inside it. */}
      <Listenkopf
        titel="Einzelne Versuche"
        zahl={`${(a?.attempts ?? []).length} angezeigt${
          (a?.attempts ?? []).length >= 300 ? ", auf 300 begrenzt" : ""
        }`}
      />
      <div className="pruefspur-filter">
        <select
          value={filter.only}
          onChange={(e) => setFilter({ ...filter, only: e.target.value })}
        >
          <option value="">Alle Versuche</option>
          <option value="fehl">Nur fehlgeschlagene</option>
          <option value="erfolg">Nur gelungene</option>
        </select>
        <select
          value={filter.days}
          onChange={(e) => setFilter({ ...filter, days: Number(e.target.value) })}
        >
          <option value={1}>Letzte 24 Stunden</option>
          <option value={7}>Letzte 7 Tage</option>
          <option value={30}>Letzte 30 Tage</option>
          <option value={365}>Letztes Jahr</option>
          <option value={0}>Alles</option>
        </select>
        <input
          placeholder="Adresse, etwa 10.0.2.43"
          value={filter.ip}
          onChange={(e) => setFilter({ ...filter, ip: e.target.value })}
        />
        <button className="btn" onClick={laden}>
          Neu laden
        </button>
      </div>

      <div className="tabelle-rollen">
        <table className="tabelle anmelde-tabelle">
          <thead>
            <tr>
              <th>Zeitpunkt</th>
              <th>Ergebnis</th>
              <th>Kennung</th>
              <th>Adresse</th>
              <th>Weg</th>
              <th>Grund</th>
              <th>Gerät</th>
            </tr>
          </thead>
          <tbody>
            <KurzeZeilen
              alle={a?.attempts ?? []}
              spalten={7}
              zeile={(v, i) => (
                <tr key={i} className={v.success ? undefined : "fehl"}>
                  <td className="einzeilig">{zeitpunkt(v.timestamp)}</td>
                  <td className="einzeilig">{v.success ? "angemeldet" : "abgewiesen"}</td>
                  <td>
                    {v.login || <span className="muted">ohne Angabe</span>}
                    {v.name && v.name !== v.login && <div className="muted small">{v.name}</div>}
                  </td>
                  <td>
                    <code>{v.ip || "?"}</code>
                  </td>
                  <td className="muted">{WEG_TITEL[v.method] ?? v.method ?? ""}</td>
                  <td className="muted">{v.reason}</td>
                  <td className="muted small" title={v.browser}>
                    {geraet(v.browser)}
                  </td>
                </tr>
              )}
            />
            {(a?.attempts ?? []).length === 0 && (
              <tr>
                <td colSpan={7} className="muted">
                  {a ? "Kein Versuch im gewählten Zeitraum." : "Wird geladen…"}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="muted small">
        Höchstens 300 Zeilen je Abfrage. Ältere Versuche bleiben im Protokoll und werden nicht
        gelöscht.
      </p>
    </>
  );
}
