// The answer of the language model, set as text.
//
// Only what an answer needs: paragraphs, lists, bold, code. Everything becomes a
// React element and nothing becomes HTML, so a page that tells the model to
// write a script or a picture address gets exactly those letters. The only thing
// one can click are the numbers of the sources, and those lead into the wiki.
import { Fragment, ReactNode } from "react";

import { Quelle } from "../api/client";

const STUECK = /(\*\*[^*\n]+\*\*|`[^`\n]+`|\[\d+(?:\s*,\s*\d+)*\])/;

function zeile(text: string, quellen: Quelle[], oeffnen: (id: string) => void): ReactNode[] {
  return text.split(STUECK).map((t, i) => {
    if (/^\*\*.+\*\*$/.test(t)) return <strong key={i}>{t.slice(2, -2)}</strong>;
    if (/^`.+`$/.test(t)) return <code key={i}>{t.slice(1, -1)}</code>;
    if (/^\[\d/.test(t)) {
      const nummern = t.slice(1, -1).split(",").map(Number);
      return (
        <Fragment key={i}>
          {nummern.map((nr) => {
            const q = quellen.find((x) => x.nr === nr);
            return (
              q && (
                <button key={nr} type="button" className="frage-beleg" title={q.title} onClick={() => oeffnen(q.id)}>
                  {nr}
                </button>
              )
            );
          })}
        </Fragment>
      );
    }
    return t;
  });
}

export default function Antworttext({
  text,
  quellen,
  oeffnen,
}: {
  text: string;
  quellen: Quelle[];
  oeffnen: (id: string) => void;
}) {
  const teile: ReactNode[] = [];
  const zeilen = text.split("\n");
  for (let i = 0; i < zeilen.length; ) {
    const z = zeilen[i];
    // The line a part starts on is its key: it stays the same while the text
    // below it is still being written.
    const anfang = i;
    if (/^\s*```/.test(z)) {
      const code: string[] = [];
      for (i++; i < zeilen.length && !/^\s*```/.test(zeilen[i]); i++) code.push(zeilen[i]);
      i++;
      teile.push(<pre key={anfang}>{code.join("\n")}</pre>);
      continue;
    }
    const punkt = /^\s*(?:[-*•]|(\d+)[.)])\s+/;
    const m = punkt.exec(z);
    if (m) {
      const nummeriert = m[1] !== undefined;
      const punkte: ReactNode[] = [];
      for (; i < zeilen.length; i++) {
        const n = punkt.exec(zeilen[i]);
        if (!n || (n[1] !== undefined) !== nummeriert) break;
        punkte.push(<li key={i}>{zeile(zeilen[i].slice(n[0].length), quellen, oeffnen)}</li>);
      }
      teile.push(nummeriert ? <ol key={anfang} start={Number(m[1])}>{punkte}</ol> : <ul key={anfang}>{punkte}</ul>);
      continue;
    }
    if (z.trim()) teile.push(<p key={anfang}>{zeile(z.replace(/^#+\s+/, ""), quellen, oeffnen)}</p>);
    i++;
  }
  return <div className="frage-antwort notranslate">{teile}</div>;
}
