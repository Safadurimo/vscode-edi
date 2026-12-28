# EDIFACT Energy

VS-Code-Erweiterung, die EDI@Energy-Nachrichten (EDIFACT) als Baum anzeigt und gegen EDIFACT-Syntax, MIG und AHB prüft.

Inoffizielle Erweiterung, kein Angebot des BDEW.

## Funktionen

- **Baum:** Das Symbol „EDIFACT Energy“ in der Seitenleiste listet alle EDI-Dateien des Arbeitsbereichs. Jede Datei lässt sich bis zur einzelnen Komponente aufklappen; ein Klick markiert die Stelle im Text.
- **Dokumentstruktur:** Die zweite Ansicht zeigt den Baum der gerade geöffneten Datei und markiert das Segment an der Cursorposition.
- **Prüfung:** Geöffnete Dateien werden laufend geprüft. Die Ansicht „Prüfergebnis“ trennt EDIFACT-, MIG- und AHB-Fehler; im Panel „Probleme“ steht die Stufe als Quelle am Befund.
- **Darstellung:** Syntaxhervorhebung, Gliederung und deutsche Segmentbezeichnungen.

## Regelwerk für MIG und AHB

Die Erweiterung liest die MIG- und AHB-Dateien des BDEW im XML-Format. Sie werden nicht mitgeliefert.

1. MIG- und AHB-Dateien in einen Ordner legen, Unterordner sind erlaubt.
2. Den Ordner mit „Edi: Regelwerk-Ordner wählen“ einstellen. Ohne Einstellung gilt `regelwerk` im Arbeitsbereich.

Welche Datei gilt, ergibt sich aus Nachrichtentyp und Version im UNH. Für die AHB-Prüfung wird auch die passende MIG benötigt. Fehlen Dateien, meldet ein Hinweis die übersprungene Prüfung.

Bedingte AHB-Angaben wie „Muss [3]“ wertet die Erweiterung nicht aus. „Keine Fehler“ heißt deshalb nicht, dass die Nachricht vollständig AHB-konform ist.

## Kommandos

| Kommando | Wirkung |
| --- | --- |
| Edi: Datei prüfen | prüft die aktuelle Datei |
| Edi: Alle Dateien prüfen | prüft alle EDI-Dateien des Arbeitsbereichs |
| Edi: Regelwerk-Ordner wählen | stellt den Ordner mit den MIG- und AHB-Dateien ein |
| Edi: Baum aktualisieren | liest alle Dateien und das Regelwerk neu ein |

## Einstellungen

- `edifact-energy.dateimuster`: welche Dateien der Baum durchsucht (Standard: `**/*.{edi,edifact,txt}`)
- `edifact-energy.regelwerk`: Ordner mit den MIG- und AHB-Dateien, absolut oder relativ zum Arbeitsbereich (Standard: `regelwerk`)

## Weitere Werkzeuge für EDI@Energy

Eine Auswahl anderer Anbieter, beschrieben nach deren eigenen Angaben. Es besteht keine Verbindung zu dieser Erweiterung.

- **[J-EDI Viewer](https://www.regiocom.com/service-produkte/softwareloesungen-fuer-edienergy-dokumente)** (regiocom): bereitet die EDI@Energy-Dokumente strukturiert auf und verknüpft sie miteinander. Der J-EDI Creator erzeugt EDIFACT-Nachrichten.
- **[Fast Lane EDI Editor (FLEE) und EDI-Onlinevalidierung](https://b2bbp.next-level-help.org/index_editools.html)** (B2B by Practice, heute Arvato Systems): Nachrichten erstellen, bearbeiten und beantworten; Prüfung gegen MIG und AHB im Browser.
- **[EdiEater, AHB Checker und EDItion](https://www.arcmind.com/)** (ArcMind): Fehleranalyse, AHB-Prüfung, Konvertierung und Testnachrichten.

## Lizenz

MIT, siehe [LICENSE](LICENSE). Die MIG- und AHB-Dateien des BDEW fallen nicht darunter und sind nicht enthalten.
