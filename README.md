# EDIFACT Energy

Quellcode der VS-Code-Erweiterung „EDIFACT Energy“. Sie zeigt EDI@Energy-Nachrichten (EDIFACT) als Baum an und prüft sie gegen EDIFACT-Syntax, MIG und AHB.

- **Installieren:** [EDIFACT Energy im Marketplace](https://marketplace.visualstudio.com/items?itemName=MartinBoeschen.edifact-energy)
- **Bedienung, Kommandos und Einstellungen:** [MARKETPLACE.md](MARKETPLACE.md)
- **Anforderungen:** [docs/ANFORDERUNGEN.md](docs/ANFORDERUNGEN.md)
- **Fehler melden:** [Issues](https://github.com/Safadurimo/vscode-edi/issues)

## Entwicklung

```
npm install
npm test
```

`F5` startet die Erweiterung in einem neuen Fenster mit den Dateien aus `examples/`.

| Ordner | Inhalt |
| --- | --- |
| `src/edifact/` | Parser, Prüfungen und Regelwerk, unabhängig von VS Code |
| `src/` | Ansichten, Kommandos und Diagnosen in VS Code |
| `src/test/` | Tests |
| `examples/` | Beispielnachrichten |

## Veröffentlichen

1. `version` in `package.json` erhöhen und `CHANGELOG.md` ergänzen.
2. `npm run paket` baut die `.vsix` als Vorabversion.
3. Die `.vsix` in der [Herausgeberverwaltung](https://marketplace.visualstudio.com/manage/publishers/MartinBoeschen) hochladen.

Der Text der Marketplace-Seite steht in `MARKETPLACE.md`, nicht in dieser Datei. Deshalb immer mit `npm run paket` bauen: Ein direkter Aufruf von `vsce package` verwendet die falsche Datei.

## Lizenz

MIT, siehe [LICENSE](LICENSE). Die MIG- und AHB-Dateien des BDEW fallen nicht darunter und sind nicht enthalten.
