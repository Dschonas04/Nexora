import { useState } from "react";

import { api } from "../../api/client";
import { useRueckfrage } from "../../components/Rueckfrage";
import { bytes, useAbruf, useVerwaltung } from "./gemeinsam";

export default function Sicherung() {
  const frage = useRueckfrage();
  const { laeuft, ausfuehren, melden } = useVerwaltung();
  const [sicherung, , setSicherung] = useAbruf(api.sicherungUmfang);
  const [kopiert, setKopiert] = useState("");

  const kopieren = async (text: string, was: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setKopiert(was);
      window.setTimeout(() => setKopiert(""), 2000);
    } catch {
      // Without clipboard permission the text stays there to be selected.
      melden("Kopieren nicht erlaubt. Der Text lässt sich markieren.", "fehler");
    }
  };

  // The chosen file sits in the state so its name is visible before confirming:
  // whoever has two archives side by side tells them apart only by the
  // timestamp in the name.
  const [datei, setDatei] = useState<File | null>(null);
  const [ergebnis, setErgebnis] = useState("");

  const einspielen = async () => {
    if (!datei) return;
    if (
      !(await frage({
        titel: "Sicherung einspielen",
        text:
          `Der gesamte Bestand wird durch „${datei.name}“ ersetzt. Alles, was seit ` +
          `dieser Sicherung entstanden ist, geht verloren. Vorher wird der jetzige Stand ` +
          `automatisch als Rückweg im Datenverzeichnis abgelegt. Der Dienst startet danach neu, ` +
          `und du musst dich neu anmelden.`,
        bestaetigen: "Bestand ersetzen",
        gefaehrlich: true,
      }))
    )
      return;
    setErgebnis("");
    await ausfuehren("einspielen", async () => {
      const e = await api.wiederherstellen(datei);
      setErgebnis(
        `Eingespielt. ${e.attachments} Anhänge geschrieben` +
          (e.failed > 0 ? `, ${e.failed} misslungen` : "") +
          `. Rückweg: ${e.rollback}. ${e.note}`,
      );
      melden("Eingespielt. Der Dienst startet neu.");
    });
  };

  const tokenNeu = () =>
    ausfuehren("sicherung", async () => {
      setSicherung(await api.sicherungTokenNeu());
      melden("Losungswort erzeugt. Das Skript unten enthält es bereits.");
    });

  const tokenWeg = async () => {
    if (
      !(await frage({
        titel: "Losungswort entfernen",
        text: "Ein Skript, das damit sichert, bekommt danach 401 und sichert ins Leere. Prüfe vorher, dass keines mehr läuft.",
        bestaetigen: "Entfernen",
        gefaehrlich: true,
      }))
    )
      return;
    await ausfuehren("sicherung", async () => {
      setSicherung(await api.sicherungTokenWeg());
      melden("Losungswort entfernt.");
    });
  };

  return (
    <>
      <h3>Sicherung</h3>
      <p className="muted small">
        Datenbank und Anhänge in einem Archiv, als Strom durch den Browser. Ein Dump allein lässt
        Zeilen zurück, die auf keine Datei mehr zeigen.
      </p>
      {sicherung && (
        <>
          <table className="tabelle uebersicht-tabelle">
            <tbody>
              <tr>
                <td>Datenbank</td>
                <td className="zahl">{bytes(sicherung.databaseBytes)}</td>
              </tr>
              <tr>
                <td>Anhänge</td>
                <td className="zahl">
                  {sicherung.attachments} Dateien, {bytes(sicherung.attachmentBytes)}{" "}
                  <span className="muted">aus {sicherung.storage}</span>
                </td>
              </tr>
              <tr>
                <td>Archiv, geschätzt</td>
                <td className="zahl">{bytes(sicherung.estimatedBytes)}</td>
              </tr>
            </tbody>
          </table>

          {sicherung.ready ? (
            <div className="knopfreihe">
              <a className="btn" href={api.sicherungAdresse}>
                Sicherung herunterladen
              </a>
            </div>
          ) : (
            <div className="warnkasten">
              <strong>Sicherung nicht möglich</strong>
              <div className="muted small">{sicherung.errors}</div>
            </div>
          )}

          <div className="warnkasten">
            <strong>Das Archiv enthält alles</strong>
            <div className="muted small">
              Passwort-Hashes, Sitzungen, Freigabe-Tokens, den gesamten Inhalt. Es ist die
              empfindlichste Datei, die diese Instanz herausgibt, und es liegt danach ungeschützt im
              Downloadordner. <code>config.conf</code> ist <strong>nicht</strong> dabei: sie steht
              auf dem Wirt und enthält eigene Geheimnisse.
            </div>
          </div>

          <p className="muted small">
            Im Archiv: <code>LIESMICH.md</code> mit den Befehlen zum Zurückspielen, am Ende die
            Datei <code>FERTIG</code>. Fehlt sie, ist die Sicherung abgebrochen: ein halbes ZIP
            bleibt ein gültiges ZIP.
          </p>
          <p className="muted small">
            Der Suchindex fehlt im Archiv und wird nicht gebraucht. PostgreSQL baut ihn beim
            Einspielen aus Titel und Text neu auf.
          </p>

          <h3>Sicherung einspielen</h3>
          <div className="warnkasten">
            <strong>Das ersetzt den gesamten Bestand</strong>
            <div className="muted small">
              Alles, was seit der gewählten Sicherung entstanden ist, geht verloren. Bevor etwas
              überschrieben wird, legt Nexora den jetzigen Stand als Rückweg im Datenverzeichnis ab:
              wer die falsche Datei erwischt, kommt damit zurück. Ein Archiv ohne die Marke{" "}
              <code>FERTIG</code> wird abgelehnt: es wäre ein halber Bestand über einem ganzen.
            </div>
          </div>
          <div className="knopfreihe">
            <input
              type="file"
              accept=".zip,application/zip"
              onChange={(e) => {
                setDatei(e.target.files?.[0] ?? null);
                setErgebnis("");
              }}
            />
            <button
              className="btn danger"
              disabled={!datei || laeuft === "einspielen"}
              onClick={einspielen}
            >
              {laeuft === "einspielen" ? "Spielt ein…" : "Einspielen"}
            </button>
          </div>
          {datei && (
            <p className="muted small">
              Gewählt: <code>{datei.name}</code>, {bytes(datei.size)}
            </p>
          )}
          {laeuft === "einspielen" && (
            <p className="muted small">
              Läuft: erst Sicherung des jetzigen Standes, dann Einspielen, dann die Anhänge. Fenster
              offen lassen.
            </p>
          )}
          {ergebnis && <div className="hinweis-ok">{ergebnis}</div>}

          <h3>Regelmäßig sichern</h3>
          <p className="muted small">
            Ein Knopf im Browser sichert nur, wenn jemand ihn drückt. Für einen Zeitplan braucht ein
            Skript einen eigenen Zugang, und ein Cookie hat es nicht. Dafür ist das Losungswort da.
          </p>
          <div className="warnkasten">
            <strong>Dieses Wort wiegt schwerer als jedes andere hier</strong>
            <div className="muted small">
              Es gibt den gesamten Bestand heraus, ohne Anmeldung. Jeder Abruf damit steht mit
              seiner Adresse im Protokoll.
            </div>
          </div>
          <div className="knopfreihe">
            <button className="btn" disabled={laeuft === "sicherung"} onClick={tokenNeu}>
              {sicherung.tokenSet ? "Neues Losungswort" : "Losungswort erzeugen"}
            </button>
            {sicherung.tokenSet && (
              <button className="btn" disabled={laeuft === "sicherung"} onClick={tokenWeg}>
                Entfernen
              </button>
            )}
          </div>

          {sicherung.tokenSet && (
            <>
              <p className="muted small">
                Fertiges Skript mit Wort und Adresse. Prüft die Marke <code>FERTIG</code> und löscht
                Archive nach 14 Tagen.
              </p>
              <textarea className="konfig-feld" rows={14} readOnly value={sicherung.script} />
              <div className="knopfreihe">
                <button className="btn" onClick={() => kopieren(sicherung.script, "skript")}>
                  {kopiert === "skript" ? "Kopiert" : "Skript kopieren"}
                </button>
                <button className="btn" onClick={() => kopieren(sicherung.token, "sicherungswort")}>
                  {kopiert === "sicherungswort" ? "Kopiert" : "Nur das Losungswort"}
                </button>
              </div>
            </>
          )}
        </>
      )}
    </>
  );
}
