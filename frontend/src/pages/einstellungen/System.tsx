import { Fragment } from "react";

import EigeneRechner from "./EigeneRechner";
import Puls from "./Puls";
import { useVerwaltung } from "./gemeinsam";

export default function System() {
  const { zustand: z } = useVerwaltung();

  return (
    <>
      <Puls />

      {(z.warnings ?? []).length > 0 && (
        <div className="warnkasten">
          <strong>Beim Start bemängelt</strong>
          <ul>
            {(z.warnings ?? []).map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      <h3>Verbund</h3>
      <p className="muted small">
        Die Dienste, mit denen Nexora spricht, samt Antwortzeit. Die übrigen Container des Verbunds
        fehlen: sichtbar wären sie nur über den Steuerkanal von Docker, und der öffnet den ganzen
        Wirt.
      </p>
      <div className="tabelle-rollen">
        <table className="tabelle verbund-tabelle">
          <thead>
            <tr>
              <th>Dienst</th>
              <th>Rolle</th>
              <th>Adresse</th>
              <th>Zustand</th>
              <th>Fassung</th>
              <th>Antwort</th>
            </tr>
          </thead>
          <tbody>
            {(z.services ?? []).map((d) => (
              <Fragment key={d.name}>
                <tr
                  className={d.state === "läuft" ? "laeuft" : d.state === "fehlt" ? "fehlt" : "aus"}
                >
                  <td>{d.name}</td>
                  <td className="muted">{d.role}</td>
                  <td>
                    {d.address ? <code>{d.address}</code> : <span className="muted">keine</span>}
                  </td>
                  <td className="verbund-zustand einzeilig">
                    {d.state}
                    {d.state === "fehlt" && !d.required && (
                      <span className="muted"> (nicht schlimm)</span>
                    )}
                  </td>
                  <td className="muted">{d.version || "-"}</td>
                  <td className="muted einzeilig">{d.response || "-"}</td>
                </tr>
                {d.note && (
                  <tr className="verbund-hinweis">
                    <td colSpan={6}>{d.note}</td>
                  </tr>
                )}
              </Fragment>
            ))}
            {(z.services ?? []).length === 0 && (
              <tr>
                <td colSpan={6} className="muted">
                  Kein Dienst gemeldet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <EigeneRechner />

      <h3>Nur beim Start änderbar</h3>
      <p className="muted small">
        Aus <code>config.conf</code> oder der Umgebung, gelesen vor der Datenbank. Änderbar nur
        unter Wartung in der Datei.
      </p>
      <table className="tabelle">
        <tbody>
          <tr>
            <td>Port</td>
            <td>{z.fileOnly.port}</td>
          </tr>
          <tr>
            <td>Datenverzeichnis</td>
            <td>
              <code>{z.fileOnly.dataDirectory}</code>
            </td>
          </tr>
          <tr>
            <td>LDAP</td>
            <td>
              {z.fileOnly.ldapEnabled ? (
                <>
                  an, <code>{z.fileOnly.ldapServer || "kein Server angegeben"}</code>
                </>
              ) : (
                <span className="muted">aus</span>
              )}
            </td>
          </tr>
        </tbody>
      </table>
    </>
  );
}
