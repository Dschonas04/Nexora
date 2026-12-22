import { useState } from "react";

import Listenkopf from "../../components/Listenkopf";
import { bytes, kachel, useVerwaltung } from "./gemeinsam";

export default function Datenbank() {
  const { zustand: z } = useVerwaltung();
  const [filter, setFilter] = useState("");

  return (
    <>
      <h3>Datenbank</h3>
      <div className="kachelreihe">
        {kachel(z.database?.size ?? "-", "Gesamtgröße")}
        {kachel(z.database?.version || "-", "PostgreSQL")}
        {kachel(bytes(z.attachmentBytes ?? 0), "Anhänge (auf Platte)")}
      </div>
      <p className="muted small">
        Anhänge liegen als Dateien im Datenverzeichnis, nicht in der Datenbank. Ein reiner
        Datenbank-Dump ist deshalb unvollständig.
      </p>

      <Listenkopf
        titel="Größte Tabellen"
        zahl={`${(z.database?.tables ?? []).length}`}
        filter={filter}
        setFilter={setFilter}
        platzhalter="Filtern nach Name"
      />
      <table className="tabelle">
        <thead>
          <tr>
            <th>Tabelle</th>
            <th>Zeilen</th>
            <th>Belegt</th>
          </tr>
        </thead>
        <tbody>
          {(z.database?.tables ?? [])
            .filter((t) => t.name.includes(filter.trim().toLowerCase()))
            .map((t) => (
              <tr key={t.name}>
                <td>
                  <code>{t.name}</code>
                </td>
                <td>{t.rows}</td>
                <td>{t.bytes}</td>
              </tr>
            ))}
        </tbody>
      </table>
      <p className="muted small">
        Die Zeilenzahl kommt aus <code>pg_stat_user_tables.n_live_tup</code>, ist also geschätzt und
        nicht gezählt. Nach vielen Änderungen liegt sie daneben, bis ANALYZE lief.
      </p>
    </>
  );
}
