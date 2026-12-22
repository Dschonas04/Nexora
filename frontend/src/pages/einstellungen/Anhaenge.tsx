import { useState } from "react";

import { api } from "../../api/client";
import Fenster from "../../components/Fenster";
import { bytes, kachel, useAbruf, useVerwaltung } from "./gemeinsam";

export default function Anhaenge() {
  const { zustand: z, feld, eingestellt: wert, laeuft, ausfuehren } = useVerwaltung();
  const [ablage] = useAbruf(() => api.ablageZustand().then((a) => a.storage));

  // The effective limit for an upload. It is measured and not read: Nexora does
  // not know what the nginx in front of it permits, see grenzprobe.go. Measuring
  // therefore happens from here, from the browser, because that is the stretch
  // things later go wrong on.
  const [grenze, setGrenze] = useState<{
    laeuft: string;
    wirksam: number | null;
    eingestellt: number;
  } | null>(null);

  const grenzeMessen = async () => {
    const eingestellt = Number(wert("max_attachment_mb")) || 25;
    setGrenze({ laeuft: `${eingestellt} MB`, wirksam: null, eingestellt });

    // The configured value first. If it gets through, the question is answered
    // and no further upload is needed.
    if (await api.grenzprobe(eingestellt)) {
      setGrenze({ laeuft: "", wirksam: eingestellt, eingestellt });
      return;
    }

    // Otherwise bracket it in. Halving instead of counting up: six uploads are
    // enough to pin down half a megabyte exactly, counting upwards it would be
    // fifty.
    let unten = 0;
    let oben = eingestellt;
    while (oben - unten > 0.5) {
      const mitte = Math.round(((unten + oben) / 2) * 10) / 10;
      setGrenze({ laeuft: `${mitte} MB`, wirksam: null, eingestellt });
      if (await api.grenzprobe(mitte)) unten = mitte;
      else oben = mitte;
    }
    setGrenze({ laeuft: "", wirksam: unten, eingestellt });
  };

  // Object storage test. The credentials stay in this form exclusively, nothing
  // of it is saved; see the note in the dialog.
  const [offen, setOffen] = useState(false);
  const [s3, setS3] = useState({
    endpoint: "",
    bucket: "nexora",
    accessKey: "",
    secretKey: "",
    region: "us-east-1",
    tls: false,
    pathStyle: true,
  });
  const [ergebnis, setErgebnis] = useState<{ ok: boolean; text: string } | null>(null);
  const testen = () =>
    ausfuehren("ablage", async () => {
      setErgebnis(null);
      try {
        const r = await api.ablageTesten(s3);
        setErgebnis(
          r.ok
            ? {
                ok: true,
                text: `Verbindung steht: ${r.storage}${r.remark ? ` (${r.remark})` : ""}`,
              }
            : { ok: false, text: `Fehlgeschlagen beim ${r.step}: ${r.reason}` },
        );
      } catch (e) {
        setErgebnis({ ok: false, text: (e as Error).message });
      }
    });

  return (
    <>
      <h3>Anhänge</h3>
      {feld("max_attachment_mb")}
      <div className="kachelreihe">
        {kachel(z.counts?.attachments ?? 0, "Dateien")}
        {kachel(bytes(z.attachmentBytes ?? 0), "Belegt")}
      </div>
      <div className="einstellung">
        <div className="einstellung-kopf">
          <div>
            <div className="einstellung-titel">Wirksame Grenze messen</div>
            <div className="einstellung-erklaerung">
              Schickt eine Übertragung der eingestellten Größe los und schachtelt die Grenze auf 0,5
              MB genau ein. Gemessen wird die ganze Strecke, jeder nginx eingeschlossen.
            </div>
            <div className="einstellung-warnung">
              Überträgt dabei einige Dutzend MB und verwirft sie sofort.
            </div>
          </div>
          <div className="einstellung-feld">
            <button className="btn" disabled={!!grenze?.laeuft} onClick={grenzeMessen}>
              {grenze?.laeuft ? `Prüft ${grenze.laeuft}…` : "Messen"}
            </button>
          </div>
        </div>
        {grenze && !grenze.laeuft && grenze.wirksam !== null && (
          <div className={grenze.wirksam >= grenze.eingestellt ? "hinweis-ok" : "fehler"}>
            {grenze.wirksam >= grenze.eingestellt
              ? `${grenze.eingestellt} MB kommen durch. Der eingestellte Wert gilt wirklich.`
              : `Nur ${grenze.wirksam} MB kommen durch, eingestellt sind ${grenze.eingestellt} MB. ` +
                `Etwas auf der Strecke bricht vorher ab, in aller Regel client_max_body_size in einem nginx davor.`}
          </div>
        )}
      </div>

      <h3>Ablage der Dateien</h3>
      <div className="kachelreihe">{kachel(ablage || "-", "Aktuelle Ablage")}</div>
      <p className="muted small">
        Vorgabe ist die lokale Platte. Objektspeicher macht den Datenbank-Dump vollständig und
        erlaubt zwei Instanzen auf denselben Dateien.
      </p>

      <div className="knopfreihe">
        <button className="btn" onClick={() => setOffen(true)}>
          Objektspeicher prüfen
        </button>
      </div>
      {/* Seven fields for a test one does once a year -- they used to
          stand permanently on the page. In a dialog they are there when
          one calls them. */}
      {offen && (
        <Fenster
          titel="Objektspeicher prüfen"
          unter="Verbinden, schreiben, lesen, löschen"
          schliessen={() => setOffen(false)}
          fuss={
            <>
              <span className="fuss-luecke" />
              <button className="btn" onClick={() => setOffen(false)}>
                Schließen
              </button>
              <button
                className="btn btn-primary"
                disabled={laeuft === "ablage" || !s3.endpoint}
                onClick={testen}
              >
                {laeuft === "ablage" ? "Prüft…" : "Verbindung prüfen"}
              </button>
            </>
          }
        >
          <p className="muted small">
            Hier wird nichts gespeichert; die Zugangsdaten bleiben im Formular und gelten nur für
            diesen Test. Ein geheimer Schlüssel gehört in <code>config.conf</code> oder in die
            Umgebung, nicht in die Datenbank: ein Dump nimmt jede Zeile mit.
          </p>
          <div className="fenster-felder">
            <label>
              <span>Endpunkt</span>
              <input
                placeholder="10.0.2.43:9010"
                value={s3.endpoint}
                onChange={(e) => setS3({ ...s3, endpoint: e.target.value })}
              />
            </label>
            <label>
              <span>Bucket</span>
              <input value={s3.bucket} onChange={(e) => setS3({ ...s3, bucket: e.target.value })} />
            </label>
            <label>
              <span>Zugriffsschlüssel</span>
              <input
                value={s3.accessKey}
                onChange={(e) => setS3({ ...s3, accessKey: e.target.value })}
              />
            </label>
            <label>
              <span>Geheimnis</span>
              <input
                type="password"
                value={s3.secretKey}
                onChange={(e) => setS3({ ...s3, secretKey: e.target.value })}
              />
            </label>
            <label>
              <span>Region</span>
              <input value={s3.region} onChange={(e) => setS3({ ...s3, region: e.target.value })} />
            </label>
            <label className="schalter">
              <input
                type="checkbox"
                checked={s3.tls}
                onChange={(e) => setS3({ ...s3, tls: e.target.checked })}
              />
              <span>HTTPS</span>
            </label>
            <label className="schalter">
              <input
                type="checkbox"
                checked={s3.pathStyle}
                onChange={(e) => setS3({ ...s3, pathStyle: e.target.checked })}
              />
              <span>Pfadstil (MinIO, Garage)</span>
            </label>
          </div>
          {ergebnis && <div className={ergebnis.ok ? "hinweis-ok" : "fehler"}>{ergebnis.text}</div>}
          <p className="muted small">
            Geprüft wird verbinden, schreiben, lesen und löschen. Nur zu verbinden reicht nicht, die
            häufigsten Fehler zeigen sich erst beim Schreiben. Übernommen wird das Ergebnis nicht:
            dafür die Werte in <code>config.conf</code> eintragen und den Dienst neu starten.
          </p>
        </Fenster>
      )}
    </>
  );
}
