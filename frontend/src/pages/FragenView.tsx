// Ask the wiki: a question in one's own words, an answer from one's own pages.
//
// The sources stand below every answer and are the point of it: a language model
// can be wrong, and one click shows the page it relied on. The conversation
// lives only in this view and is gone when one leaves it.
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";

import { FragenStand, Quelle, Space, api } from "../api/client";
import Antworttext from "../components/Antworttext";
import { uebersetze, useSprache } from "../sprache";

interface Runde {
  frage: string;
  antwort: string;
  quellen: Quelle[];
  stand: "laeuft" | "fertig" | "fehler";
  fehler?: string;
}

// One entry per page: those named in the answer, or all that were found if it
// names none.
function belege(r: Runde): { genannt: boolean; liste: Quelle[] } {
  const seiten = r.quellen.filter((q, i) => r.quellen.findIndex((x) => x.id === q.id) === i);
  const genannt = new Set([...r.antwort.matchAll(/\[(\d+(?:\s*,\s*\d+)*)\]/g)].flatMap((m) => m[1].split(",").map(Number)));
  const nur = seiten.filter((q) => genannt.has(q.nr));
  return nur.length > 0 ? { genannt: true, liste: nur } : { genannt: false, liste: seiten };
}

function Belege({ runde, oeffnen }: { runde: Runde; oeffnen: (id: string) => void }) {
  const { genannt, liste } = belege(runde);
  if (!genannt) {
    return (
      <details className="muted small">
        <summary>Pages looked at</summary>
        {liste.map((q) => (
          <div key={q.id}>
            <button type="button" className="link-btn notranslate" onClick={() => oeffnen(q.id)}>
              {q.title}
            </button>
          </div>
        ))}
      </details>
    );
  }
  return (
    <ul className="frage-quellen">
      {liste.map((q) => (
        <li key={q.id}>
          <span className="frage-beleg fest">{q.nr}</span>
          <button type="button" className="link-btn notranslate" onClick={() => oeffnen(q.id)}>
            {q.title}
          </button>
          {q.space && <span className="muted small notranslate">{q.space}</span>}
        </li>
      ))}
    </ul>
  );
}

export default function FragenView() {
  const nav = useNavigate();
  const sprache = useSprache();
  const [stand, setStand] = useState<FragenStand | null>(null);
  const [spaces, setSpaces] = useState<Space[]>([]);
  const [space, setSpace] = useState("");
  const [frage, setFrage] = useState("");
  const [runden, setRunden] = useState<Runde[]>([]);
  const abbruch = useRef<AbortController | null>(null);
  const ende = useRef<HTMLDivElement>(null);
  const feld = useRef<HTMLTextAreaElement>(null);
  const laeuft = runden[runden.length - 1]?.stand === "laeuft";

  useEffect(() => {
    api.fragenStand().then(setStand).catch(() => setStand(null));
    api.listSpaces().then(setSpaces).catch(() => {});
    return () => abbruch.current?.abort();
  }, []);

  const oeffnen = useCallback((id: string) => nav(`/page/${id}`), [nav]);

  const letzte = (aendern: (r: Runde) => Runde) =>
    setRunden((l) => l.map((r, i) => (i === l.length - 1 ? aendern(r) : r)));

  const stellen = async () => {
    const text = frage.trim();
    if (!text || laeuft) return;
    const verlauf = runden
      .filter((r) => r.stand === "fertig" && r.antwort)
      .map((r) => ({ question: r.frage, answer: r.antwort }));
    setFrage("");
    setRunden((l) => [...l, { frage: text, antwort: "", quellen: [], stand: "laeuft" }]);
    requestAnimationFrame(() => ende.current?.scrollIntoView({ block: "end" }));
    const steuer = new AbortController();
    abbruch.current = steuer;
    try {
      await api.fragen({ question: text, space: space || undefined, history: verlauf }, steuer.signal, (z) => {
        if (z.type === "sources") letzte((r) => ({ ...r, quellen: z.sources }));
        else if (z.type === "text") letzte((r) => ({ ...r, antwort: r.antwort + z.text }));
        else if (z.type === "error") throw new Error(z.error);
      });
      letzte((r) => ({ ...r, stand: "fertig" }));
    } catch (e) {
      if (steuer.signal.aborted) letzte((r) => ({ ...r, stand: "fertig" }));
      else letzte((r) => ({ ...r, stand: "fehler", fehler: (e as Error).message }));
    }
    feld.current?.focus();
  };

  return (
    <div className="editor-scroll">
      <div className="page wide">
        <h1 className="view-title">Ask the wiki</h1>
        <p className="muted">
          Answers come from the pages you may read, with their sources. Check them there when it matters.
        </p>

        {stand && !stand.available && (
          <div className="postfach-leer">
            <strong>No language model is set up.</strong>
            <p className="muted small">
              An administrator enters its address under Administration, Content.
            </p>
          </div>
        )}
        {stand?.available && stand.ready < stand.pages * 0.9 && (
          <p className="muted small">
            {`${stand.ready} of ${stand.pages} pages are prepared. Until all are, answers may miss something.`}
          </p>
        )}

        {runden.map((r, i) => (
          <section key={i} className="frage-runde">
            <h2 className="frage-titel notranslate">{r.frage}</h2>
            {r.antwort ? (
              <Antworttext text={r.antwort} quellen={r.quellen} oeffnen={oeffnen} />
            ) : (
              r.stand === "laeuft" && (
                <p className="muted" role="status">
                  {r.quellen.length === 0 ? "Searching the pages…" : "Reading the pages…"}
                </p>
              )
            )}
            {r.stand === "fertig" && !r.antwort && r.quellen.length === 0 && (
              <p>No page fits this question.</p>
            )}
            {r.stand === "fehler" && <div className="fehler">{r.fehler}</div>}
            {r.stand !== "laeuft" && r.quellen.length > 0 && <Belege runde={r} oeffnen={oeffnen} />}
          </section>
        ))}

        {stand?.available && (
          <form
            className="frage-eingabe"
            onSubmit={(e) => {
              e.preventDefault();
              void stellen();
            }}
          >
            <textarea
              ref={feld}
              autoFocus
              rows={2}
              maxLength={2000}
              value={frage}
              // A textarea is left alone by the translation, hence by hand.
              placeholder={uebersetze(runden.length === 0 ? "What would you like to know?" : "Ask a follow-up question", sprache) ?? undefined}
              aria-label="Question"
              onChange={(e) => setFrage(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void stellen();
                }
              }}
            />
            <div className="frage-leiste">
              <select value={space} onChange={(e) => setSpace(e.target.value)} aria-label="Space">
                <option value="">All spaces</option>
                {spaces.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <span className="wachsen" />
              {runden.length > 0 && !laeuft && (
                <button type="button" className="btn" onClick={() => setRunden([])}>
                  Start over
                </button>
              )}
              {laeuft ? (
                <button type="button" className="btn" onClick={() => abbruch.current?.abort()}>
                  Stop
                </button>
              ) : (
                <button type="submit" className="btn btn-primary" disabled={!frage.trim()}>
                  Ask
                </button>
              )}
            </div>
          </form>
        )}
        <div ref={ende} />
      </div>
    </div>
  );
}
