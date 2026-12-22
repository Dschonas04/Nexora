import { api } from "../../api/client";
import { kachel, useVerwaltung } from "./gemeinsam";

export default function Suche() {
  const { zustand: z, feld, laeuft, ausfuehren, melden, neuLaden } = useVerwaltung();

  const indexNeu = () =>
    ausfuehren("suchindex", async () => {
      const r = await api.suchindexNeu();
      melden(
        r.withoutSearchText === 0
          ? "Suchindex neu aufgebaut, alle Seiten erfasst."
          : `Suchindex neu aufgebaut. ${r.withoutSearchText} Seiten ohne Text, das sind in aller Regel leere Seiten.`,
      );
      neuLaden();
    });

  const anhangindex = () =>
    ausfuehren("anhangindex", async () => {
      const r = await api.anhangindexNachziehen();
      melden(
        r.checked === 0
          ? "Alle Anhänge haben bereits einen Suchtext."
          : `${r.checked} Anhänge betrachtet, ${r.read} mit Text, ${r.withoutText} ohne: ` +
              `das sind Bilder, Archive oder gescannte PDF ohne Textebene.`,
      );
      neuLaden();
    });

  return (
    <>
      <h3>Volltextsuche</h3>
      {feld("search_dictionary")}

      <div className="einstellung">
        <div className="einstellung-kopf">
          <div>
            <div className="einstellung-titel">Suchindex neu aufbauen</div>
            <div className="einstellung-erklaerung">
              Zieht den Fließtext aller Seiten neu aus dem Editor-Inhalt. Nach einem Wechsel des
              Wörterbuchs nötig.
            </div>
            <div className="einstellung-warnung">Läuft in Stapeln, blockiert nichts.</div>
          </div>
          <div className="einstellung-feld">
            <button className="btn" disabled={laeuft === "suchindex"} onClick={indexNeu}>
              {laeuft === "suchindex" ? "Läuft…" : "Neu aufbauen"}
            </button>
          </div>
        </div>
      </div>

      <div className="einstellung">
        <div className="einstellung-kopf">
          <div>
            <div className="einstellung-titel">Volltext aus Anhängen nachziehen</div>
            <div className="einstellung-erklaerung">
              Holt den Suchtext für Anhänge nach, die noch keinen haben. Gelesen werden Textdateien
              und PDF mit Textebene.
            </div>
            <div className="einstellung-warnung">
              Jede Datei wird einmal aus der Ablage zurückgeholt, bei Objektspeicher übers Netz. Bis
              zu 500 Anhänge je Durchlauf.
            </div>
          </div>
          <div className="einstellung-feld">
            <button className="btn" disabled={laeuft === "anhangindex"} onClick={anhangindex}>
              {laeuft === "anhangindex" ? "Läuft…" : "Nachziehen"}
            </button>
          </div>
        </div>
      </div>

      <div className="kachelreihe">
        {kachel(z.counts?.pages ?? 0, "Seiten im Index")}
        {kachel(z.counts?.withoutSearchText ?? 0, "ohne Suchtext")}
      </div>
      <p className="muted small">
        Seiten ohne Suchtext sind meist leer. Bleibt die Zahl nach einem Neuaufbau hoch, stimmt der
        Inhalt im Editor nicht.
      </p>

      <h3>Sprachmodell</h3>
      {feld("lernen_ki_adresse")}
      {feld("lernen_ki_modell")}
      {feld("fragen_modell")}
      {feld("lernen_ki_schluessel")}
    </>
  );
}
