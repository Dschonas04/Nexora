// Wiki care: broken links, pages nobody finds, pages nobody has touched.
//
// Only what needs attention gets a section. What is in order is named in one
// line at the top, so that an empty page is good news and not a riddle.
import { Fragment, ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";

import { PageMeta, PflegeStand, Space, api } from "../api/client";

function Abschnitt({ titel, zahl, hinweis, children }: { titel: string; zahl: number; hinweis: string; children: ReactNode }) {
  return (
    <section className="pflege-abschnitt">
      <h2>
        <span>{titel}</span> <span className="muted">{zahl}</span>
      </h2>
      <p className="muted small">{hinweis}</p>
      <div className="list">{children}</div>
    </section>
  );
}

export default function PflegeView({ onSeiten }: { onSeiten: () => void }) {
  const nav = useNavigate();
  const [tage, setTage] = useState(180);
  const [stand, setStand] = useState<PflegeStand | null>(null);
  const [spaces, setSpaces] = useState<Space[]>([]);
  const [fehler, setFehler] = useState("");
  const [arbeitet, setArbeitet] = useState(false);

  const laden = useCallback(
    () => api.pflege(tage).then(setStand).catch((e) => setFehler((e as Error).message)),
    [tage],
  );
  useEffect(() => {
    void laden();
  }, [laden]);
  useEffect(() => {
    api.listSpaces().then(setSpaces).catch(() => {});
  }, []);

  const tun = async (was: () => Promise<unknown>) => {
    setArbeitet(true);
    setFehler("");
    try {
      await was();
    } catch (e) {
      setFehler((e as Error).message);
    }
    await laden();
    setArbeitet(false);
  };

  // One row per missing title: a renamed page breaks the links of many pages at
  // once, and they all want the same repair.
  const verweise = useMemo(() => {
    const nach = new Map<string, { ziel: string; vorschlag: string; seiten: PageMeta[] }>();
    for (const v of stand?.broken ?? []) {
      const k = v.target.toLowerCase();
      const e = nach.get(k) ?? { ziel: v.target, vorschlag: v.suggestion, seiten: [] };
      e.seiten.push(v.page);
      nach.set(k, e);
    }
    return [...nach.values()];
  }, [stand]);

  const umbiegen = (v: { ziel: string; vorschlag: string; seiten: PageMeta[] }) =>
    tun(async () => {
      for (const p of v.seiten) await api.verweisUmbiegen(p.id, v.ziel, v.vorschlag);
    });

  // The missing page is created where the link stands, so it lands in the same
  // space and not at the end of the sidebar.
  const anlegen = (titel: string, neben: PageMeta) =>
    tun(async () => {
      const p = await api.createPage(null, neben.spaceId);
      await api.updatePage(p.id, { title: titel });
      onSeiten();
    });

  const seite = (p: PageMeta, rechts?: ReactNode) => (
    <div key={p.id} className="list-row">
      <span className="list-title">
        <button className="link-btn notranslate" onClick={() => nav(`/page/${p.id}`)}>
          {p.title || "Untitled"}
        </button>{" "}
        <span className="muted small notranslate">{spaces.find((s) => s.id === p.spaceId)?.name}</span>
      </span>
      {rechts}
    </div>
  );

  const offen = stand
    ? stand.broken.length + stand.unlinked.length + stand.empty.length + stand.sameTitle.length + stand.old.length
    : 0;

  return (
    <div className="editor-scroll">
      <div className="page wide">
        <h1 className="view-title">Wiki care</h1>
        <p className="muted">What has come loose in your pages: links into nothing, pages nobody finds, pages nobody has touched.</p>

        <div className="postfach-leiste">
          {stand && <span className="small">{`${stand.pages} pages checked`}</span>}
          <span className="wachsen" />
          <select value={tage} onChange={(e) => setTage(Number(e.target.value))} aria-label="Old means">
            <option value={90}>Old after 3 months</option>
            <option value={180}>Old after 6 months</option>
            <option value={365}>Old after a year</option>
          </select>
        </div>

        {fehler && <div className="fehler">{fehler}</div>}

        {stand && offen === 0 && (
          <div className="postfach-leer">
            <strong>Everything is in order.</strong>
            <p className="muted small">No broken links, no lost or empty pages, nothing out of date.</p>
          </div>
        )}

        {stand && stand.broken.length > 0 && (
          <Abschnitt titel="Broken links" zahl={verweise.length} hinweis="There is no page with this title. Most often it was renamed.">
            {verweise.map((v) => (
              <div key={v.ziel} className="list-row pflege-verweis">
                <span className="list-title">
                  <code className="notranslate">{`[[${v.ziel}]]`}</code> <span className="muted small">on</span>{" "}
                  {v.seiten.map((p, i) => (
                    <Fragment key={p.id}>
                      {i > 0 && ", "}
                      <button className="link-btn notranslate" onClick={() => nav(`/page/${p.id}`)}>
                        {p.title || "Untitled"}
                      </button>
                    </Fragment>
                  ))}
                </span>
                <span className="row-actions">
                  {v.vorschlag && (
                    <button className="btn" disabled={arbeitet} onClick={() => umbiegen(v)}>
                      <span>Link to</span> <span className="notranslate">{v.vorschlag}</span>
                    </button>
                  )}
                  <button className="btn" disabled={arbeitet} onClick={() => anlegen(v.ziel, v.seiten[0])}>
                    Create page
                  </button>
                </span>
              </div>
            ))}
          </Abschnitt>
        )}

        {stand && stand.unlinked.length > 0 && (
          <Abschnitt titel="Pages without a connection" zahl={stand.unlinked.length} hinweis="No page links here, this one links nowhere, and it does not belong to another page.">
            {stand.unlinked.map((p) => seite(p))}
          </Abschnitt>
        )}

        {stand && stand.sameTitle.length > 0 && (
          <Abschnitt titel="Same title" zahl={stand.sameTitle.length} hinweis="A link by title can only lead to one of them.">
            {stand.sameTitle.flatMap((g) => g.pages.map((p) => seite(p)))}
          </Abschnitt>
        )}

        {stand && stand.empty.length > 0 && (
          <Abschnitt titel="Empty pages" zahl={stand.empty.length} hinweis="Created and never written.">
            {stand.empty.map((p) => seite(p))}
          </Abschnitt>
        )}

        {stand && stand.old.length > 0 && (
          <Abschnitt titel="Not touched for a long time" zahl={stand.old.length} hinweis="Not wrong for that reason, but worth a look.">
            {stand.old.map((p) => seite(p, <span className="muted small">{new Date(p.updatedAt).toLocaleDateString()}</span>))}
          </Abschnitt>
        )}
      </div>
    </div>
  );
}
