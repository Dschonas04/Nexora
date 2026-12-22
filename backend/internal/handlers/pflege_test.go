package handlers

import (
	"encoding/json"
	"slices"
	"strings"
	"testing"
)

const pflegeInhalt = `[
 {"type":"heading","content":[{"type":"text","text":"Aufbau","styles":{}}]},
 {"type":"paragraph","content":[{"type":"text","text":"Siehe [[Alte Seite]] und [[ Zweite ]].","styles":{}},{"type":"text","text":"[[Beispiel]]","styles":{"code":true}}],
  "children":[{"type":"paragraph","content":"Kurzform [[Dritte]]"}]},
 {"type":"codeBlock","content":[{"type":"text","text":"[[ -f x ]] && echo [[Nix]]"}]},
 {"type":"table","content":{"type":"tableContent","rows":[{"cells":[[{"type":"text","text":"Port"}],[{"type":"text","text":"8080 [[Vierte]]"}]]}]}}
]`

func TestVerweiseOhneCode(t *testing.T) {
	l := verweiseImText(json.RawMessage(pflegeInhalt))
	slices.Sort(l)
	if strings.Join(l, ",") != "Alte Seite,Dritte,Vierte,Zweite" {
		t.Fatal(l)
	}
}

func TestVerweisTexteErsetzt(t *testing.T) {
	var v any
	_ = json.Unmarshal([]byte(pflegeInhalt), &v)
	if !verweisTexte(v, func(s string) string { return strings.ReplaceAll(s, "[[Alte Seite]]", "[[Neu]]") }) {
		t.Fatal("nichts geändert")
	}
	b, _ := json.Marshal(v)
	if !strings.Contains(string(b), "Siehe [[Neu]] und [[ Zweite ]].") {
		t.Fatal(string(b))
	}
	if verweisTexte(v, func(s string) string { return s }) {
		t.Fatal("ohne Änderung als geändert gemeldet")
	}
}

func TestAehnlicherTitel(t *testing.T) {
	titel := []string{"Backup", "Netzwerk & DNS", "Docker-Host", "FH"}
	for gesucht, soll := range map[string]string{"Bakcup": "Backup", "Netzwerk": "Netzwerk & DNS", "docker host": "Docker-Host", "Weihnachtsmarkt": "", "XY": ""} {
		if ist := aehnlicherTitel(gesucht, titel); ist != soll {
			t.Errorf("%q: %q statt %q", gesucht, ist, soll)
		}
	}
}

func TestAbschnitte(t *testing.T) {
	l := abschnitteAus(json.RawMessage(pflegeInhalt))
	if len(l) != 1 || l[0].Ueberschrift != "Aufbau" || !strings.Contains(l[0].Text, "Port | 8080") || !strings.Contains(l[0].Text, "Kurzform") {
		t.Fatalf("%+v", l)
	}
	lang, _ := json.Marshal([]map[string]any{{"type": "paragraph", "content": strings.Repeat("Ein Satz mit Ümlaut. ", 300)}})
	l = abschnitteAus(lang)
	gesamt := 0
	for _, a := range l {
		n := len([]rune(a.Text))
		if n > maxAbschnitt || !strings.HasSuffix(a.Text, ".") {
			t.Fatalf("Abschnitt mit %d Zeichen endet auf %q", n, a.Text[len(a.Text)-10:])
		}
		gesamt += strings.Count(a.Text, "Satz")
	}
	if gesamt != 300 {
		t.Fatalf("%d von 300 Sätzen", gesamt)
	}
}

func TestVektor(t *testing.T) {
	v := []float32{0.6, 0.8}
	if a := aehnlichkeit(v, vektorPacken(v)); a < 0.999 || a > 1.001 {
		t.Fatal(a)
	}
	if aehnlichkeit(v, nil) != -1 {
		t.Fatal("andere Länge")
	}
}

// The fields for the language model were missing in the list for three releases:
// known to the server, but nowhere to be seen.
func TestJedeEinstellungIstSichtbar(t *testing.T) {
	// These have a place of their own in the administration.
	eigen := []string{"sicherung_token", "lizenz", "metriken_token", "design_akzent", "design_grundton", "breite_umgestellt"}
	for k := range bekannt {
		if !slices.Contains(reihenfolge, k) && !slices.Contains(eigen, k) {
			t.Errorf("%s fehlt in der Reihenfolge", k)
		}
	}
	for _, k := range reihenfolge {
		if _, da := bekannt[k]; !da {
			t.Errorf("%s ist keine Einstellung", k)
		}
	}
}
