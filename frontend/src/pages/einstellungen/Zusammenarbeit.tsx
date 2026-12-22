import { api } from "../../api/client";
import { kennzahl, useAbruf, useVerwaltung } from "./gemeinsam";

export default function Zusammenarbeit() {
  const { feld } = useVerwaltung();
  // Every three seconds instead of every second: a session lasts minutes, and
  // the list should not flicker.
  const [zusammen] = useAbruf(api.mitschriftZustand, 3000);
  const raeume = zusammen?.rooms ?? [];
  const leute = raeume.reduce((summe, r) => summe + r.count, 0);
  return (
    <>
      <h3>Einstellung</h3>
      {feld("echtzeit")}
      {zusammen && !zusammen.licensed && (
        <p className="muted small">
          Die eingespielte Lizenz enthält echtzeit nicht. Der Schalter bleibt wirkungslos, bis ein
          Schlüssel die Funktion freischaltet.
        </p>
      )}

      <h3>Gerade offen</h3>
      <div className="kennzahlreihe">
        {kennzahl("Seiten", raeume.length)}
        {kennzahl("Personen", leute)}
        {kennzahl("Höchstens je Seite", zusammen?.limit ?? "-")}
      </div>
      {raeume.length === 0 ? (
        <p className="muted small">
          Keine aktive Sitzung. Eine entsteht, sobald jemand eine zum Bearbeiten geteilte Seite
          öffnet, und endet mit dem letzten Reiter.
        </p>
      ) : (
        <table className="tabelle">
          <thead>
            <tr>
              <th>Seite</th>
              <th>Wer</th>
              <th className="zahl">Anzahl</th>
            </tr>
          </thead>
          <tbody>
            {raeume.map((r) => (
              <tr key={r.page}>
                <td>{r.title}</td>
                <td className="muted">{r.who.join(", ")}</td>
                <td className="zahl">{r.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="muted small">
        Zeigt nur den Moment, gespeichert wird nichts davon. Wer wann was geschrieben hat, steht im
        Versionsverlauf der Seite und, mit Lizenz, im Protokoll.
      </p>
    </>
  );
}
