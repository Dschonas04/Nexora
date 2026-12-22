import { Puls as Werte, api } from "../../api/client";
import { kennzahl, useAbruf } from "./gemeinsam";

// An uptime the way one says it out loud.
function laufzeit(sek: number): string {
  if (sek < 60) return `${sek} s`;
  if (sek < 3600) return `${Math.floor(sek / 60)} min`;
  if (sek < 86400) return `${Math.floor(sek / 3600)} h ${Math.floor((sek % 3600) / 60)} min`;
  return `${Math.floor(sek / 86400)} d ${Math.floor((sek % 86400) / 3600)} h`;
}

// The last minute as an area, not as a comb.
//
// Before, fifty-nine separate rectangles stood here side by side. That showed
// the same numbers but read like a barcode: with values changing every second,
// every rectangle jumps on its own, and the eye sees flicker instead of a
// course. An area has a silhouette, and that stays readable even while the
// numbers underneath change.
//
// By hand as SVG and not with a library: it is a polygon of fifty-nine points.
// Loading a charting library for that would mean growing the bundle to a
// multiple of what is being drawn.
const KURVE_B = 300; // Einheiten im viewBox, nicht Bildpunkte
const KURVE_H = 64;

function verlauf(p: Werte) {
  const minute = p.requests?.minute ?? [];
  // At least two points: with one the x calculation divided by zero, and a NaN
  // in the path does not draw wrongly but not at all. The backend always
  // delivers fifty-nine, but a curve that silently disappears at one point
  // would be the most unpleasant bug of the lot.
  if (minute.length < 2) return null;

  const hoechste = Math.max(1, ...minute.map((s) => s.requests));
  const still = minute.every((s) => s.requests === 0);
  const x = (i: number) => (i / (minute.length - 1)) * KURVE_B;
  // Two units of air at the top, so the peak does not stick to the edge.
  const y = (v: number) => KURVE_H - 2 - (v / hoechste) * (KURVE_H - 6);

  const punkte = minute.map((sek, i) => `${x(i).toFixed(1)},${y(sek.requests).toFixed(1)}`);
  const linie = "M" + punkte.join(" L");
  const flaeche = `${linie} L${KURVE_B},${KURVE_H} L0,${KURVE_H} Z`;

  return (
    <div className="puls">
      <svg
        className="puls-kurve"
        viewBox={`0 0 ${KURVE_B} ${KURVE_H}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={
          still
            ? "Keine Anfragen in der letzten Minute"
            : `Anfragen je Sekunde in der letzten Minute, Spitze ${hoechste}`
        }
      >
        {/* A single guide line, at half height. A full grid would be more
            line than content at sixty-four units of height. */}
        <line
          x1="0"
          y1={y(hoechste / 2)}
          x2={KURVE_B}
          y2={y(hoechste / 2)}
          className="puls-hilfslinie"
        />
        <path d={flaeche} className="puls-flaeche" />
        <path d={linie} className="puls-linie" vectorEffect="non-scaling-stroke" />
        {/* Seconds with errors as a stroke on the base line. Colouring them
            into the area would not work, the area is one series; on the base
            line they stand where they belong, without disturbing the
            silhouette. */}
        {minute.map((sek, i) =>
          sek.errors > 0 || sek.rejected > 0 ? (
            <rect
              key={sek.secondsAgo}
              x={x(i) - 1}
              y={KURVE_H - 3}
              width={2}
              height={3}
              className={sek.errors > 0 ? "puls-marke fehler" : "puls-marke abgelehnt"}
            >
              <title>
                {`vor ${sek.secondsAgo} s: ${sek.rejected} abgewiesen, ${sek.errors} gescheitert`}
              </title>
            </rect>
          ) : null,
        )}
      </svg>
      <div className="puls-fuss muted small">
        <span>vor einer Minute</span>
        <span>{still ? "nichts los" : `Spitze ${hoechste}/s`}</span>
        <span>jetzt</span>
      </div>
    </div>
  );
}

// A fill level. The colour carries the seriousness, the track behind it is a
// lighter step of the same colour, so the state can be read across the whole
// bar and not only at its end.
function fuellstand(anteil: number) {
  const stufe = anteil >= 0.95 ? "eng" : anteil >= 0.7 ? "knapp" : "gut";
  return (
    <div className={"fuellstand " + stufe}>
      <div className="fuellstand-fuellung" style={{ width: `${Math.min(100, anteil * 100)}%` }} />
    </div>
  );
}

// The live figures of the last minute, polled only while they are on the screen:
// one request every two seconds is nothing, the same forever because somebody
// left the tab open would be background noise in every measurement.
export default function Puls() {
  const [puls] = useAbruf(api.puls, 2000);

  return (
    <>
      <h3>Letzte Minute</h3>
      {!puls ? (
        <div className="kennzahlreihe">
          {kennzahl("Anfragen je Sekunde", "-")}
          {kennzahl("Antwortzeit", "-")}
          {kennzahl("Gleichzeitig", "-")}
          {kennzahl("Verbindungen", "-")}
        </div>
      ) : (
        <>
          {/* Four numbers large, the rest small below them. The four are
              the ones somebody looks at while things are jamming;
              everything further is only read once one of them stands
              out. */}
          <div className="kennzahlreihe">
            {kennzahl(
              "Anfragen je Sekunde",
              (puls.requests?.perSecond ?? 0).toFixed(1),
              `${(puls.requests?.total ?? 0).toLocaleString()} seit dem Start`,
            )}
            {kennzahl(
              "Antwortzeit",
              <>
                {(puls.requests?.avgMs ?? 0).toFixed(0)}
                <span className="kennzahl-einheit">ms</span>
              </>,
              `längste ${(puls.requests?.peakMs ?? 0).toFixed(0)} ms`,
            )}
            {kennzahl("Gleichzeitig", puls.requests?.inFlight ?? 0, "gerade in Bearbeitung")}
            {kennzahl(
              "Verbindungen",
              <>
                {puls.pool.inUse}
                <span className="kennzahl-einheit">von {puls.pool.limit}</span>
              </>,
              fuellstand(puls.pool.limit > 0 ? puls.pool.inUse / puls.pool.limit : 0),
            )}
          </div>

          {verlauf(puls)}

          <p className="muted small">
            Letzte Minute, wird alle 2 s nachgeladen, solange dieser Bereich offen ist. Der eigene
            Abfrageweg zählt nicht mit, die laufende Sekunde fehlt. Striche unter der Linie sind
            abgewiesene (gelb) und gescheiterte (rot) Aufrufe.
          </p>

          {(puls.requests?.errors ?? 0) > 0 && (
            <div className="warnkasten">
              <strong>{puls.requests?.errors} gescheiterte Anfragen in der letzten Minute</strong>
              <div className="muted small">
                Antwortstatus ab 500, also nicht abgewiesen, sondern kaputt. Im Protokoll des
                Containers steht, woran.
              </div>
            </div>
          )}

          <h3>Einzelheiten</h3>
          <table className="tabelle uebersicht-tabelle">
            <tbody>
              <tr>
                <td>Abgewiesen / gescheitert, letzte Minute</td>
                <td className="zahl">
                  {puls.requests?.rejected ?? 0} /{" "}
                  <span className={(puls.requests?.errors ?? 0) > 0 ? "fehler-text" : undefined}>
                    {puls.requests?.errors ?? 0}
                  </span>
                </td>
              </tr>
              <tr>
                <td>Läuft seit</td>
                <td className="zahl">{laufzeit(puls.requests?.uptimeSec ?? 0)}</td>
              </tr>
              <tr>
                <td>Wartezeit auf eine Verbindung</td>
                <td className="zahl">
                  <span className={puls.pool.avgWaitMs > 1 ? "fehler-text" : undefined}>
                    {puls.pool.avgWaitMs < 0.01
                      ? "unter 0,01 ms"
                      : `${puls.pool.avgWaitMs.toFixed(2)} ms`}
                  </span>
                  <span className="muted">
                    {" "}
                    im Mittel über {puls.pool.acquires.toLocaleString()} Zugriffe
                  </span>
                </td>
              </tr>
              <tr>
                <td>Datenbank</td>
                <td className="zahl">
                  {puls.database.size || "unbekannt"}
                  <span className="muted">
                    {" "}
                    {puls.database.hitRatio === null
                      ? ""
                      : `· ${puls.database.hitRatio} % aus dem Speicher`}
                  </span>
                </td>
              </tr>
              <tr>
                <td>Speicher des Dienstes</td>
                <td className="zahl">
                  {puls.process.memoryMB.toFixed(1)} MB
                  <span className="muted">
                    {" "}
                    · {puls.process.goroutines} Aufgaben auf {puls.process.cores} Kernen
                  </span>
                </td>
              </tr>
            </tbody>
          </table>

          {puls.pool.avgWaitMs > 1 && (
            <div className="warnkasten">
              <strong>Anfragen warten auf eine Verbindung</strong>
              <div className="muted small">
                Im Mittel {puls.pool.avgWaitMs.toFixed(1)} ms, bevor eine Anfrage überhaupt mit der
                Datenbank sprechen darf. Der Vorrat steht auf {puls.pool.limit}; ohne Angabe nimmt
                pgx eine Verbindung je Kern. Höher setzen mit <code>pool_max_conns</code> in{" "}
                <code>DATABASE_URL</code>, dabei unter <code>max_connections</code> von PostgreSQL
                bleiben.
              </div>
            </div>
          )}
          {puls.database.hitRatio !== null && puls.database.hitRatio < 95 && (
            <div className="warnkasten">
              <strong>PostgreSQL liest von der Platte</strong>
              <div className="muted small">
                Unter 95 % kommt ein spürbarer Teil der Antworten nicht mehr aus dem Speicher. Das
                ist der Punkt, ab dem sich mehr <code>shared_buffers</code> lohnt, und vorher nicht.
              </div>
            </div>
          )}
        </>
      )}
    </>
  );
}
