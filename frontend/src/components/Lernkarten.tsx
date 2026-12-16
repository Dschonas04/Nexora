// Flashcards of one page, under the page like the comments.
//
// Folded by default: most of the time one reads a page and does not want a
// list of cards in the way. The closed state still says how many there are and
// how many are due, and offers the two things one does with them: make them
// and practise them.
import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router";

import { Lernkarte, api } from "../api/client";

export default function Lernkarten({ pageId }: { pageId: string }) {
  const nav = useNavigate();
  const [karten, setKarten] = useState<Lernkarte[]>([]);
  const [faellig, setFaellig] = useState(0);
  const [ki, setKi] = useState(false);
  const [offen, setOffen] = useState(false);
  const [laeuft, setLaeuft] = useState<"" | "regel" | "ki">("");
  const [meldung, setMeldung] = useState("");
  const [fehler, setFehler] = useState("");
  const [frage, setFrage] = useState("");
  const [antwort, setAntwort] = useState("");
  const [bearbeitet, setBearbeitet] = useState<string | null>(null);
  const [eFrage, setEFrage] = useState("");
  const [eAntwort, setEAntwort] = useState("");

  const laden = useCallback(() => {
    api.lernkarten(pageId).then(setKarten).catch(() => setKarten([]));
    api
      .lernen({ page: pageId })
      .then((s) => {
        setFaellig(s.due);
        setKi(s.ai);
      })
      .catch(() => {});
  }, [pageId]);

  useEffect(() => {
    setOffen(false);
    setMeldung("");
    setFehler("");
    laden();
  }, [laden]);

  const erzeugen = async (art: "regel" | "ki") => {
    setLaeuft(art);
    setFehler("");
    setMeldung("");
    try {
      const e = await api.lernkartenErzeugen(pageId, art === "ki");
      setMeldung(
        e.found === 0
          ? "No cards found. Headings, lines like “term: explanation” and tables become cards."
          : `${e.created} new, ${e.updated} updated`,
      );
      setOffen(true);
      laden();
    } catch (err) {
      setFehler((err as Error).message);
    } finally {
      setLaeuft("");
    }
  };

  const anlegen = async () => {
    setFehler("");
    try {
      await api.lernkarteAnlegen(pageId, frage, antwort);
      setFrage("");
      setAntwort("");
      laden();
    } catch (err) {
      setFehler((err as Error).message);
    }
  };

  const speichern = async (id: string) => {
    setFehler("");
    try {
      await api.lernkarteAendern(id, eFrage, eAntwort);
      setBearbeitet(null);
      laden();
    } catch (err) {
      setFehler((err as Error).message);
    }
  };

  const loeschen = async (id: string) => {
    await api.lernkarteLoeschen(id).catch(() => {});
    laden();
  };

  const alleLoeschen = async () => {
    if (!confirm("Remove all your flashcards of this page?")) return;
    await api.lernkartenLeeren(pageId).catch(() => {});
    laden();
  };

  return (
    <div className="lernkarten">
      <div className="kommentare-kopf">
        <h3>Flashcards</h3>
        {karten.length > 0 && (
          <button className="link-btn" onClick={() => setOffen((v) => !v)}>
            {offen ? "Hide cards" : `Show ${karten.length} cards`}
          </button>
        )}
      </div>

      <div className="lernkarten-leiste">
        {karten.length > 0 && (
          <span className="muted small">
            {faellig > 0 ? `${faellig} due` : "Nothing due"}
          </span>
        )}
        <span className="wachsen" />
        {karten.length > 0 && (
          <button className="btn btn-primary" onClick={() => nav(`/lernen?page=${pageId}`)}>
            Practise
          </button>
        )}
        <button className="btn" disabled={laeuft !== ""} onClick={() => erzeugen("regel")}>
          {laeuft === "regel" ? "Making cards…" : "Make cards from the page"}
        </button>
        {ki && (
          <button className="btn" disabled={laeuft !== ""} onClick={() => erzeugen("ki")}>
            {laeuft === "ki" ? "The model is writing…" : "Make cards with the language model"}
          </button>
        )}
      </div>
      {meldung && <p className="muted small">{meldung}</p>}
      {fehler && <div className="fehler">{fehler}</div>}

      {offen && (
        <>
          <ul className="lernkarten-liste">
            {karten.map((k) =>
              bearbeitet === k.id ? (
                <li key={k.id} className="lernkarte-zeile">
                  <input className="input" value={eFrage} onChange={(e) => setEFrage(e.target.value)} />
                  <textarea rows={3} value={eAntwort} onChange={(e) => setEAntwort(e.target.value)} />
                  <div className="kommentar-aktionen">
                    <button className="btn" onClick={() => setBearbeitet(null)}>
                      Cancel
                    </button>
                    <button className="btn btn-primary" onClick={() => speichern(k.id)}>
                      Save
                    </button>
                  </div>
                </li>
              ) : (
                <li key={k.id} className="lernkarte-zeile">
                  <div className="lernkarte-frage">{k.question}</div>
                  <div className="lernkarte-antwort">{k.answer}</div>
                  <div className="lernkarte-fuss muted small">
                    <span>{k.box === 0 ? "new" : `box ${k.box}`}</span>
                    {k.source === "ki" && <span>language model</span>}
                    {k.source === "hand" && <span>by hand</span>}
                    <span className="wachsen" />
                    <button
                      className="link-btn"
                      onClick={() => {
                        setBearbeitet(k.id);
                        setEFrage(k.question);
                        setEAntwort(k.answer);
                      }}
                    >
                      Edit
                    </button>
                    <button className="link-btn" onClick={() => loeschen(k.id)}>
                      Delete
                    </button>
                  </div>
                </li>
              ),
            )}
          </ul>
          {karten.length > 1 && (
            <button className="link-btn" onClick={alleLoeschen}>
              Remove all cards of this page
            </button>
          )}
        </>
      )}

      {(offen || karten.length === 0) && (
        <div className="lernkarte-neu">
          <input
            className="input"
            placeholder="Question"
            value={frage}
            onChange={(e) => setFrage(e.target.value)}
          />
          <textarea
            rows={2}
            placeholder="Answer"
            value={antwort}
            onChange={(e) => setAntwort(e.target.value)}
          />
          <div className="kommentar-aktionen">
            <button className="btn" disabled={!frage.trim() || !antwort.trim()} onClick={anlegen}>
              Add card
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
