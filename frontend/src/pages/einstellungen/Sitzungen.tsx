import { useState } from "react";

import { api } from "../../api/client";
import KurzeZeilen from "../../components/Kurzliste";
import Listenkopf from "../../components/Listenkopf";
import { useRueckfrage } from "../../components/Rueckfrage";
import { passt, useAbruf, useVerwaltung, zeitpunkt } from "./gemeinsam";

export default function Sitzungen() {
  const frage = useRueckfrage();
  const { melden } = useVerwaltung();
  const [sitzungen, sitzungenLaden] = useAbruf(() => api.sitzungen().catch(() => []));
  const [filter, setFilter] = useState("");

  const sichtbar = (sitzungen ?? []).filter((si) => passt(filter, si.browser, si.ip));
  return (
    <>
      <Listenkopf
        titel="Angemeldete Geräte"
        zahl={
          sitzungen === null
            ? "wird geladen"
            : `${sitzungen.length} ${sitzungen.length === 1 ? "Sitzung" : "Sitzungen"}`
        }
        filter={filter}
        setFilter={setFilter}
        platzhalter="Filtern nach Gerät oder Adresse"
      >
        {(sitzungen?.length ?? 0) > 1 && (
          <button
            className="btn"
            onClick={async () => {
              if (
                !(await frage({
                  titel: "Überall sonst abmelden",
                  text: "Alle anderen Sitzungen werden beendet. Diese hier bleibt bestehen.",
                  bestaetigen: "Alle anderen beenden",
                  gefaehrlich: true,
                }))
              )
                return;
              const r = await api.sitzungenBeenden().catch(() => null);
              if (r) melden(`${r.ended} Sitzung(en) beendet.`);
              sitzungenLaden();
            }}
          >
            Überall sonst abmelden
          </button>
        )}
      </Listenkopf>
      <p className="muted small">
        Eine Zeile je Sitzung, jede einzeln widerrufbar. Ab der halben Laufzeit verlängert der
        nächste Aufruf die Frist und setzt das Cookie neu.
      </p>
      <div className="tabelle-rollen">
        <table className="tabelle">
          <thead>
            <tr>
              <th>Gerät</th>
              <th>Adresse</th>
              <th>Zuletzt</th>
              <th>Läuft ab</th>
              <th />
            </tr>
          </thead>
          <tbody>
            <KurzeZeilen
              alle={sichtbar}
              spalten={5}
              zeile={(si) => (
                <tr key={si.id}>
                  <td>
                    {si.browser}
                    {si.current && (
                      <span className="pill frei" style={{ marginLeft: 8 }}>
                        dieses Gerät
                      </span>
                    )}
                  </td>
                  <td className="muted small">{si.ip || "-"}</td>
                  <td className="muted small">{zeitpunkt(si.lastSeenAt)}</td>
                  <td className="muted small">{zeitpunkt(si.expiresAt)}</td>
                  <td className="zeilen-aktionen">
                    <button
                      className="btn-schlicht gefaehrlich"
                      onClick={async () => {
                        if (
                          !(await frage({
                            titel: si.current ? "Hier abmelden" : "Sitzung beenden",
                            text: si.current
                              ? "Diese Sitzung ist die, mit der du gerade arbeitest. Nach dem Beenden musst du dich neu anmelden."
                              : `Die Sitzung auf ${si.browser} wird sofort ungültig. Wer sie benutzt, landet auf der Anmeldeseite.`,
                            bestaetigen: "Beenden",
                            gefaehrlich: !si.current,
                          }))
                        )
                          return;
                        await api.sitzungBeenden(si.id).catch(() => {});
                        if (si.current) window.location.href = "/login";
                        else sitzungenLaden();
                      }}
                    >
                      Beenden
                    </button>
                  </td>
                </tr>
              )}
            />
            {sichtbar.length === 0 && (
              <tr>
                <td colSpan={5} className="muted">
                  {sitzungen === null
                    ? "Wird geladen…"
                    : sitzungen.length === 0
                      ? "Keine gespeicherte Sitzung."
                      : "Keine Sitzung passt auf den Filter."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
