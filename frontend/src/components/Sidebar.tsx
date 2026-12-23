// The sidebar: search, favorites, spaces, the page tree, shared pages, tags and
// the workspace links. It owns no data of its own, everything arrives as props
// from Workspace; what it does own is view state such as which branches are
// open and what is currently being dragged.
import { useEffect, useRef, useState } from "react";
import { PageMeta, SearchHit, Space, SuchFilter, Tag, api } from "../api/client";
import { lokalModus } from "../lokal";
import { useLizenz } from "../lizenz";
import { useAuth } from "../auth";
import PageTree, { TreeGap } from "./PageTree";
import { useAussenklick } from "../klappen";
import SpaceRechte from "./SpaceRechte";
import Einfuhr from "./Einfuhr";
import Zeichen from "./Zeichen";
import Symbol from "./Symbole";
import MeinKonto from "./MeinKonto";
import Profilbild from "./Profilbild";

// Keys in the browser's storage. Collapsed is remembered, not open: that way a
// newly created space is expanded by itself without having to be recorded
// anywhere.
const ZU_SCHLUESSEL = "nexora.leiste.eingeklappt";
const VERSTECKT_SCHLUESSEL = "nexora.leiste.versteckt";
const BREITE_SCHLUESSEL = "nexora.leiste.breite";
// On a phone the open sidebar lies over the page instead of beside it: 260
// pixels next to the page left the text a column of a few letters.
const HANDY = "(max-width: 700px)";
const handy = () => typeof window !== "undefined" && window.matchMedia?.(HANDY).matches === true;
// Width constraints. Narrower than 180 pixels page titles are truncated; wider
// than 520 pixels the page area would encroach on the space the sidebar owns.
const BREITE_VORGABE = 260;
const BREITE_MIN = 180;
const BREITE_MAX = 520;

function gemerkteZu(): Set<string> {
  try {
    const roh = localStorage.getItem(ZU_SCHLUESSEL);
    return new Set<string>(roh ? (JSON.parse(roh) as string[]) : []);
  } catch {
    // If storage is unavailable (private mode) or the entry is corrupted,
    // do not break the sidebar; default to everything expanded.
    return new Set<string>();
  }
}

function gemerkteBreite(): number {
  try {
    const roh = Number(localStorage.getItem(BREITE_SCHLUESSEL));
    if (Number.isFinite(roh) && roh >= BREITE_MIN && roh <= BREITE_MAX) return roh;
  } catch {
    // see above
  }
  return BREITE_VORGABE;
}

function gemerktVersteckt(): boolean {
  try {
    return localStorage.getItem(VERSTECKT_SCHLUESSEL) === "ja";
  } catch {
    return false;
  }
}

interface Props {
    /** Unread messages: the count is provided from above so it is fetched once
      and not on every view. */
  ungelesen: number;
  /** Flashcards due now. */
  faellig: number;
  /** A language model is set up, so the wiki can be asked. */
  fragenAn: boolean;
  pages: PageMeta[];
  shared: PageMeta[];
  favorites: PageMeta[];
  tags: Tag[];
  spaces: Space[];
  activeId?: string;
  onSelect: (id: string) => void;
  onCreateRoot: () => void;
  onCreateChild: (parentId: string) => void;
  onCreateInSpace: (spaceId: string) => void;
  onDelete: (id: string) => void;
  onCreateSpace: () => void;
  onRenameSpace: (id: string, current: string) => void;
  onDeleteSpace: (id: string) => void;
  onSpaceOeffentlich: (id: string, wert: "nein" | "lesen" | "schreiben") => void;
  /** Publish a space on the web or take it down (Business). */
  onSpaceWeb: (id: string, an: boolean) => Promise<void>;
  /** The color of a space. Empty value means: revert to the palette color. */
  onMovePage: (id: string, parentId: string | null, spaceId: string | null) => void;
    /** Reparenting AND reordering in one: the target names the parent level and
      the sibling before which the page will be placed. */
  onOrdnePage: (id: string, ziel: TreeGap) => void;
    /** The full order of spaces, complete and in the new sequence. */
  onOrdneSpaces: (ids: string[]) => void;
  onNavigate: (to: string) => void;
  currentPath: string;
  // After an import pages, spaces and tags are stale; the sidebar cannot
  // reload them itself because it does not own that data.
  onEingefuehrt: () => void;
}

export default function Sidebar(props: Props) {
  const {
    pages,
    shared,
    favorites,
    tags,
    spaces,
    activeId,
    onSelect,
    onCreateRoot,
    onCreateChild,
    onCreateInSpace,
    onDelete,
    onCreateSpace,
    onRenameSpace,
    onDeleteSpace,
    onSpaceOeffentlich,
    onSpaceWeb,
    onMovePage,
    onOrdnePage,
    onOrdneSpaces,
    onNavigate,
    currentPath,
    onEingefuehrt,
    ungelesen,
    faellig,
    fragenAn,
  } = props;
  const { user, logout } = useAuth();
  // One's own account. Profile, password, second factor and one's own devices
  // stood in three different places, two of them for administrators only. Now
  // they lie together behind the cog beside the name.
  const [kontoOffen, setKontoOffen] = useState(false);
  // The account menu in the bottom-left. It stays closed until the avatar
  // is clicked: the sidebar is narrow and three side-by-side buttons would
  // crowd out the username the menu serves.
  const [kontoMenue, setKontoMenue] = useState(false);
  const kontoEcke = useRef<HTMLDivElement>(null);

  // Clicking outside or pressing Escape closes the menu. Without this it
  // would remain open while the user does something else, obscuring the lower
  // part of the tree.
  useEffect(() => {
    if (!kontoMenue) return;
    const daneben = (e: MouseEvent) => {
      if (!kontoEcke.current?.contains(e.target as Node)) setKontoMenue(false);
    };
    const taste = (e: KeyboardEvent) => e.key === "Escape" && setKontoMenue(false);
    document.addEventListener("mousedown", daneben);
    document.addEventListener("keydown", taste);
    return () => {
      document.removeEventListener("mousedown", daneben);
      document.removeEventListener("keydown", taste);
    };
  }, [kontoMenue]);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  // Collapsed sections of the sidebar. Distinct from `expanded`, which
  // controls branches within a tree; this concerns whole sections.
  const [zu, setZu] = useState<Set<string>>(gemerkteZu);
  // Whether the entire sidebar is hidden. Separate from `zu`: that collapses
  // sections, this tucks the whole sidebar aside to leave only the page.
  // On a phone it starts tucked away, so the first thing one sees is the page.
  const [versteckt, setVersteckt] = useState<boolean>(() => handy() || gemerktVersteckt());
  // The sidebar width in pixels. Stored in state because it is resized by
  // dragging; the value is persisted only on pointer release to avoid
  // spamming storage during a drag.
  const [breite, setBreite] = useState<number>(gemerkteBreite);
  const zug = useRef<{ startX: number; startBreite: number } | null>(null);
  const klappen = (key: string) =>
    setZu((prev) => {
      const n = new Set(prev);
      n.has(key) ? n.delete(key) : n.add(key);
      try {
        localStorage.setItem(ZU_SCHLUESSEL, JSON.stringify([...n]));
      } catch {
        // Not being able to save is no reason not to collapse.
      }
      return n;
    });

  // Toggle all sections at once. As long as at least one is open the control
  // closes them, pressing it a second time performs the inverse of the first
  // action instead of repeating it.
  const alleMarken = () => {
    const marken = ["favoriten", "geteilt", "schlagwoerter", "verwaltung", "root"];
    for (const sp of spaces) marken.push("space:" + sp.id);
    return marken;
  };
  const alleKlappen = () => {
    const marken = alleMarken();
    const zumachen = marken.some((m) => !zu.has(m));
    const n = zumachen ? new Set([...zu, ...marken]) : new Set<string>();
    setZu(n);
    try {
      localStorage.setItem(ZU_SCHLUESSEL, JSON.stringify([...n]));
    } catch {
      // Failing to persist is no reason not to collapse.
    }
  };
  const alleZu = alleMarken().every((m) => zu.has(m));

  // On a phone every navigation closes the sidebar again: it lies over the
  // page, and whoever picked a page wants to see it.
  useEffect(() => {
    if (handy()) setVersteckt(true);
  }, [currentPath]);

  const leisteUmschalten = () =>
    setVersteckt((v) => {
      // On a phone the state is not remembered; it would otherwise decide how
      // the sidebar opens on the desktop.
      if (handy()) return !v;
      try {
        localStorage.setItem(VERSTECKT_SCHLUESSEL, v ? "nein" : "ja");
      } catch {
        // s.o.
      }
      return !v;
    });

  // Drag from the right edge. During drag the handle captures the pointer so
  // a quick movement that leaves the sidebar still arrives; text selection is
  // disabled to prevent half the sidebar from being highlighted while dragging.
  const zugBeginnen = (e: React.PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    zug.current = { startX: e.clientX, startBreite: breite };
    document.body.style.userSelect = "none";
  };
  const zugBewegen = (e: React.PointerEvent) => {
    const z = zug.current;
    if (!z) return;
    const neu = Math.min(BREITE_MAX, Math.max(BREITE_MIN, z.startBreite + (e.clientX - z.startX)));
    setBreite(neu);
  };
  const zugBeenden = (e: React.PointerEvent) => {
    if (!zug.current) return;
    (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    zug.current = null;
    document.body.style.userSelect = "";
    try {
      localStorage.setItem(BREITE_SCHLUESSEL, String(breite));
    } catch {
      // Not being able to remember is no reason not to drag.
    }
  };
  // Double-clicking the handle resets the width. If someone has accidentally
  // resized the sidebar this restores the default without needing to know it.
  const zugZuruecksetzen = () => {
    setBreite(BREITE_VORGABE);
    try {
      localStorage.setItem(BREITE_SCHLUESSEL, String(BREITE_VORGABE));
    } catch {
      // s.o.
    }
  };

  // Ctrl + backslash toggles the sidebar visibility. Not Ctrl+B because that
  // is bold in the editor; double-binding a shortcut leads to surprising
  // behavior.
  useEffect(() => {
    const auf = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "\\") {
        e.preventDefault();
        leisteUmschalten();
      }
    };
    window.addEventListener("keydown", auf);
    return () => window.removeEventListener("keydown", auf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // While dragging, a section expands by itself as soon as the pointer rests
  // over its heading. Without that one would have to drop the page, expand, pick
  // it up again, or the target would stay invisible.
  const aufklappen = (key: string) => setZu((prev) => {
    if (!prev.has(key)) return prev;
    const n = new Set(prev);
    n.delete(key);
    try {
      localStorage.setItem(ZU_SCHLUESSEL, JSON.stringify([...n]));
    } catch {
      /* siehe oben */
    }
    return n;
  });
  const [q, setQ] = useState("");
  const { frei } = useLizenz();

  const [rechteFuer, setRechteFuer] = useState<{ id: string; name: string } | null>(null);
  // Id of the space whose visibility menu is open, at most one at a time, hence
  // a single value and not a set.
  const [sichtbarkeitFuer, setSichtbarkeitFuer] = useState<string | null>(null);
  // The same for the color menu. Two separate values rather than one with a
  // kind field: the two menus are mutually exclusive and this makes the
  // intent clearer than overloading a single field.
  // The same for the export menu of a space.
  // The two menus in the toolbar. `exportFuer` holds the selected space so
  // the same control can switch to showing export formats instead of a list.
  const [neuOffen, setNeuOffen] = useState(false);
  const [menue, setMenue] = useState<null | "haupt" | "import" | "export">(null);
  const [exportFuer, setExportFuer] = useState<string | null>(null);
  // Clicking outside or pressing Escape closes these menus. Without this
  // they'd remain over the page tree and intercept clicks.
  // Only spaces that actually contain pages are exportable. Requesting an
  // empty space previously led to a raw server error page because the app
  // navigated away; pages without a space are offered as a separate entry.
  const ausgebbar = spaces.filter((sp) => pages.some((p) => (p.spaceId ?? null) === sp.id));
  const ohneAblage = pages.some((p) => (p.spaceId ?? null) === null);

  const kopfBereich = useAussenklick<HTMLDivElement>(neuOffen || menue !== null, () => {
    setNeuOffen(false);
    setMenue(null);
    setExportFuer(null);
  });
  // Target for the import while its panel is open.
  const [einfuhrZiel, setEinfuhrZiel] = useState<
    { ziel: { parentId?: string; spaceId?: string }; name: string } | null
  >(null);
  // Long lists are cut to four entries. A sidebar filled by fifteen spaces and
  // thirty tags is no longer an overview; one scrolls past everything one is
  // looking for. The rest is one click away and the number beside it says how
  // much is waiting there.
  const [alleSpaces, setAlleSpaces] = useState(false);
  const [results, setResults] = useState<SearchHit[] | null>(null);
  // Search filters. Kept separate from the query so a chosen filter remains
  // while the user continues typing; narrow once and search repeatedly.
  const [filter, setFilter] = useState<SuchFilter>({});
  const [filterOffen, setFilterOffen] = useState(false);
  const suchfeld = useRef<HTMLInputElement>(null);

  // Clear the search: query, filter, and the filter UI together. Deleting
  // only the query would silently limit the next search while hiding the
  // filter controls.
  const suchtLoeschen = () => {
    setQ("");
    setFilter({});
    setFilterOffen(false);
    suchfeld.current?.focus();
  };
  const filterAktiv = Boolean(filter.space || filter.tag || filter.days || filter.who);
  const [dragId, setDragId] = useState<string | null>(null);
  // One drop target for three kinds of destination, encoded as a string: a bare
  // page id, "space:<id>" for a space header, or "root" for the ungrouped
  // section. A single value guarantees only one target can be highlighted.
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  // The gap a page is hovering over. Kept apart from dropTarget on purpose: a
  // gap and a row mean two different things -- put between, or hang below -- and
  // one value for both would light up the wrong one of the two.
  const [luecke, setLuecke] = useState<TreeGap | null>(null);
  // The space being dragged, and the one it is hovering over. Spaces are moved
  // in the same gesture as pages, but they are a list, not a tree, so they need
  // no target of their own beyond "in front of this one".
  const [spaceDrag, setSpaceDrag] = useState<string | null>(null);
  const [spaceZiel, setSpaceZiel] = useState<string | null>(null);

  // Descendants of the dragged page. Dropping a page into its own subtree would
  // detach that branch from the tree entirely, so those targets are refused.
  // Recomputed per drag-over rather than cached, which is cheap at this size and
  // cannot go stale.
  const descendantsOf = (rootId: string): Set<string> => {
    const out = new Set<string>();
    const walk = (pid: string) => {
      for (const c of pages) {
        if ((c.parentId ?? null) === pid && !out.has(c.id)) {
          out.add(c.id);
          walk(c.id);
        }
      }
    };
    walk(rootId);
    return out;
  };
  const canDropOnPage = (targetId: string) =>
    !!dragId && dragId !== targetId && !descendantsOf(dragId).has(targetId);

  // The three drop destinations. Dropping onto a page nests beneath it and
  // takes over that page's space, so a subtree cannot end up split across two
  // spaces. Dropping onto a space header moves the page there at top level, and
  // dropping onto the ungrouped section clears its space.
  const dropOnPage = (target: PageMeta) => {
    if (dragId && canDropOnPage(target.id)) onMovePage(dragId, target.id, target.spaceId ?? null);
    setDragId(null);
    setDropTarget(null);
  };
  const dropOnSpace = (spaceId: string | null) => {
    if (dragId) onMovePage(dragId, null, spaceId);
    setDragId(null);
    setDropTarget(null);
  };
  // Dropping into a gap: same page, but the place among the siblings is named
  // as well. A gap inside one's own subtree is refused for the same reason a
  // row there is.
  const dropInLuecke = (ziel: TreeGap) => {
    if (dragId && (ziel.elternId === null || canDropOnPage(ziel.elternId))) {
      onOrdnePage(dragId, ziel);
    }
    setDragId(null);
    setDropTarget(null);
    setLuecke(null);
  };

  // Spaces: the whole list is sent, in the order it stands in afterwards. The
  // sidebar knows that order anyway, and a complete list needs no arithmetic
  // over neighbours on either side.
  const dropSpaceVor = (vorId: string | null) => {
    const gezogen = spaceDrag;
    setSpaceDrag(null);
    setSpaceZiel(null);
    if (!gezogen) return;
    const ohne = spaces.filter((sp) => sp.id !== gezogen).map((sp) => sp.id);
    const stelle = vorId === null ? ohne.length : ohne.indexOf(vorId);
    if (stelle < 0) return;
    onOrdneSpaces([...ohne.slice(0, stelle), gezogen, ...ohne.slice(stelle)]);
  };

  const toggle = (id: string) =>
    setExpanded((prev) => {
      const n = new Set(prev);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });

  // Automatically expand the path to the active page.
  //
  // Without this a page could be hidden under collapsed ancestors when it was
  // reached not via the tree, for example via search, a link, or after
  // creating a child. The page would be created and opened but remain hidden
  // in the tree, which looks like nothing happened.
  //
  // Only expand ancestors; never auto-collapse something the user opened by
  // hand.
  useEffect(() => {
    if (!activeId) return;
    const eltern = new Map(pages.map((p) => [p.id, p.parentId ?? null]));
    const weg: string[] = [];
    let lauf = eltern.get(activeId) ?? null;
    // The limit catches a cycle. It should not arise, the backend rejects
    // re-parenting a page under its own subpage; an endless loop in the sidebar
    // would be a frozen browser, though, and not merely a wrong tree.
    for (let i = 0; lauf && i < 100; i++) {
      weg.push(lauf);
      lauf = eltern.get(lauf) ?? null;
    }
    if (weg.length === 0) return;
    setExpanded((prev) => {
      if (weg.every((id) => prev.has(id))) return prev;
      const n = new Set(prev);
      weg.forEach((id) => n.add(id));
      return n;
    });
  }, [activeId, pages]);

  // Debounced search: 250 ms after the last keystroke. The cleanup cancels the
  // pending timer, so typing quickly fires exactly one request. A null result
  // means "not searching" and shows the normal tree again, which is different
  // from an empty array meaning "no matches".
  useEffect(() => {
    if (!q.trim()) {
      setResults(null);
      return;
    }
    const t = setTimeout(() => {
      api.search(q, filter).then(setResults).catch(() => setResults([]));
    }, 250);
    return () => clearTimeout(t);
  }, [q, filter]);

  // Flat row without nesting or drag handles, used wherever hierarchy carries no
  // meaning: search results, favorites and pages shared with the user.
  const flatRow = (p: PageMeta) => (
    <div
      key={p.id}
      className={"tree-row" + (activeId === p.id ? " active" : "")}
      onClick={() => onSelect(p.id)}
    >
      <span className="tree-label">{p.title || "Untitled"}</span>
    </div>
  );

  // A search result row: title, and under it the snippet with the matched words
  // marked. The snippet arrives with <b> markers around the hits.
  //
  // It is split on those markers and rendered as React nodes. That matters:
  // ts_headline does NOT escape the surrounding text, so page content
  // containing a < arrives verbatim. React escapes every text node, which is
  // what keeps it inert, dangerouslySetInnerHTML here would be a stored XSS.
  const trefferRow = (h: SearchHit) => (
    <div
      key={h.id}
      className={"tree-row treffer" + (activeId === h.id ? " active" : "")}
      onClick={() => onSelect(h.id)}
    >
      <div className="treffer-titel">
        <span className="tree-label">{h.title || "Untitled"}</span>
        {/* Says plainly that this page is not the user's own, instead of
            leaving them to wonder why it is not in their tree. */}
        {!h.own && <span className="pill klein">shared</span>}
      </div>
      {h.source && (
        // Where the hit comes from. Without this line an excerpt from a PDF
        // would read like page content that one then looks for on the page in
        // vain.
        <div className="treffer-quelle muted small">aus Anhang: {h.source}</div>
      )}
      {h.snippet.trim() !== "" && (
        <div className="treffer-ausschnitt">{markiere(h.snippet)}</div>
      )}
    </div>
  );

  // Pages outside every space. They get their own section below the spaces, so
  // no page can become invisible by not belonging anywhere.
  const ungrouped = pages.filter((p) => !p.spaceId);

  // How many entries a shortened list shows.
  const KURZ = 4;
  // The open space is always shown, even when it lies beyond the limit: the
  // sidebar shall not conceal where one currently stands.
  const aktiveSpaceId = pages.find((p) => p.id === activeId)?.spaceId ?? null;
  const sichtbareSpaces = alleSpaces
    ? spaces
    : spaces.filter((sp, idx) => idx < KURZ || sp.id === aktiveSpaceId);

  // Drag-and-drop bundle handed to the page tree.
  const dnd = {
    dragId,
    dropTarget,
    onDragStartPage: (id: string) => setDragId(id),
    onDragEndPage: () => {
      setDragId(null);
      setDropTarget(null);
    },
    onDragOverPage: (id: string) => {
      if (canDropOnPage(id)) setDropTarget(id);
    },
    onDragLeavePage: (id: string) => setDropTarget((t) => (t === id ? null : t)),
    onDropPage: (page: PageMeta) => dropOnPage(page),
    canDropOnPage,
    luecke,
    onDragOverLuecke: (l: TreeGap) => {
      // A gap lights up instead of a row, never both.
      setDropTarget(null);
      setLuecke(l);
    },
    onDragLeaveLuecke: () => setLuecke(null),
    onDropLuecke: (l: TreeGap) => dropInLuecke(l),
  };

  // Tucked-away sidebar: a slim strip that only serves to pull it back out.
  // It must not disappear completely, otherwise the only way back would be
  // a keyboard shortcut that only someone who read the docs knows.
  if (versteckt) {
    return (
      <div className="sidebar schmal">
        <button
          className="icon-btn leiste-griff"
          title="Show sidebar (Ctrl + \)"
          aria-label="Show sidebar"
          onClick={leisteUmschalten}
        >
          <Symbol name="leisteAuf" />
        </button>
      </div>
    );
  }

  return (
    <div className="sidebar" style={{ width: breite, minWidth: breite }}>
        {/* The drag handle sits on the edge, not beside it: the edge is the
          spot the user reaches for. */}
      <div
        className="leiste-kante"
        title="Drag to resize, double-click to reset"
        onPointerDown={zugBeginnen}
        onPointerMove={zugBewegen}
        onPointerUp={zugBeenden}
        onPointerCancel={zugBeenden}
        onDoubleClick={zugZuruecksetzen}
      />
      {/* Creating, import/export and collapsing used to fill a row of words
          above the tree. They now sit in the header as two icons: "+" for what
          creates something, three lines for the rest. The lists hang on the
          header, as wide as the sidebar, so they always fit. */}
      <div className="sidebar-header" ref={kopfBereich}>
        <span className="brand">
          <Zeichen groesse={18} />
          Nexora
        </span>
        <span className="kopf-knoepfe">
          {results === null && (
            <>
              <button
                className={"icon-btn kopf-knopf" + (neuOffen ? " aktiv" : "")}
                title="New page or space"
                aria-label="New page or space"
                aria-expanded={neuOffen}
                onClick={() => {
                  setMenue(null);
                  setNeuOffen((v) => !v);
                }}
              >
                <Symbol name="plus" />
              </button>
              <button
                className={"icon-btn kopf-knopf" + (menue ? " aktiv" : "")}
                title="Menu"
                aria-label="Menu"
                aria-expanded={menue !== null}
                onClick={() => {
                  setNeuOffen(false);
                  setExportFuer(null);
                  setMenue((m) => (m ? null : "haupt"));
                }}
              >
                <Symbol name="menue" />
              </button>
            </>
          )}
          {/* Far right because it affects the whole sidebar, not its content. */}
          <button
            className="icon-btn kopf-knopf"
            title="Hide sidebar (Ctrl + \)"
            aria-label="Hide sidebar"
            onClick={leisteUmschalten}
          >
            <Symbol name="leiste" />
          </button>
        </span>
        {neuOffen && (
          <div className="klappliste kopf-liste">
            <button
              className="klappeintrag"
              onClick={() => {
                setNeuOffen(false);
                onCreateRoot();
              }}
            >
              Neue Seite
              <span className="klappeintrag-hinweis">Create a page at the top level</span>
            </button>
            <button
              className="klappeintrag"
              onClick={() => {
                setNeuOffen(false);
                onCreateSpace();
              }}
            >
              Neue Ablage
              <span className="klappeintrag-hinweis">Create a space</span>
            </button>
          </div>
        )}
        {menue === "haupt" && (
          <div className="klappliste kopf-liste">
            <button className="klappeintrag" onClick={() => setMenue("import")}>
              Import…
              <span className="klappeintrag-hinweis">Markdown, HTML or a ZIP, optionally as its own space</span>
            </button>
            {frei("export") && (ausgebbar.length > 0 || ohneAblage) && (
              <button className="klappeintrag" onClick={() => setMenue("export")}>
                Export…
                <span className="klappeintrag-hinweis">A whole space as ZIP, PDF or Word</span>
              </button>
            )}
            {/* Collapsing every space by hand would be a dozen clicks. */}
            <button
              className="klappeintrag"
              onClick={() => {
                setMenue(null);
                alleKlappen();
              }}
            >
              {alleZu ? "Alles ausklappen" : "Alles einklappen"}
            </button>
          </div>
        )}
        {menue === "import" && (
          <div className="klappliste kopf-liste">
            <div className="klappliste-titel">Where to import</div>
            <button
              className="klappeintrag"
              onClick={() => {
                setMenue(null);
                setEinfuhrZiel({ ziel: {}, name: "Pages" });
              }}
            >
              Als neue Ablage oder ohne
            </button>
            {spaces.map((sp) => (
              <button
                key={sp.id}
                className="klappeintrag"
                onClick={() => {
                  setMenue(null);
                  setEinfuhrZiel({ ziel: { spaceId: sp.id }, name: sp.name });
                }}
              >
                In: {sp.name}
              </button>
            ))}
            <button className="klappeintrag" onClick={() => setMenue("haupt")}>
              ← Zurück
            </button>
          </div>
        )}
        {/* A normal navigation to the URL, not a fetch: the browser takes the
            filename from Content-Disposition and streams the download to disk. */}
        {menue === "export" && (
          <div className="klappliste kopf-liste">
            {exportFuer === null ? (
              <>
                <div className="klappliste-titel">Which space</div>
                {ausgebbar.map((sp) => (
                  <button key={sp.id} className="klappeintrag" onClick={() => setExportFuer(sp.id)}>
                    {sp.name}
                  </button>
                ))}
                {ohneAblage && (
                  <button className="klappeintrag" onClick={() => setExportFuer("ohne")}>
                    Pages without a space
                  </button>
                )}
                <button className="klappeintrag" onClick={() => setMenue("haupt")}>
                  ← Zurück
                </button>
              </>
            ) : (
              <>
                <div className="klappliste-titel">
                  {exportFuer === "ohne"
                    ? "Pages without a space"
                    : (spaces.find((sp) => sp.id === exportFuer)?.name ?? "Space")}{" "}
                  exportieren
                </div>
                {(
                  [
                    ["", "Markdown files (.zip)"],
                    ["pdf", "A PDF with every page"],
                    ["word", "A Word document"],
                  ] as const
                ).map(([form, titel]) => (
                  <button
                    key={titel}
                    className="klappeintrag"
                    onClick={() => {
                      const id = exportFuer;
                      setMenue(null);
                      setExportFuer(null);
                      window.location.href = `/api/spaces/${id}/export` + (form ? `?format=${form}` : "");
                    }}
                  >
                    {titel}
                  </button>
                ))}
                <button className="klappeintrag" onClick={() => setExportFuer(null)}>
                  ← Andere Ablage
                </button>
              </>
            )}
          </div>
        )}
      </div>

      <div className="search-box">
        <input
          ref={suchfeld}
          className={q !== "" ? "hat-knoepfe" : ""}
          placeholder="Search…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          // Pressing Escape clears the search without needing to click the
          // cross button. Searchers typically have their hands on the keyboard.
          onKeyDown={(e) => {
            if (e.key === "Escape" && q !== "") {
              e.preventDefault();
              suchtLoeschen();
            }
          }}
        />
        {/* Both buttons appear only while the field contains text: without a
          query there is nothing to clear and nothing to filter by. */}
        {q !== "" && (
          <div className="such-knoepfe">
            <button className="icon-btn" title="Clear search (Esc)" aria-label="Clear search" onClick={suchtLoeschen}>
              <Symbol name="kreuz" />
            </button>
            {/* The dot beside it indicates that a filter is active, otherwise
              one could be puzzled by unexpectedly few results. */}
            <button
              className={"icon-btn" + (filterAktiv ? " aktiv" : "")}
              title={filterAktiv ? "Filter (active)" : "Narrow the results"}
              onClick={() => setFilterOffen((v) => !v)}
            >
              <Symbol name="filter" />
            </button>
          </div>
        )}
      </div>

      {q.trim() !== "" && filterOffen && (
        <div className="suchfilter">
          <select
            value={filter.space ?? ""}
            onChange={(e) => setFilter((f) => ({ ...f, space: e.target.value || undefined }))}
          >
            <option value="">All spaces</option>
            <option value="ohne">Without a space</option>
            {spaces.map((sp) => (
              <option key={sp.id} value={sp.id}>
                {sp.name}
              </option>
            ))}
          </select>
          <select
            value={filter.tag ?? ""}
            onChange={(e) => setFilter((f) => ({ ...f, tag: e.target.value || undefined }))}
          >
            <option value="">All tags</option>
            {tags.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          <select
            value={filter.days ? String(filter.days) : ""}
            onChange={(e) =>
              setFilter((f) => ({ ...f, days: e.target.value ? Number(e.target.value) : undefined }))
            }
          >
            <option value="">Any age</option>
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
            <option value="365">Last year</option>
          </select>
          <select
            value={filter.who ?? ""}
            onChange={(e) => setFilter((f) => ({ ...f, who: e.target.value || undefined }))}
          >
            <option value="">By anyone</option>
            <option value="ich">Only mine</option>
          </select>
          {filterAktiv && (
            <button className="link-btn" onClick={() => setFilter({})}>
              zurücksetzen
            </button>
          )}
        </div>
      )}

      <div className="sidebar-scroll">
        {results !== null ? (
          <div className="sidebar-section">
            <div className="sidebar-section-title">
              Ergebnisse{filterAktiv ? " (gefiltert)" : ""}
            </div>
            {results.length === 0 && <div className="tree-row muted">No matches</div>}
            {results.map(trefferRow)}
          </div>
        ) : (
          <>
            {favorites.length > 0 && (
              <div className="sidebar-section">
                <Klapptitel marke="favoriten" zu={zu} klappen={klappen} anzahl={favorites.length}>
                  Favoriten
                </Klapptitel>
                {!zu.has("favoriten") && favorites.map(flatRow)}
              </div>
            )}

            {/* One section per space, each with its own tree. Passing only that
                space's pages means the tree component never has to know spaces
                exist. */}
            {sichtbareSpaces.map((sp) => {
              const spacePages = pages.filter((p) => p.spaceId === sp.id);
              const marke = "space:" + sp.id;
              const eingeklappt = zu.has(marke);
              return (
                <div className="sidebar-section" key={sp.id}>
                  <div
                    className={
                      "sidebar-section-title" +
                      (dropTarget === marke ? " drop-target" : "") +
                      (spaceZiel === sp.id ? " space-davor" : "") +
                      (spaceDrag === sp.id ? " dragging" : "")
                    }
                    // The heading is the handle for the space itself. Draggable
                    // only when no page is in flight, otherwise the browser
                    // would start a second drag out of the first.
                    draggable={!dragId}
                    onDragStart={(e) => {
                      e.dataTransfer.setData("text/plain", "space:" + sp.id);
                      e.dataTransfer.effectAllowed = "move";
                      setSpaceDrag(sp.id);
                    }}
                    onDragEnd={() => {
                      setSpaceDrag(null);
                      setSpaceZiel(null);
                    }}
                    onDragOver={(e) => {
                      // Two kinds of freight land on this heading: a space,
                      // which sorts itself in front of this one, and a page,
                      // which moves into it.
                      if (spaceDrag) {
                        if (spaceDrag === sp.id) return;
                        e.preventDefault();
                        e.dataTransfer.dropEffect = "move";
                        setSpaceZiel(sp.id);
                        return;
                      }
                      if (!dragId) return;
                      e.preventDefault();
                      setDropTarget(marke);
                      // A collapsed space opens as soon as one hovers over it
                      // with a page: otherwise one drags onto a target whose
                      // content one cannot see.
                      aufklappen(marke);
                    }}
                    onDragLeave={() => {
                      setDropTarget((t) => (t === marke ? null : t));
                      setSpaceZiel((z) => (z === sp.id ? null : z));
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (spaceDrag) {
                        dropSpaceVor(sp.id);
                        return;
                      }
                      dropOnSpace(sp.id);
                    }}
                  >
                    {/* The whole left part folds, arrow and name. Renaming now
                        has a button of its own: a label that opens an input
                        field when clicked is not what one expects from a heading
                        in a sidebar. */}
                    <button
                      className="klapp-btn"
                      aria-expanded={!eingeklappt}
                      title={eingeklappt ? "Expand" : "Collapse"}
                      onClick={() => klappen(marke)}
                    >
                      <Symbol name={eingeklappt ? "zugeklappt" : "aufgeklappt"} />
                    </button>
                    <span className="klapp-name" onClick={() => klappen(marke)}>
                      {sp.name}
                    </span>
                    {/* Says without detour that everybody reads along here. The
                        addition stands in the title because "offen" alone does
                        not reveal whether writing is allowed too. */}
                    {sp.publicAccess !== "nein" && (
                      <span
                        className="pill klein offen"
                        title={
                          sp.publicAccess === "schreiben"
                            ? "Public space: every signed-in account may read and edit"
                            : "Public space: every signed-in account may read"
                        }
                      >
                        {sp.publicAccess === "schreiben" ? "offen" : "public"}
                      </span>
                    )}
                    {sp.webToken && (
                      <span className="pill klein offen" title="Read link active: every signed-in account with the link can read">
                        Link
                      </span>
                    )}
                    {/* The count is shown only while collapsed: when expanded you
                      can already see the pages. */}
                    {eingeklappt && spacePages.length > 0 && (
                      <span className="tag-anzahl muted small">{spacePages.length}</span>
                    )}
                    {/* Without a fixed display these controls would follow the
                      same rule as the lines below: they appear on hover.
                      Otherwise every space would show a row of controls one
                      rarely needs. */}
                    <span className="tree-actions">
                      <button className="icon-btn" title="New page" onClick={() => onCreateInSpace(sp.id)}>
                        +
                      </button>
                      {/*Manage buttons only for those allowed to. The backend
                          checks it again anyway; the point here is not to put a
                          button in front of somebody that is refused on every
                          press. */}
                      {sp.canManage && (
                        <button
                          className="icon-btn"
                          title="Rename space"
                          onClick={() => onRenameSpace(sp.id, sp.name)}
                        >
                          <Symbol name="stift" />
                        </button>
                      )}
                      {sp.canManage && (
                        <button
                          className="icon-btn"
                          title="Visibility of this space"
                          onClick={() => setSichtbarkeitFuer((v) => (v === sp.id ? null : sp.id))}
                        >
                          ◎
                        </button>
                      )}
                      {frei("gruppen") && sp.canManage && (
                        <button
                          className="icon-btn"
                          title="Permissions for this space"
                          onClick={() => setRechteFuer({ id: sp.id, name: sp.name })}
                        >
                          <Symbol name="schluessel" />
                        </button>
                      )}
                        {/* Import and export used to live here as extra icons on every
                          heading. They now sit in the top-left tool row and
                          ask for the target space there, see the tool section. */}
                      {sp.canManage && (
                        <button className="icon-btn" title="Delete space" onClick={() => onDeleteSpace(sp.id)}>
                          <Symbol name="kreuz" />
                        </button>
                      )}
                    </span>
                  </div>

                  {/* A small menu instead of a three way toggle: which of the
                      three levels applies shall be visible and not something one
                      has to find out by clicking on. */}
                  {sichtbarkeitFuer === sp.id && (
                    <div className="sichtbarkeit-menue">
                      <div className="sichtbarkeit-kopf">Who can see this space?</div>
                      {(
                        [
                          ["nein", "Only permitted", "The owner and whoever holds an explicit permission"],
                          ["lesen", "Everyone may read", "Every signed-in account of this instance"],
                          ["schreiben", "Everyone may edit", "Every signed-in account may change it as well"],
                        ] as const
                      ).map(([wert, titel, erklaerung]) => (
                        <button
                          key={wert}
                          className={"sichtbarkeit-eintrag" + (sp.publicAccess === wert ? " gewaehlt" : "")}
                          onClick={() => {
                            setSichtbarkeitFuer(null);
                            if (sp.publicAccess !== wert) onSpaceOeffentlich(sp.id, wert);
                          }}
                        >
                          <span className="sichtbarkeit-text">
                            <span className="sichtbarkeit-titel">{titel}</span>
                            <span className="sichtbarkeit-erklaerung">{erklaerung}</span>
                          </span>
                          {/* The check marks what applies. A tick beside the
                              entry is read as a state; a coloured row is read as
                              a button one is about to press. */}
                          <span className="sichtbarkeit-haken" aria-hidden="true">
                            {sp.publicAccess === wert && <Symbol name="haken" />}
                          </span>
                        </button>
                      ))}
                      {/* The sentence stands there on purpose: "public" does not
                          mean "on the internet" in Nexora. Whoever wants a page
                          reachable anonymously takes the share link of the
                          page. */}
                      <div className="sichtbarkeit-hinweis muted small">
                        {sp.webToken
                          ? "Betrifft angemeldete Konten dieser Instanz. Mit dem Leselink kann außerdem jedes angemeldete Konto die Ablage lesen."
                          : "Betrifft nur angemeldete Konten dieser Instanz. Ohne Anmeldung bleibt die Ablage unerreichbar."}
                      </div>
                      {/* Business: the whole space on the web. Kept apart from
                          the three levels above, because it is a different
                          audience: strangers, not colleagues. */}
                      {frei("webablage") && (
                        <div className="sichtbarkeit-web">
                          <div className="sichtbarkeit-kopf">Read link</div>
                          {sp.webToken ? (
                            <>
                              <div className="sichtbarkeit-link">
                                <input
                                  readOnly
                                  value={`${window.location.origin}/web/${sp.webToken}`}
                                  onFocus={(e) => e.currentTarget.select()}
                                  aria-label="Read link of this space"
                                />
                                <button
                                  className="btn"
                                  onClick={() =>
                                    void navigator.clipboard
                                      ?.writeText(`${window.location.origin}/web/${sp.webToken}`)
                                      .catch(() => undefined)
                                  }
                                >
                                  Copy
                                </button>
                                <a className="btn" href={`/web/${sp.webToken}`} target="_blank" rel="noreferrer">
                                  Open
                                </a>
                              </div>
                              <button
                                className="sichtbarkeit-eintrag"
                                onClick={() => void onSpaceWeb(sp.id, false)}
                              >
                                <span className="sichtbarkeit-text">
                                  <span className="sichtbarkeit-titel">Remove read link</span>
                                  <span className="sichtbarkeit-erklaerung">
                                    The link stops working at once. A new read link gets a new address.
                                  </span>
                                </span>
                              </button>
                            </>
                          ) : (
                            <button className="sichtbarkeit-eintrag" onClick={() => void onSpaceWeb(sp.id, true)}>
                              <span className="sichtbarkeit-text">
                                <span className="sichtbarkeit-titel">Create read link</span>
                                <span className="sichtbarkeit-erklaerung">
                                  Every signed-in account with the link can read all pages of this space, without a permission on it. Without signing in nothing is reachable.
                                </span>
                              </span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {eingeklappt ? null : spacePages.length === 0 ? (
                    /* An empty space still needs a drop area, otherwise there
                       would be no way to drag the first page into it. */
                    <div
                      className={"tree-row muted" + (dropTarget === marke ? " drop-target" : "")}
                      onDragOver={(e) => {
                        if (!dragId) return;
                        e.preventDefault();
                        setDropTarget(marke);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        dropOnSpace(sp.id);
                      }}
                    >
                      Leer
                    </div>
                  ) : (
                    <PageTree
                      pages={spacePages}
                      parentId={null}
                      spaceId={sp.id}
                      activeId={activeId}
                      expanded={expanded}
                      onToggle={toggle}
                      onSelect={onSelect}
                      onCreateChild={onCreateChild}
                      onDelete={onDelete}
                      dnd={dnd}
                    />
                  )}
                </div>
              );
            })}

            {/* The rest of the spaces, behind one click. The number stands with
                it so that one knows whether expanding is worth it. */}
            {spaces.length > sichtbareSpaces.length && (
              <div className="tree-row mehr-zeile" onClick={() => setAlleSpaces(true)}>
                <span className="tree-label">
                  {spaces.length - sichtbareSpaces.length} more spaces
                </span>
              </div>
            )}
            {alleSpaces && spaces.length > KURZ && (
              <div className="tree-row mehr-zeile" onClick={() => setAlleSpaces(false)}>
                <span className="tree-label">Show less</span>
              </div>
            )}

            {/* The catch all section for pages lying in no space. It appears only
                when it contains something, or while a page is being dragged,
                because then it is the target with which one pulls a page back
                out of its space. An empty heading "Seiten" between named spaces
                said nothing and only stood in the way. */}
            {(ungrouped.length > 0 || dragId || spaceDrag) && (
            <div className="sidebar-section">
              <div
                className={
                  "sidebar-section-title" +
                  (dropTarget === "root" ? " drop-target" : "") +
                  (spaceZiel === "ende" ? " space-davor" : "")
                }
                onDragOver={(e) => {
                  // This heading stands below every space, so a space dropped
                  // here goes to the end of the list -- the one place no other
                  // heading can stand for.
                  if (spaceDrag) {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "move";
                    setSpaceZiel("ende");
                    return;
                  }
                  if (!dragId) return;
                  e.preventDefault();
                  setDropTarget("root");
                  aufklappen("root");
                }}
                onDragLeave={() => {
                  setDropTarget((t) => (t === "root" ? null : t));
                  setSpaceZiel((z) => (z === "ende" ? null : z));
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (spaceDrag) {
                    dropSpaceVor(null);
                    return;
                  }
                  dropOnSpace(null);
                }}
              >
                <button
                  className="klapp-btn"
                  aria-expanded={!zu.has("root")}
                  title={zu.has("root") ? "Expand" : "Collapse"}
                  onClick={() => klappen("root")}
                >
                  <Symbol name={zu.has("root") ? "zugeklappt" : "aufgeklappt"} />
                </button>
                <span className="klapp-name" onClick={() => klappen("root")}>
                  Ohne Ablage
                </span>
                {zu.has("root") && ungrouped.length > 0 && (
                  <span className="tag-anzahl muted small">{ungrouped.length}</span>
                )}
                <span className="tree-actions">
                  <button className="icon-btn" title="New page" onClick={() => onCreateRoot()}>
                    +
                  </button>
                </span>
              </div>
              {zu.has("root") ? null : ungrouped.length === 0 ? (
                <div
                  className={"tree-row muted" + (dropTarget === "root" ? " drop-target" : "")}
                  onDragOver={(e) => {
                    if (!dragId) return;
                    e.preventDefault();
                    setDropTarget("root");
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    dropOnSpace(null);
                  }}
                >
                  Hierher ziehen, um aus der Ablage zu nehmen
                </div>
              ) : (
                <PageTree
                  pages={ungrouped}
                  parentId={null}
                  spaceId={null}
                  activeId={activeId}
                  expanded={expanded}
                  onToggle={toggle}
                  onSelect={onSelect}
                  onCreateChild={onCreateChild}
                  onDelete={onDelete}
                  dnd={dnd}
                />
              )}
            </div>
            )}

            {/* A fresh workspace: no space, no page, nothing shared. Instead of
                three empty headings, what to do next stands here. */}
            {spaces.length === 0 && pages.length === 0 && shared.length === 0 && (
              <div className="sidebar-section leerer-anfang">
                <p className="muted">
                  Nothing here yet. A space groups pages around one subject, or
                  just start with a page.
                </p>
                <button className="btn" onClick={onCreateSpace}>
                  Create the first space
                </button>
                <button className="btn" onClick={() => onCreateRoot()}>
                  Create the first page
                </button>
                <button
                  className="btn"
                  onClick={() => setEinfuhrZiel({ ziel: {}, name: "Pages" })}
                >
                  Import a space
                </button>
              </div>
            )}

            {shared.length > 0 && (
              <div className="sidebar-section">
                <Klapptitel marke="geteilt" zu={zu} klappen={klappen} anzahl={shared.length}>
                  Shared with me
                </Klapptitel>
                {!zu.has("geteilt") && shared.map(flatRow)}
              </div>
            )}

            {/* One's own work: inbox, graph, trash. Laid out like the administration
                below -- a line above, one row each with a small symbol, no
                heading to collapse: three entries need no folding. */}
            <div className="sidebar-section leiste-gruppe">
              {fragenAn && !lokalModus() && (
                <button
                  type="button"
                  className={"tree-row leiste-eintrag" + (currentPath === "/fragen" ? " active" : "")}
                  aria-current={currentPath === "/fragen" ? "page" : undefined}
                  onClick={() => onNavigate("/fragen")}
                >
                  <span className="leiste-symbol" aria-hidden="true"><Sprechblase /></span>
                  <span className="tree-label">Ask the wiki</span>
                </button>
              )}
              {/* Tags as a row of their own above the inbox, like the other
                  places one goes to. The overview on the right manages them. */}
              <button
                type="button"
                className={
                  "tree-row leiste-eintrag" +
                  (currentPath === "/tags" || currentPath.startsWith("/tag/") ? " active" : "")
                }
                aria-current={currentPath === "/tags" ? "page" : undefined}
                onClick={() => onNavigate("/tags")}
              >
                <span className="leiste-symbol" aria-hidden="true"><Etikett /></span>
                <span className="tree-label">Tags</span>
                {tags.length > 0 && <span className="tag-anzahl muted small">{tags.length}</span>}
              </button>
              <button
                type="button"
                className={"tree-row leiste-eintrag" + (currentPath === "/postfach" ? " active" : "")}
                aria-current={currentPath === "/postfach" ? "page" : undefined}
                onClick={() => onNavigate("/postfach")}
              >
                <span className="leiste-symbol" aria-hidden="true"><Postfach /></span>
                <span className="tree-label">Inbox</span>
                {/* The number stands there only when it says something. A zero
                    beside the entry would be a prompt without occasion. */}
                {ungelesen > 0 && <span className="postfach-zaehler">{ungelesen}</span>}
              </button>
              {/* Learning mode. Without a server there are no cards to practise. */}
              {!lokalModus() && (
                <button
                  type="button"
                  className={"tree-row leiste-eintrag" + (currentPath === "/lernen" ? " active" : "")}
                  aria-current={currentPath === "/lernen" ? "page" : undefined}
                  onClick={() => onNavigate("/lernen")}
                >
                  <span className="leiste-symbol" aria-hidden="true"><Karteikarten /></span>
                  <span className="tree-label">Learn</span>
                  {faellig > 0 && <span className="postfach-zaehler">{faellig}</span>}
                </button>
              )}
              <button
                type="button"
                className={"tree-row leiste-eintrag" + (currentPath === "/graph" ? " active" : "")}
                aria-current={currentPath === "/graph" ? "page" : undefined}
                onClick={() => onNavigate("/graph")}
              >
                <span className="leiste-symbol" aria-hidden="true"><Netz /></span>
                <span className="tree-label">Graph</span>
              </button>
              {!lokalModus() && (
                <button
                  type="button"
                  className={"tree-row leiste-eintrag" + (currentPath === "/pflege" ? " active" : "")}
                  aria-current={currentPath === "/pflege" ? "page" : undefined}
                  onClick={() => onNavigate("/pflege")}
                >
                  <span className="leiste-symbol" aria-hidden="true"><Pflaster /></span>
                  <span className="tree-label">Wiki care</span>
                </button>
              )}
              <button
                type="button"
                className={"tree-row leiste-eintrag" + (currentPath === "/trash" ? " active" : "")}
                aria-current={currentPath === "/trash" ? "page" : undefined}
                onClick={() => onNavigate("/trash")}
              >
                <span className="leiste-symbol" aria-hidden="true"><Eimer /></span>
                <span className="tree-label">Trash</span>
              </button>
            </div>

            {/* Administration. Visible only to administrators, which merely
                tidies up the interface; the backend checks the role again on
                every call. The log is a paid extra on top: an entry that would
                be refused anyway is not offered in the first place.

                Settings, users and groups no longer have a row of their own:
                they all live behind the gear in the heading. What stands in the
                list is there to read, not to configure. */}
            {user?.role === "admin" && (
              <div className="sidebar-section leiste-gruppe">
                {/* A button of its own and not a section heading: nothing sits
                    under the administration that could be collapsed, and as a
                    small grey heading it looked like a title without content
                    rather than a place one can go to. */}
                <button
                  type="button"
                  className={
                    "tree-row leiste-eintrag" + (currentPath.startsWith("/einstellungen") ? " active" : "")
                  }
                  aria-current={currentPath.startsWith("/einstellungen") ? "page" : undefined}
                  onClick={() => onNavigate("/einstellungen")}
                >
                  <span className="leiste-symbol" aria-hidden="true">
                    <Zahnrad />
                  </span>
                  <span className="tree-label">Administration</span>
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {rechteFuer && (
        <SpaceRechte
          spaceId={rechteFuer.id}
          spaceName={rechteFuer.name}
          onClose={() => setRechteFuer(null)}
        />
      )}

      {einfuhrZiel && (
        <Einfuhr
          ziel={einfuhrZiel.ziel}
          zielName={einfuhrZiel.name}
          onFertig={onEingefuehrt}
          onClose={() => setEinfuhrZiel(null)}
        />
      )}

      <div className="sidebar-footer" ref={kontoEcke}>
        {/* The cog stands beside the name and not in the menu above it: what
            somebody can set on their account should be seen without opening a
            menu first. The same symbol carries the administration at the top --
            here it is one's own account, there the instance. */}
        <button
          className="konto-knopf"
          onClick={() => setKontoMenue((auf) => !auf)}
          aria-haspopup="menu"
          aria-expanded={kontoMenue}
          title={user?.email}
        >
          <Profilbild
            id={user?.id ?? ""}
            name={user?.name ?? ""}
            email={user?.email}
            stand={user?.imageVersion}
          />
          <span className="konto-name">{user?.name}</span>
          <span className="konto-pfeil" aria-hidden="true">
            <Symbol name={kontoMenue ? "aufgeklappt" : "hochgeklappt"} />
          </span>
        </button>
        <button
          className="icon-btn konto-zahnrad"
          title="My account"
          aria-label="My account"
          onClick={() => {
            setKontoMenue(false);
            setKontoOffen(true);
          }}
        >
          <Zahnrad />
        </button>

        {kontoMenue && (
          <div className="konto-menue" role="menu">
            <div className="konto-menue-kopf">
              <Profilbild
                id={user?.id ?? ""}
                name={user?.name ?? ""}
                email={user?.email}
                stand={user?.imageVersion}
                groesse={40}
              />
              <div>
                <strong>{user?.name}</strong>
                <div className="muted small">{user?.email}</div>
              </div>
            </div>
            {/* Two identical buttons one below the other. "Edit profile" and
                "Change password" have become one entry: they were two names for
                the same thing, namely one's own account. */}
            <button
              className="konto-menue-zeile"
              role="menuitem"
              onClick={() => {
                setKontoMenue(false);
                setKontoOffen(true);
              }}
            >
              My account
            </button>
            <button
              className="konto-menue-zeile"
              role="menuitem"
              onClick={() => {
                setKontoMenue(false);
                logout();
              }}
            >
              Sign out
            </button>
          </div>
        )}
      </div>

      {kontoOffen && <MeinKonto onClose={() => setKontoOffen(false)} />}
    </div>
  );
}

// Klapptitel is the heading of a sidebar section that only expands and
// collapses and can do nothing else. The spaces and the section "Seiten" have
// their own written out heading: drop targets and management buttons hang there,
// which would only be in the way here.
// Small symbols for the rows at the end of the sidebar, from Lucide (ISC licence,
// lucide.dev). Strokes only, in the text
// colour (see .leiste-symbol).
function Etikett() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z" />
      <circle cx="7.5" cy="7.5" r=".5" fill="currentColor" />
    </svg>
  );
}

function Postfach() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <polyline points="22 12 16 12 14 15 10 15 8 12 2 12" />
      <path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" />
    </svg>
  );
}
function Karteikarten() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z" />
      <path d="M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12" />
      <path d="M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17" />
    </svg>
  );
}
function Sprechblase() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719" />
      <path d="M9 9.5a3 2.5 0 016 0c0 2-2 2-3 3.5" />
      <path d="M12 17h.01" />
    </svg>
  );
}
function Pflaster() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.106-3.105c.32-.322.863-.22.983.218a6 6 0 0 1-8.259 7.057l-7.91 7.91a1 1 0 0 1-2.999-3l7.91-7.91a6 6 0 0 1 7.057-8.259c.438.12.54.662.219.984z" />
    </svg>
  );
}
function Netz() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="m10.586 5.414-5.172 5.172" />
      <path d="m18.586 13.414-5.172 5.172" />
      <path d="M6 12h12" />
      <circle cx="12" cy="20" r="2" />
      <circle cx="12" cy="4" r="2" />
      <circle cx="20" cy="12" r="2" />
      <circle cx="4" cy="12" r="2" />
    </svg>
  );
}
function Eimer() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M10 11v6" />
      <path d="M14 11v6" />
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
      <path d="M3 6h18" />
      <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
    </svg>
  );
}

function Zahnrad() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function Klapptitel({
  marke,
  zu,
  klappen,
  anzahl,
  symbol,
  symbolTitel,
  symbolAktion,
  symbolAktiv,
  nameFolgtSymbol,
  children,
}: {
  marke: string;
  zu: Set<string>;
  klappen: (marke: string) => void;
  anzahl?: number;
  // Symbol in front of the name. Only set where it distinguishes something; an
  // icon beside every heading would be ornament and no help.
  symbol?: React.ReactNode;
  symbolTitel?: string;
  // If an action is given, the symbol becomes a button. Without one it stays a
  // pure label.
  symbolAktion?: () => void;
  // Lets the name do what the symbol does, instead of folding. Where a heading
  // leads somewhere, the word beside the icon is the first thing one clicks --
  // and folding is then still one click away, on the triangle.
  nameFolgtSymbol?: boolean;
  // Highlights the symbol as long as one stands on the view it opens. Without
  // that one would lose the indication of where one is on clicking; the row that
  // used to do that does not exist any more.
  symbolAktiv?: boolean;
  children: React.ReactNode;
}) {
  const eingeklappt = zu.has(marke);
  return (
    <div className="sidebar-section-title">
      <button
        className="klapp-btn"
        aria-expanded={!eingeklappt}
        title={eingeklappt ? "Expand" : "Collapse"}
        onClick={() => klappen(marke)}
      >
        <Symbol name={eingeklappt ? "zugeklappt" : "aufgeklappt"} />
      </button>
      {symbol &&
        (symbolAktion ? (
          <button
            className={"klapp-symbol klapp-symbol-btn" + (symbolAktiv ? " aktiv" : "")}
            title={symbolTitel}
            aria-label={symbolTitel}
            // Otherwise the heading collapses as well, because the click keeps
            // travelling and triggers the open and close there.
            onClick={(e) => {
              e.stopPropagation();
              symbolAktion();
            }}
          >
            {symbol}
          </button>
        ) : (
          <span className="klapp-symbol">{symbol}</span>
        ))}
      <span
        className={"klapp-name" + (nameFolgtSymbol && symbolAktion ? " klapp-name-fuehrt" : "")}
        title={nameFolgtSymbol && symbolAktion ? symbolTitel : undefined}
        onClick={() => (nameFolgtSymbol && symbolAktion ? symbolAktion() : klappen(marke))}
      >
        {children}
      </span>
      {/* The number only while collapsed: expanded one counts oneself. */}
      {eingeklappt && anzahl !== undefined && anzahl > 0 && (
        <span className="tag-anzahl muted small">{anzahl}</span>
      )}
    </div>
  );
}

// markiere turns the "<b>…</b>" markers ts_headline puts around matches into
// real elements.
//
// Everything between the markers goes through React as a text node and is
// therefore escaped, which is the whole reason this is safe, the database
// hands over raw page text, not escaped HTML.
//
// The one imperfection: a page that literally contains "<b>" gets that piece
// marked as a hit. Cosmetic, and the alternative (a second escaping pass)
// would break the markers themselves.
function markiere(s: string) {
  return s.split(/(<b>.*?<\/b>)/g).map((teil, i) =>
    teil.startsWith("<b>") ? (
      <mark key={i}>{teil.slice(3, -4)}</mark>
    ) : (
      <span key={i}>{teil}</span>
    ),
  );
}
