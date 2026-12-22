import { useState } from "react";

import { api } from "../../api/client";
import KurzeZeilen from "../../components/Kurzliste";
import Listenkopf from "../../components/Listenkopf";
import { useLizenz } from "../../lizenz";
import { passt, useVerwaltung } from "./gemeinsam";

export default function Sicherheit() {
  const { zustand, feld, laeuft, ausfuehren, zuTeil } = useVerwaltung();
  const { frei: lizenzFrei } = useLizenz();
  const sich = zustand.security;
  const [adminFilter, setAdminFilter] = useState("");

  // The result of the last SSO check; it also carries the callback address
  // that has to be registered with the provider.
  const [ssoTest, setSsoTest] = useState<{ ok: boolean; message: string; callback: string } | null>(
    null,
  );
  const pruefen = () =>
    ausfuehren("sso-check", async () => {
      setSsoTest(
        await api
          .ssoPruefen()
          .catch((e: Error) => ({ ok: false, message: e.message, callback: "" })),
      );
    });

  return (
    <>
      <h3>Zugang</h3>
      {feld("registration_open")}
      {feld("allowed_domains")}
      {feld("session_hours")}

      <h3>Anmeldung über SSO</h3>
      <p className="muted small">
        Über einen Identitätsanbieter wie Keycloak, Authentik oder Entra ID (OpenID Connect). Die
        Werte gelten sofort, ohne Neustart.
      </p>
      <p className="muted small">
        Beim Anbieter einen Client anlegen und diese Rücksprungadresse eintragen:
      </p>
      <p className="small">
        <code>{ssoTest?.callback || "<öffentliche Adresse>/api/auth/oidc/callback"}</code>
      </p>
      {!lizenzFrei("sso") && (
        <div className="warnkasten">
          <strong>SSO gehört zum Zusatzumfang.</strong> Ohne Lizenz mit „sso“ lassen sich die Werte
          eintragen, der Knopf auf der Anmeldeseite erscheint aber nicht.
        </div>
      )}
      {feld("oidc_enabled")}
      {feld("public_url")}
      {feld("oidc_issuer")}
      {feld("oidc_client_id")}
      {feld("oidc_secret")}
      {feld("oidc_button_text")}
      {feld("oidc_admin_group")}
      <div className="einstellung-aktionen">
        <button className="btn" disabled={laeuft === "sso-check"} onClick={pruefen}>
          Verbindung prüfen
        </button>
        {ssoTest && (
          <span className={"small " + (ssoTest.ok ? "muted" : "sso-fehler")}>
            {ssoTest.message}
          </span>
        )}
      </div>

      <Listenkopf
        titel="Administratoren"
        zahl={`${(sich?.admins ?? []).length}`}
        filter={adminFilter}
        setFilter={setAdminFilter}
        platzhalter="Filtern nach Name oder Adresse"
      />
      <p className="muted small">
        Rolle admin: Lesen und Bearbeiten auf jeder Seite, unabhängig von der Freigabe. Vergeben
        wird sie unter Konten.
      </p>
      <table className="tabelle">
        <tbody>
          <KurzeZeilen
            alle={(sich?.admins ?? []).filter((a) => passt(adminFilter, a.name, a.email))}
            spalten={2}
            zeile={(a) => (
              <tr key={a.email}>
                <td>{a.name}</td>
                <td className="muted">{a.email}</td>
              </tr>
            )}
          />
        </tbody>
      </table>

      <h3>Anmeldungen</h3>
      <table className="tabelle">
        <tbody>
          <tr>
            <td>Fehlversuche in 24 Stunden</td>
            <td className="zahl">{sich?.failedAttempts24h ?? 0}</td>
          </tr>
          <tr>
            <td>Letzte Anmeldung</td>
            <td className="zahl">
              {sich?.lastSignIn || <span className="muted">keine verzeichnet</span>}
            </td>
          </tr>
          <tr>
            <td>Letzter Fehlversuch</td>
            <td className="zahl">
              {sich?.lastFailedAttempt || <span className="muted">keiner verzeichnet</span>}
            </td>
          </tr>
        </tbody>
      </table>
      <p className="muted small">
        Jeder Versuch mit Adresse und Grund unter{" "}
        <button className="btn-schlicht" onClick={() => zuTeil("anmeldungen")}>
          Anmeldungen
        </button>
        . Passwörter werden nicht festgehalten.
      </p>
    </>
  );
}
