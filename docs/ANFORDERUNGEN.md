# Anforderungen: VS-Code-Erweiterung „EDIFACT Energy“

Stand: 27.12.2026 · Version 0.0.1

## 1. Ziel

Die Erweiterung zeigt EDI@Energy-Nachrichten (EDIFACT-Dateien der deutschen Energiewirtschaft, z. B. UTILMD oder MSCONS) in VS Code lesbar an, stellt sie als Baum dar und prüft sie in drei Stufen: EDIFACT-Syntax, MIG und AHB.

## 2. Ausgangsanforderungen

| Nr. | Anforderung | Umgesetzt durch |
| --- | --- | --- |
| A1 | EDI@Energy-Dokumente darstellen | F1 bis F4 |
| A2 | Dateien in einem Baum darstellen | F5 bis F9, F19 |
| A3 | Syntaxcheck durchführen | F10 bis F18 |
| A4 | Anforderungen strukturiert in einer Datei festhalten | dieses Dokument |
| A5 | Probleme nach EDIFACT-, MIG- und AHB-Fehlern trennen | F20 bis F27 |

### Annahmen

- **„Dokumente“ sind die ausgetauschten EDIFACT-Nachrichten**, nicht die auf edi-energy.de veröffentlichten PDF-Dokumente (MIG, AHB).
- **„Baum“ umfasst Dateiliste und Dateiinhalt:** Jede Datei lässt sich bis zur einzelnen Komponente aufklappen.
- **„Syntaxcheck“ meint die formale EDIFACT-Prüfung.** Die Prüfung gegen MIG und AHB kam mit A5 hinzu.

## 3. Funktionale Anforderungen

### 3.1 Darstellung

| Nr. | Anforderung | Status |
| --- | --- | --- |
| F1 | Dateien mit den Endungen `.edi` und `.edifact` werden als EDIFACT erkannt. `.txt`-Dateien werden erkannt, wenn ihr Inhalt mit UNA oder UNB beginnt. | umgesetzt |
| F2 | Segmentbezeichner, Trennzeichen, Freigabezeichen und Werte werden farblich hervorgehoben (für die Standardtrennzeichen). | umgesetzt |
| F3 | `.edi`- und `.edifact`-Dateien werden als ISO 8859-1 gelesen (UNOC), damit Umlaute stimmen. | umgesetzt |
| F4 | Nachrichtentypen und Segmente erhalten deutsche Bezeichnungen. | umgesetzt |

### 3.2 Baum

| Nr. | Anforderung | Status |
| --- | --- | --- |
| F5 | Eine eigene Ansicht in der Seitenleiste listet alle EDI-Dateien des Arbeitsbereichs. | umgesetzt |
| F6 | Ebenen: Datei, Übertragungsdatei (UNB), Nachricht (UNH), Segmente (verschachtelt), Datenelement, Komponente. | umgesetzt |
| F7 | Ein Klick auf einen Knoten öffnet die Datei und markiert die Stelle im Text. | umgesetzt |
| F8 | Der Baum folgt Änderungen im Editor und auf der Festplatte. | umgesetzt |
| F9 | Dieselbe Struktur steht in Gliederung (Outline) und Breadcrumbs bereit. | umgesetzt |
| F19 | Eine zweite Ansicht „Dokumentstruktur“ zeigt den Baum des aktiven EDI-Dokuments. Sie wechselt mit dem Editor und markiert das Segment an der Cursorposition. | umgesetzt |

### 3.3 Syntaxprüfung

| Nr. | Anforderung | Status |
| --- | --- | --- |
| F10 | Geöffnete Dateien werden automatisch geprüft, auch während der Eingabe. Befunde erscheinen im Panel „Probleme“. | umgesetzt |
| F11 | Kommandos prüfen die aktuelle Datei oder alle Dateien des Arbeitsbereichs. | umgesetzt |
| F12 | **Trennzeichen:** UNA ist vollständig und eindeutig; abweichende Trennzeichen werden berücksichtigt. | umgesetzt |
| F13 | **Segmente:** Segmentende vorhanden, Bezeichner gültig, Segment nicht leer. | umgesetzt |
| F14 | **Umschlag:** UNB/UNZ und UNH/UNT sind paarweise vorhanden, keine Segmente außerhalb einer Nachricht. | umgesetzt |
| F15 | **Zähler und Referenzen:** Segmentanzahl (UNT), Nachrichtenanzahl (UNZ) und Referenznummern stimmen überein; Nachrichtenreferenzen sind eindeutig. | umgesetzt |
| F16 | **Pflichtangaben** in UNB und UNH sind vorhanden. | umgesetzt |
| F17 | **Datumswerte** passen zum Format (DTM: 102, 203, 303, 602, 610) und existieren im Kalender. | umgesetzt |
| F18 | **Warnungen** bei unbekannten Segmenten oder Nachrichtentypen, überzähligen Trennzeichen, Zeilenumbrüchen im Segment und abweichender Syntaxkennung. | umgesetzt |

### 3.4 Prüfstufen EDIFACT, MIG und AHB

| Stufe | Frage | Regeln |
| --- | --- | --- |
| EDIFACT | Ist die Datei formal lesbar und in sich stimmig? | fest eingebaut (F12 bis F17) |
| MIG | Entspricht die Nachricht dem Aufbau des Nachrichtentyps? | MIG des BDEW als XML, dazu die allgemeinen Vorgaben aus F18 (unbekannte Segmente und Nachrichtentypen, Syntaxkennung, Nachrichtengruppen) |
| AHB | Ist der Inhalt für den Prüfidentifikator zulässig? | AHB des BDEW als XML |

| Nr. | Anforderung | Status |
| --- | --- | --- |
| F20 | Jeder Befund gehört zu genau einer Stufe. Sie steht im Panel „Probleme“ als Quelle. | umgesetzt |
| F21 | Die Ansicht „Prüfergebnis“ zeigt die Befunde des aktiven Dokuments getrennt nach den drei Stufen, jeweils mit Anzahl. | umgesetzt |
| F22 | MIG- und AHB-Dateien werden aus einem einstellbaren Ordner gelesen und anhand von Nachrichtentyp und Version im UNH (DE 0065, DE 0057) zugeordnet. Bei mehreren Fassungen gilt die mit dem neuesten Veröffentlichungsdatum. | umgesetzt |
| F23 | **MIG:** Segmente und Gruppen sind vorgesehen, vollständig, in der richtigen Reihenfolge und nicht zu oft vorhanden. | umgesetzt |
| F24 | **MIG:** Angaben sind vorhanden bzw. zulässig und entsprechen Format und Codeliste. | umgesetzt |
| F25 | **AHB:** Der Prüfidentifikator (RFF+Z13) existiert; unbedingte Muss-Angaben sind vorhanden; nicht vorgesehene Segmente, Angaben und Codes werden gemeldet. | umgesetzt |
| F26 | Derselbe Mangel wird nicht in MIG und AHB doppelt gemeldet. | umgesetzt |
| F27 | Fehlen die Regeln zu einer Nachricht, weist ein Hinweis auf die übersprungene Prüfung hin. | umgesetzt |

## 4. Nichtfunktionale Anforderungen

| Nr. | Anforderung |
| --- | --- |
| N1 | Alle Daten werden lokal verarbeitet; es gibt keine Netzwerkzugriffe. |
| N2 | Die Erweiterung verändert keine EDI-Dateien. |
| N3 | Fehlerhafte oder abgeschnittene Dateien führen nicht zum Abbruch; der lesbare Rest wird angezeigt. |
| N4 | Parser und Prüfung sind unabhängig von der VS-Code-API und einzeln testbar. |
| N5 | Keine Laufzeitabhängigkeiten von Drittpaketen. |
| N6 | Oberfläche und Meldungen sind deutsch. |

## 5. Abgrenzung

Nicht enthalten:

- Auswertung der AHB-Bedingungen: Angaben wie „Muss [3]“ gelten nicht als Pflicht, Formatbedingungen wie [931] werden nicht geprüft
- AHB-Prüfung von Nachrichten mit mehreren verschiedenen Prüfidentifikatoren
- Mitlieferung der MIG- und AHB-Dateien; sie sind vom Anwender bereitzustellen
- Prüfung des Zeichenvorrats, der Feldlängen und der Prüfziffern (z. B. MaLo-ID)
- Anzeige von Segmentgruppennummern; die Verschachtelung im Baum ist vereinfacht und versionsunabhängig
- Anzeige der PDF-Dokumente von edi-energy.de
- Bearbeiten, Formatieren oder Erzeugen von Nachrichten

## 6. Mögliche Ausbaustufen

1. Erläuterung von Codes und Qualifiern beim Überfahren mit der Maus
2. Formatierung: ein Segment pro Zeile
3. Auswertung der AHB-Bedingungen und Formatbedingungen
4. Prüfziffern für MaLo-ID, MeLo-ID und Marktpartner-ID
5. EDIFACT-Stufe: Segmente, Datenelemente, Feldlängen und Codes gegen das UN/EDIFACT-Verzeichnis der im UNH genannten Ausgabe prüfen, auch ohne vorhandene MIG

## 7. Abnahmekriterien

- `examples/mscons-gueltig.edi` öffnet ohne Fehler und ist bis zur Komponente aufklappbar.
- `examples/utilmd-fehlerhaft.edi` meldet sechs EDIFACT-Fehler: zwei Datumsfehler, ein fehlendes Segmentende, eine falsche Segmentanzahl, eine falsche Referenz und eine falsche Nachrichtenanzahl.
- `examples/utilts-drei-fehlerarten.edi` meldet mit dem UTILTS-Regelwerk 1.1d je einen EDIFACT-, MIG- und AHB-Fehler, `examples/utilts-gueltig.edi` keinen.
- `npm test` läuft fehlerfrei durch.

## 8. Quellen für das Regelwerk

| Quelle | Inhalt | Verwendung |
| --- | --- | --- |
| [bdew-mako.de](https://www.bdew-mako.de/) | MaKo-Plattform des BDEW, des Herausgebers der MIG und AHB | maßgebliche Bezugsquelle für die jeweils gültigen Fassungen (F22) |
| [Hochfrequenz/xml-fundamend-python](https://github.com/Hochfrequenz/xml-fundamend-python) | Python-Paket, das MIG- und AHB-XML einliest, mit UTILTS-Beispieldateien des BDEW | Referenz für das XML-Format und Testdaten; keine Laufzeitabhängigkeit (N5) |
| [UN/CEFACT (UNECE)](http://www.unece.org/cefact/), Menü: Outputs → Standards → UN/EDIFACT | offizielle UN/EDIFACT-Verzeichnisse: Nachrichtentypen, Segmente, Datenelemente und Codelisten je Ausgabe | Grundlage für den Ausbau der EDIFACT-Stufe (Abschnitt 6); derzeit noch nicht genutzt |

- Welche UN/EDIFACT-Ausgabe gilt, steht im UNH (DE 0052 und DE 0054), z. B. `D:18A` bei UTILTS oder `D:11A` bei UTILMD.
- Offen: Die UNECE-Seiten sperren automatisierte Abrufe. Die Verzeichnisse müssen von Hand heruntergeladen werden; Format und Nutzungsbedingungen sind dabei zu prüfen.
- Der Programmcode von `xml-fundamend-python` steht unter der MIT-Lizenz. Das Urheberrecht an den dort enthaltenen XML-Dateien liegt laut Projekt beim BDEW. Sie werden deshalb weder mit der Erweiterung ausgeliefert noch ins Repository aufgenommen (`examples/regelwerk/` ist von Git ausgeschlossen).
- Die Beispieldateien sind teils Konsultationsfassungen und eignen sich nur zum Testen, nicht für den Produktivbetrieb.
- Offen: Umfang, Format und Zugangsbedingungen der Downloads auf bdew-mako.de sind noch zu klären.

## 9. Weiterführende Informationen

- [Wikipedia: EDIFACT](https://de.wikipedia.org/wiki/EDIFACT)
- [Wikipedia: Marktkommunikation (Energiewirtschaft)](https://de.wikipedia.org/wiki/Marktkommunikation_(Energiewirtschaft))

Diese Artikel dienen dem Einstieg. Maßgeblich für die Prüfregeln sind die Quellen in Abschnitt 8.
