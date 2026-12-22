// The settings manager, for administrators.
//
// Laid out like a settings application rather than one long page: categories on
// the left, one topic at a time on the right. With a dozen settings and four
// times as many facts about the system, a single scroll would bury everything
// that is not at the top.
//
// One distinction runs through the whole page and matters more than any single
// field: some values can be changed while the server runs, others are fixed at
// start. Mixing them would produce switches that quietly do nothing, so the
// fixed ones are always marked as belonging to config.conf.
import { Fragment, ReactNode, useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router";

import { Einstellung, SystemZustand, api } from "../api/client";
import { useAuth } from "../auth";
import WebhooksTeil from "../components/WebhooksTeil";
import { useDesign } from "../design";
import AdminView from "./AdminView";
import GruppenView from "./GruppenView";
import PruefspurView from "./PruefspurView";
import Anhaenge from "./einstellungen/Anhaenge";
import Anmeldungen from "./einstellungen/Anmeldungen";
import Datenbank from "./einstellungen/Datenbank";
import Lizenz from "./einstellungen/Lizenz";
import Sicherheit from "./einstellungen/Sicherheit";
import Sitzungen from "./einstellungen/Sitzungen";
import Suche from "./einstellungen/Suche";
import System from "./einstellungen/System";
import Uebersicht from "./einstellungen/Uebersicht";
import Verzeichnis from "./einstellungen/Verzeichnis";
import Wartung from "./einstellungen/Wartung";
import Zusammenarbeit from "./einstellungen/Zusammenarbeit";
import ZweitfaktorTeil from "./einstellungen/ZweitfaktorTeil";
import { ALTE_ADRESSE, BEREICHE, Bereich, TEIL_TITEL, Teil } from "./einstellungen/bereiche";
import { Verwaltung, VerwaltungKontext } from "./einstellungen/gemeinsam";

// Each part loads what it needs when it appears: the list of sign-in attempts
// does not come along because somebody changes the session length.
const TEILE: Record<Teil, ReactNode> = {
  uebersicht: <Uebersicht />,
  nutzer: <AdminView />,
  gruppen: <GruppenView />,
  zusammen: <Zusammenarbeit />,
  zweitfaktor: <ZweitfaktorTeil />,
  sicherheit: <Sicherheit />,
  ldap: <Verzeichnis />,
  anmeldungen: <Anmeldungen />,
  sitzungen: <Sitzungen />,
  datenbank: <Datenbank />,
  suche: <Suche />,
  anhaenge: <Anhaenge />,
  lizenz: <Lizenz />,
  protokoll: <PruefspurView />,
  system: <System />,
  wartung: <Wartung />,
  webhooks: <WebhooksTeil />,
};

export default function EinstellungenView() {
  const { user } = useAuth();
  const { neuLaden: designNeuLaden } = useDesign();

  // The open section stands in the address, not in the state. That way a section
  // can be linked, the back button leads into the previous one, and the old
  // addresses for users and groups can point here.
  const nav = useNavigate();
  const { bereich: ausAdresse } = useParams();
  const offen =
    BEREICHE.find((b) => b.id === ausAdresse) ??
    BEREICHE.find((b) => b.id === ALTE_ADRESSE[ausAdresse ?? ""]) ??
    BEREICHE[0];
  const setBereich = (b: Bereich) => nav("/einstellungen/" + b);

  // A link to a topic group. If the group lies further down on the same page,
  // the page has to scroll there, otherwise the click visibly does nothing.
  const [sprung, setSprung] = useState<Teil | null>(null);
  const zuTeil = (t: Teil) => {
    const b = BEREICHE.find((x) => x.teile.includes(t));
    if (!b) return;
    if (b.id !== offen.id) setBereich(b.id);
    setSprung(t);
  };
  useEffect(() => {
    const ziel = sprung && document.getElementById("teil-" + sprung);
    if (!ziel) return;
    ziel.scrollIntoView({ block: "start", behavior: "smooth" });
    setSprung(null);
  }, [sprung, offen.id]);

  const [liste, setListe] = useState<Einstellung[]>([]);
  const [zustand, setZustand] = useState<SystemZustand | null>(null);
  const [entwurf, setEntwurf] = useState<Record<string, string>>({});
  const [meldung, setMeldung] = useState<{ text: string; type: "ok" | "fehler" } | null>(null);
  const [laeuft, setLaeuft] = useState<string | null>(null);
  const [laedt, setLaedt] = useState(true);

  const melden = (text: string, type: "ok" | "fehler" = "ok") => setMeldung({ text, type });
  const ausfuehren = async (name: string, tun: () => Promise<void>) => {
    setLaeuft(name);
    setMeldung(null);
    try {
      await tun();
    } catch (e) {
      melden((e as Error).message, "fehler");
    } finally {
      setLaeuft(null);
    }
  };

  const laden = useCallback(() => {
    setLaedt(true);
    Promise.all([api.einstellungen(), api.systemZustand()])
      .then(([e, z]) => {
        setListe(e);
        setZustand(z);
        setEntwurf(Object.fromEntries(e.map((x) => [x.key, x.value])));
      })
      .catch((err: Error & { status?: number }) =>
        setMeldung({
          text: err.status === 403 ? "Nur für Administratoren." : err.message,
          type: "fehler",
        }),
      )
      .finally(() => setLaedt(false));
  }, []);

  useEffect(laden, [laden]);

  const speichern = (e: Einstellung, wert: string) =>
    ausfuehren(e.key, async () => {
      try {
        await api.einstellungSetzen(e.key, wert);
      } catch (err) {
        setEntwurf((v) => ({ ...v, [e.key]: e.value }));
        throw err;
      }
      melden(`„${e.title}“ gespeichert.`);
      // Drop the draft: for a secret the field would otherwise keep the typed
      // value and the save button, since the server never sends it back.
      setEntwurf(({ [e.key]: _, ...rest }) => rest);
      nachAenderung(e);
    });

  const zuruecksetzen = (e: Einstellung) =>
    ausfuehren(e.key, async () => {
      await api.einstellungZuruecksetzen(e.key);
      melden(`„${e.title}“ folgt wieder der config.conf.`);
      nachAenderung(e);
    });

  // The page width comes from the same request as the appearance. Without
  // reloading it the workspace showed the old width until a page reload.
  const nachAenderung = (e: Einstellung) => {
    if (e.key === "seitenbreite") designNeuLaden();
    laden();
  };

  if (user?.role !== "admin") {
    return (
      <div className="page-pad">
        <h2>Verwaltung</h2>
        <p className="muted">Diese Seite ist Administratoren vorbehalten.</p>
      </div>
    );
  }
  if (laedt && !zustand) return <div className="page-pad muted">Lädt…</div>;

  const feld = (schluessel: string) => {
    const e = liste.find((x) => x.key === schluessel);
    if (!e) return null;
    const geheim = e.type === "geheim";
    const w = entwurf[e.key] ?? e.value;
    const geaendert = geheim ? (entwurf[e.key] ?? "") !== "" : w !== e.value;

    return (
      <div className="einstellung" key={e.key}>
        <div className="einstellung-kopf">
          <div>
            <div className="einstellung-titel">
              {e.title}
              <code className="einstellung-schluessel">{e.key}</code>
              {e.fromEnv && (
                <code
                  className="einstellung-schluessel umgebung"
                  title="Umgebungsvariable, gelesen beim Start"
                >
                  {e.fromEnv}
                </code>
              )}
            </div>
            <div className="einstellung-erklaerung">{e.description}</div>
            {e.warning && <div className="einstellung-warnung">{e.warning}</div>}
          </div>

          <div className="einstellung-feld">
            {e.type === "janein" ? (
              <label className="schalter">
                <input
                  type="checkbox"
                  checked={w === "ja"}
                  disabled={laeuft === e.key}
                  onChange={(ev) => speichern(e, ev.target.checked ? "ja" : "nein")}
                />
                <span>{w === "ja" ? "an" : "aus"}</span>
              </label>
            ) : (
              <>
                <input
                  type={e.type === "zahl" ? "number" : geheim ? "password" : "text"}
                  value={w}
                  disabled={laeuft === e.key}
                  autoComplete={geheim ? "new-password" : undefined}
                  placeholder={
                    e.type === "liste"
                      ? "leer = keine Einschränkung"
                      : geheim
                        ? e.isSet
                          ? "hinterlegt, zum Ändern neu eingeben"
                          : "nicht gesetzt"
                        : undefined
                  }
                  onChange={(ev) => setEntwurf((v) => ({ ...v, [e.key]: ev.target.value }))}
                  onKeyDown={(ev) => {
                    if (ev.key === "Enter" && geaendert) speichern(e, w);
                  }}
                />
                {geaendert && (
                  <button className="btn" onClick={() => speichern(e, w)}>
                    Speichern
                  </button>
                )}
              </>
            )}
          </div>
        </div>
        {herkunft(e)}
      </div>
    );
  };

  const herkunft = (e: Einstellung) => (
    <div className="einstellung-fuss muted small">
      {e.fromFile ? (
        <>
          Wert stammt aus <code>config.conf</code>
        </>
      ) : (
        <>
          hier gesetzt
          {e.updatedBy && <> von {e.updatedBy}</>}
          {e.updatedAt && <> am {e.updatedAt}</>}
          {" · "}
          <button className="link-btn" onClick={() => zuruecksetzen(e)}>
            zurücksetzen auf {e.default || "leer"}
          </button>
        </>
      )}
    </div>
  );

  if (!zustand) return <div className="page-pad fehler">{meldung?.text}</div>;
  const verwaltung: Verwaltung = {
    zustand,
    feld,
    eingestellt: (k) => entwurf[k] ?? "",
    neuLaden: laden,
    melden,
    laeuft,
    ausfuehren,
    zuTeil,
  };

  return (
    <VerwaltungKontext.Provider value={verwaltung}>
      <div className="einstellungen-manager">
        <nav className="einstellungen-nav">
          <div className="einstellungen-nav-titel">Verwaltung</div>
          {BEREICHE.map((b) => (
            <button
              key={b.id}
              className={"einstellungen-nav-eintrag" + (offen.id === b.id ? " aktiv" : "")}
              onClick={() => setBereich(b.id)}
            >
              {b.title}
            </button>
          ))}
        </nav>

        <div className="einstellungen-inhalt">
          {/* The heading used to stand only in the sidebar on the left. An area with a
            single part thereby got by without a title at all: one read the
            first table without anything anywhere saying what one was looking
            at. The short sentence below it explains the area once and therefore
            no longer has to be repeated beside every entry of the sidebar. */}
          <header className="einstellungen-kopf">
            <h1>{offen.title}</h1>
            <p>{offen.unter}</p>
          </header>
          {meldung && (
            <div className={meldung.type === "ok" ? "hinweis-ok" : "fehler"}>{meldung.text}</div>
          )}
          {offen.teile.map((t) => (
            <Fragment key={t}>
              {/* Always an h2, so the hierarchy runs h1 -> h2 -> h3 without a gap.
                Only for screen readers: every part opens with a heading of its
                own, and a grey title above it said the same thing twice. */}
              <h2 className="teil-titel nur-vorlesen" id={"teil-" + t}>
                {TEIL_TITEL[t]}
              </h2>
              {TEILE[t]}
            </Fragment>
          ))}
        </div>
      </div>
    </VerwaltungKontext.Provider>
  );
}
