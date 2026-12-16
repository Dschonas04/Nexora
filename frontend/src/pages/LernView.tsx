// Learning mode: practise the flashcards made from pages.
//
// One card at a time, question first. The answer comes on a click or the space
// bar, then the reader says whether they knew it. That is the whole method of a
// Leitner box: what one knew rests for longer and longer, what one did not
// comes back at once. A card answered wrong in this round is asked again at its
// end, so a round ends with everything at least once right.
import { useCallback, useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";

import { Lernkarte, Lernstand, Space, api } from "../api/client";

const KAESTEN = ["new", "1 day", "3 days", "1 week", "2 weeks", "1 month"];

export default function LernView({ onGelernt }: { onGelernt: () => void }) {
  const nav = useNavigate();
  const [suche, setSuche] = useSearchParams();
  const seite = suche.get("page") ?? "";
  const space = suche.get("space") ?? "";

  const [spaces, setSpaces] = useState<Space[]>([]);
  const [stand, setStand] = useState<Lernstand | null>(null);
  const [runde, setRunde] = useState<Lernkarte[]>([]);
  const [pos, setPos] = useState(0);
  const [aufgedeckt, setAufgedeckt] = useState(false);
  const [richtig, setRichtig] = useState(0);
  const [falsch, setFalsch] = useState(0);
  const [fehler, setFehler] = useState("");

  const laden = useCallback(
    (alle = false) => {
      setFehler("");
      api
        .lernen({ page: seite || undefined, space: space || undefined, all: alle })
        .then((s) => {
          setStand(s);
          setRunde(s.cards);
          setPos(0);
          setAufgedeckt(false);
          setRichtig(0);
          setFalsch(0);
        })
        .catch((e) => setFehler((e as Error).message));
    },
    [seite, space],
  );

  useEffect(() => {
    laden();
  }, [laden]);

  useEffect(() => {
    api.listSpaces().then(setSpaces).catch(() => {});
  }, []);

  const karte = pos < runde.length ? runde[pos] : null;

  const bewerten = useCallback(
    async (gewusst: boolean) => {
      if (!karte) return;
      try {
        await api.lernkarteBewerten(karte.id, gewusst);
      } catch (e) {
        setFehler((e as Error).message);
        return;
      }
      if (gewusst) setRichtig((n) => n + 1);
      else {
        setFalsch((n) => n + 1);
        // Once more at the end of this round.
        setRunde((r) => [...r, karte]);
      }
      setPos((p) => p + 1);
      setAufgedeckt(false);
      onGelernt();
    },
    [karte, onGelernt],
  );

  // Space or Enter shows the answer, then the arrows (or J and N) answer.
  useEffect(() => {
    const taste = (e: KeyboardEvent) => {
      const ziel = e.target as HTMLElement | null;
      if (ziel && /^(INPUT|TEXTAREA|SELECT)$/.test(ziel.tagName)) return;
      if (!karte) return;
      if (!aufgedeckt && (e.key === " " || e.key === "Enter")) {
        e.preventDefault();
        setAufgedeckt(true);
      } else if (aufgedeckt && (e.key === "ArrowRight" || e.key === "j")) {
        e.preventDefault();
        bewerten(true);
      } else if (aufgedeckt && (e.key === "ArrowLeft" || e.key === "n")) {
        e.preventDefault();
        bewerten(false);
      }
    };
    window.addEventListener("keydown", taste);
    return () => window.removeEventListener("keydown", taste);
  }, [karte, aufgedeckt, bewerten]);

  const filter = (wert: string) => {
    const neu = new URLSearchParams();
    if (wert) neu.set("space", wert);
    setSuche(neu);
  };

  const seitenTitel = seite && stand?.cards[0]?.pageTitle;

  return (
    <div className="editor-scroll">
      <div className="page wide">
        <h1 className="view-title">Learn</h1>
        <p className="muted">
          Flashcards from your pages. What you knew rests for longer and longer, what you did
          not comes back soon.
        </p>

        <div className="postfach-leiste">
          {seite ? (
            <>
              <span className="small">Only this page</span>
              {seitenTitel && <strong className="small">{seitenTitel}</strong>}
              <button className="link-btn" onClick={() => setSuche(new URLSearchParams())}>
                All cards
              </button>
            </>
          ) : (
            <select value={space} onChange={(e) => filter(e.target.value)} aria-label="Space">
              <option value="">All spaces</option>
              {spaces.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          )}
          <span className="wachsen" />
          {stand && stand.total > 0 && (
            <span className="muted small">
              {`${stand.due} due of ${stand.total}`}
            </span>
          )}
        </div>

        {stand && stand.total > 0 && (
          <div className="lern-kaesten" aria-label="Boxes">
            {stand.boxes.map((n, i) => (
              <div key={i} className="lern-kasten" title={KAESTEN[i]}>
                <div className="lern-kasten-balken">
                  <div style={{ height: `${stand.total ? (n / stand.total) * 100 : 0}%` }} />
                </div>
                <div className="kachel-wert">{n}</div>
                <div className="kachel-titel">{KAESTEN[i]}</div>
              </div>
            ))}
          </div>
        )}

        {fehler && <div className="fehler">{fehler}</div>}

        {stand && stand.total === 0 && (
          <div className="postfach-leer">
            <strong>No flashcards yet.</strong>
            <p className="muted small">
              Open a page and choose “Make cards from the page” at the bottom. Headings, lines
              like “term: explanation” and tables become cards.
            </p>
          </div>
        )}

        {karte && (
          <div className="lern-karte">
            <div className="lern-karte-kopf muted small">
              <button className="link-btn" onClick={() => nav(`/page/${karte.pageId}`)}>
                {karte.pageTitle || "Untitled"}
              </button>
              <span className="wachsen" />
              <span>
                {`${pos + 1} / ${runde.length}`}
              </span>
            </div>
            <div className="lern-frage">{karte.question}</div>
            {aufgedeckt ? (
              <>
                <div className="lern-antwort">{karte.answer}</div>
                <div className="lern-knoepfe">
                  <button className="btn lern-nein" onClick={() => bewerten(false)}>
                    ← Did not know
                  </button>
                  <button className="btn btn-primary" onClick={() => bewerten(true)}>
                    Knew it →
                  </button>
                </div>
              </>
            ) : (
              <div className="lern-knoepfe">
                <button className="btn btn-primary" onClick={() => setAufgedeckt(true)}>
                  Show answer
                </button>
              </div>
            )}
            <p className="muted small lern-tasten">
              Space shows the answer, → knew it, ← did not know.
            </p>
          </div>
        )}

        {stand && stand.total > 0 && !karte && (
          <div className="postfach-leer">
            {richtig + falsch > 0 ? (
              <>
                <strong>Round done.</strong>
                <p className="muted small">
                  {`${richtig} right, ${falsch} wrong.`}
                </p>
              </>
            ) : (
              <>
                <strong>Nothing due.</strong>
                <p className="muted small">Everything rests until its next turn.</p>
              </>
            )}
            <div className="lern-knoepfe">
              <button className="btn" onClick={() => laden()}>
                Next round
              </button>
              <button className="btn" onClick={() => laden(true)}>
                Practise ahead
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
