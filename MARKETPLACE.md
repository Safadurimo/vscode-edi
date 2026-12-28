# EDIFACT Energy

VS-Code-Erweiterung, die EDI@Energy-Nachrichten (EDIFACT) übersichtlich gliedert und gegen EDIFACT-Syntax, MIG und AHB prüft. Sie nutzt dafür die gewohnten Ansichten von VS Code.

Inoffizielle Erweiterung, kein Angebot des BDEW.

## Funktionen

- **Gliederung (Outline):** zeigt die geöffnete Nachricht als Baum, von der Übertragungsdatei über Nachrichten und Segmente bis zur einzelnen Komponente. Ein Klick springt zur Stelle im Text.
- **Probleme:** Geöffnete Dateien werden automatisch geprüft, auch beim Tippen. Als Quelle steht am Befund EDIFACT, MIG oder AHB; danach lässt sich auch filtern.
- **Ganzer Ordner:** „EDIFACT Energy: Alle Dateien prüfen“ in der Befehlspalette prüft alle EDI-Dateien des Arbeitsbereichs.
- **Lesbarkeit:** Syntaxhervorhebung und deutsche Bezeichnungen für Segmente und Nachrichtentypen.

Tipp: Im Menü „…“ der Gliederung lässt sich einschalten, dass sie dem Cursor folgt („Follow Cursor“).

## Regelwerk für MIG und AHB

Die Erweiterung liest die MIG- und AHB-Dateien des BDEW im XML-Format. Sie werden nicht mitgeliefert.

1. MIG- und AHB-Dateien in einen Ordner legen, Unterordner sind erlaubt.
2. Den Pfad in der Einstellung `edifact-energy.regelwerk` eintragen. Ohne Eintrag gilt der Ordner `regelwerk` im Arbeitsbereich.

Welche Datei gilt, ergibt sich aus Nachrichtentyp und Version im UNH. Für die AHB-Prüfung wird auch die passende MIG benötigt. Fehlen Dateien, meldet ein Hinweis die übersprungene Prüfung.

Bedingte AHB-Angaben wie „Muss [3]“ wertet die Erweiterung nicht aus. „Keine Fehler“ heißt deshalb nicht, dass die Nachricht vollständig AHB-konform ist.

## Einstellungen

- `edifact-energy.dateimuster`: welche Dateien „Alle Dateien prüfen“ einbezieht (Standard: `**/*.{edi,edifact,txt}`)
- `edifact-energy.regelwerk`: Ordner mit den MIG- und AHB-Dateien, absolut oder relativ zum Arbeitsbereich (Standard: `regelwerk`)

## Weitere Werkzeuge für EDI@Energy

Eine Auswahl anderer Anbieter, beschrieben nach deren eigenen Angaben. Es besteht keine Verbindung zu dieser Erweiterung.

- **[J-EDI Viewer](https://www.regiocom.com/service-produkte/softwareloesungen-fuer-edienergy-dokumente)** (regiocom): bereitet die EDI@Energy-Dokumente strukturiert auf und verknüpft sie miteinander. Der J-EDI Creator erzeugt EDIFACT-Nachrichten.
- **[Fast Lane EDI Editor (FLEE) und EDI-Onlinevalidierung](https://b2bbp.next-level-help.org/index_editools.html)** (B2B by Practice, heute Arvato Systems): Nachrichten erstellen, bearbeiten und beantworten; Prüfung gegen MIG und AHB im Browser.
- **[EdiEater, AHB Checker und EDItion](https://www.arcmind.com/)** (ArcMind): Fehleranalyse, AHB-Prüfung, Konvertierung und Testnachrichten.

## Lizenz

MIT, siehe [LICENSE](LICENSE). Die MIG- und AHB-Dateien des BDEW fallen nicht darunter und sind nicht enthalten.
