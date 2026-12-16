package handlers

import (
	"encoding/json"
	"strings"
	"testing"
	"time"
)

func TestKartenAusInhalt(t *testing.T) {
	doc := `[
	 {"type":"heading","props":{"level":1},"content":[{"type":"text","text":"Lernarten"}]},
	 {"type":"heading","props":{"level":2},"content":[{"type":"text","text":"Supervised Learning"}]},
	 {"type":"paragraph","content":[{"type":"text","text":"Lernen aus ","styles":{}},{"type":"text","text":"gelabelten","styles":{"bold":true}},{"type":"text","text":" Beispielen."}]},
	 {"type":"bulletListItem","content":[{"type":"text","text":"Klassifikation: Zuordnung zu einer Klasse"}]},
	 {"type":"heading","props":{"level":2},"content":[{"type":"text","text":"Reinforcement Learning"}]},
	 {"type":"paragraph","content":[{"type":"text","text":"Ein Agent lernt aus Belohnung."}]},
	 {"type":"paragraph","content":[{"type":"text","text":"Start: 12:30"}]},
	 {"type":"numberedListItem","content":[{"type":"text","text":"Schritt 1: anfangen"}]},
	 {"type":"table","content":{"type":"tableContent","rows":[
	   {"cells":[[{"type":"text","text":"Begriff"}],[{"type":"text","text":"Bedeutung"}]]},
	   {"cells":[[{"type":"text","text":"ReLU"}],[{"type":"text","text":"max(0, x)"}]]}
	 ]}}
	]`
	karten := kartenAusInhalt(json.RawMessage(doc))
	got := map[string]string{}
	for _, k := range karten {
		got[k.Frage] = k.Antwort
	}
	want := map[string]string{
		"Lernarten":              "Supervised Learning, Reinforcement Learning",
		"Supervised Learning":    "Lernen aus gelabelten Beispielen.\n• Klassifikation: Zuordnung zu einer Klasse",
		"Klassifikation":         "Zuordnung zu einer Klasse",
		"Reinforcement Learning": "Ein Agent lernt aus Belohnung.\nStart: 12:30\n• Schritt 1: anfangen",
		"Start":                  "12:30",
		"ReLU":                   "Bedeutung: max(0, x)",
	}
	for f, a := range want {
		if got[f] != a {
			t.Errorf("Karte %q: Antwort %q, erwartet %q", f, got[f], a)
		}
	}
	if _, ok := got["Schritt 1"]; ok {
		t.Error("ein Begriff, der auf eine Ziffer endet, darf keine Karte werden")
	}
	if len(got) != len(want) {
		t.Errorf("%d Karten, erwartet %d: %v", len(got), len(want), got)
	}
}

func TestKartenKuerzen(t *testing.T) {
	lang := strings.Repeat("Wort ", 300)
	k := kartenKuerzen(lang, antwortKuerzen)
	if len([]rune(k)) > antwortKuerzen+2 || !strings.HasSuffix(k, "…") {
		t.Errorf("nicht gekürzt: %d Zeichen", len([]rune(k)))
	}
	if kartenKuerzen("kurz", 10) != "kurz" {
		t.Error("ein kurzer Text muss bleiben, wie er ist")
	}
}

func TestNaechsterKasten(t *testing.T) {
	jetzt := time.Date(2026, 12, 16, 12, 0, 0, 0, time.UTC)
	k, f := naechsterKasten(0, true, jetzt)
	if k != 1 || !f.Equal(jetzt.Add(24*time.Hour)) {
		t.Errorf("neu und gewusst: Kasten %d, fällig %v", k, f)
	}
	k, f = naechsterKasten(5, true, jetzt)
	if k != 5 || !f.Equal(jetzt.Add(30*24*time.Hour)) {
		t.Errorf("Kasten 5 bleibt 5: %d, %v", k, f)
	}
	k, f = naechsterKasten(4, false, jetzt)
	if k != 1 || !f.Equal(jetzt) {
		t.Errorf("falsch muss in Kasten 1 und sofort fällig: %d, %v", k, f)
	}
}

func TestKIKartenLesen(t *testing.T) {
	antwort := "Hier sind die Karten:\n```json\n[{\"question\":\"Was ist ReLU?\",\"answer\":\"max(0, x)\"},{\"question\":\" \",\"answer\":\"leer\"}]\n```"
	k, err := kiKartenLesen(antwort)
	if err != nil || len(k) != 1 || k[0].Frage != "Was ist ReLU?" {
		t.Fatalf("gelesen %v, Fehler %v", k, err)
	}
	if _, err := kiKartenLesen("Ich kann das nicht."); err == nil {
		t.Error("eine Antwort ohne Liste muss ein Fehler sein")
	}
}
