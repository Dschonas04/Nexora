import { api } from "../../api/client";
import Zweitfaktor from "../../components/Zweitfaktor";
import { useAbruf, useVerwaltung } from "./gemeinsam";

export default function ZweitfaktorTeil() {
  const { feld } = useVerwaltung();
  const [zweitStand, zweitLaden] = useAbruf(api.zweitfaktorStand);

  return (
    <>
      <h3>Am eigenen Konto</h3>
      {zweitStand === null ? (
        <p className="muted small">Wird geladen…</p>
      ) : (
        <Zweitfaktor state={zweitStand} neuLaden={zweitLaden} />
      )}
      <p className="muted small">
        Dieselbe Einrichtung erreicht jedes Konto über das Zahnrad neben dem Namen unten in der
        Leiste, auch ohne Verwaltungsrecht.
      </p>

      <h3>Für die ganze Instanz</h3>
      <p className="muted small">
        Gilt für Konten mit Passwort. Bei SSO kommt der zweite Faktor vom Anbieter. Konten aus dem
        Verzeichnis werden hier nach dem Code gefragt, sobald sie einen eingerichtet haben.
      </p>
      {feld("zweitfaktor_pflicht")}
      {feld("zweitfaktor_aussteller")}
      <p className="muted small">
        Ist ein Telefon verloren, lässt sich der zweite Faktor eines Kontos unter Konten entfernen.
        Einrichten kann ihn nur das Konto selbst.
      </p>
    </>
  );
}
