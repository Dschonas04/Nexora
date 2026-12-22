import { api } from "../../api/client";
import { bytes, useAbruf, useVerwaltung } from "./gemeinsam";

const ZAHL_TITEL: Record<string, string> = {
  accounts: "Accounts",
  admins: "Administrators",
  pages: "Pages",
  trash: "in the trash",
  versions: "Versions",
  attachments: "Attachments",
  comments: "Comments",
  auditEntries: "Audit entries",
  withoutSearchText: "without search text",
};

export default function Uebersicht() {
  const { zustand: z, zuTeil } = useVerwaltung();
  const [ablage] = useAbruf(() => api.ablageZustand().then((a) => a.storage));
  const sich = z.security;

  // A table instead of a row of tiles. Tiles look better at first
  // glance, but fourteen of them are no longer an overview but a wall:
  // one searches it for the number one wanted to know. One below the
  // other with the label on the left reads in a single pass.
  const bestand: [string, React.ReactNode, string][] = [
    ...Object.entries(z.counts ?? {}).map(
      ([k, v]) => [ZAHL_TITEL[k] ?? k, v, k] as [string, React.ReactNode, string],
    ),
    ["Datenbank", z.database?.size || "unbekannt", "db"],
    ["Anhänge auf Platte", bytes(z.attachmentBytes ?? 0), "anh"],
  ];

  const zustaende: [string, React.ReactNode, string][] = [
    [
      "Lizenz",
      z.license.valid ? (
        `${z.license.holder}, ${(z.license.unlocked ?? []).length} von ${z.license.all} Zusätzen frei`
      ) : (
        <span className="muted">keine gültige Lizenz, freier Umfang</span>
      ),
      "lizenz",
    ],
    ["Selbstregistrierung", sich?.registrationOpen ? "offen" : "geschlossen", "reg"],
    [
      "Letzte Anmeldung",
      sich?.lastSignIn || <span className="muted">keine verzeichnet</span>,
      "anm",
    ],
    [
      "Fehlversuche in 24 Stunden",
      sich?.failedAttempts24h ? (
        <>
          {sich.failedAttempts24h}{" "}
          <button className="btn-schlicht" onClick={() => zuTeil("anmeldungen")}>
            ansehen
          </button>
        </>
      ) : (
        "0"
      ),
      "fehl",
    ],
    ["PostgreSQL", z.database?.version || "unbekannt", "pg"],
    ["Ablage", ablage || <span className="muted">wird geladen</span>, "ablage"],
    [
      "Beim Start bemängelt",
      (z.warnings ?? []).length === 0 ? (
        "nichts"
      ) : (
        <>
          {(z.warnings ?? []).length} Punkt(e){" "}
          <button className="btn-schlicht" onClick={() => zuTeil("system")}>
            ansehen
          </button>
        </>
      ),
      "warn",
    ],
  ];

  const zeilen = (daten: [string, React.ReactNode, string][]) => (
    <table className="tabelle uebersicht-tabelle">
      <tbody>
        {daten.map(([titel, wert, key]) => (
          <tr key={key}>
            <td>{titel}</td>
            <td className="zahl">{wert}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );

  return (
    <>
      <h3>Bestand</h3>
      {zeilen(bestand)}
      <h3>Zustand</h3>
      {zeilen(zustaende)}
    </>
  );
}
