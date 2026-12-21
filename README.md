# Wissenswerk – Markdown-Wissensdatenbank für SharePoint (SPFx)

Ein SPFx-Webpart, das verschachtelte Markdown-Dateien aus einer normalen SharePoint-Dokumentbibliothek als Wissensdatenbank anzeigt – mit Seitenbaum, Editor, Suche und Confluence-Import.

Gelesen und geschrieben wird ausschliesslich über die SharePoint-REST-API im Kontext des angemeldeten Benutzers. **Es braucht keine Copilot-Lizenz** und keine zusätzlichen API-Berechtigungen; die Berechtigungen der Bibliothek gelten unverändert.

| Leseansicht | Editor |
| --- | --- |
| ![Leseansicht mit Seitenbaum, Artikel und Inhaltsverzeichnis](docs/screenshots/leseansicht.png) | ![Editor mit Markdown-Quelle und Vorschau](docs/screenshots/editor.png) |
| **Confluence-Import** | **Suche** |
| ![Confluence-Import: Vorschau der Struktur](docs/screenshots/confluence-import.png) | ![Suchergebnisse mit Hervorhebung](docs/screenshots/suche.png) |

**Versionsverlauf und Vergleich**

![Versionsverlauf mit Gegenüberstellung zweier Versionen](docs/screenshots/versionsvergleich.png)

> Die Screenshots stammen aus dem Mockup. Die umgesetzte Oberfläche folgt diesem Aufbau, kann aber im Detail abweichen.

## Funktionen

- **Seitenbaum** aus der Ordnerstruktur der Bibliothek, mit Filter. Eine Seite mit Unterseiten ist ein Ordner mit `index.md` (alternativ `README.md`).
- **Leseansicht** mit GitHub-Markdown (Tabellen, Code mit Syntax-Hervorhebung, Hinweisboxen `> [!NOTE]`), Inhaltsverzeichnis, Eigenschaften aus dem Frontmatter, Unterseiten und Ansicht der Markdown-Quelle.
- **Links:** relative Links auf `.md`-Dateien und `[[Wiki-Links]]` (Titel oder Dateiname) werden zu Seitenlinks; defekte Links sind markiert. Bilder mit relativem Pfad werden aus der Bibliothek geladen.
- **Editor** mit Werkzeugleiste, geteilter Ansicht und Live-Vorschau. Speichern mit ETag-Prüfung (keine stillen Überschreibungen), `Ctrl+S`. Der Titel wird zusätzlich in die Spalte «Titel» geschrieben.
- **Versionsverlauf** aus der Versionierung der Bibliothek: Liste mit Datum, Autor und Änderungsnotiz, Vergleich zweier beliebiger Versionen (nebeneinander, zeilenweise oder formatiert, inkl. geänderter Frontmatter-Eigenschaften) und Wiederherstellen einer älteren Version.
- **Bilder und Dateien** wie bei GitHub: in den Editor ziehen, mit Ctrl+V einfügen (z. B. Screenshots) oder über die Werkzeugleiste auswählen. Während des Hochladens steht ein Platzhalter im Text, danach der fertige Markdown-Link.
- **Umbenennen, Verschieben, Löschen** über das Menü «…» neben «Bearbeiten», für einzelne Seiten und ganze Bereiche. Links in allen anderen Seiten werden automatisch angepasst (siehe unten).
- **Änderungsnotiz** beim Speichern (optional), gespeichert in der Spalte «Änderungsnotiz» (`KbChangeNote`).
- **Suche** über die SharePoint-Suche (auf die Bibliothek und `.md` eingeschränkt) mit Fallback auf Titel und Pfade, solange noch nicht indexiert ist.
- **Confluence-Import** direkt im Webpart aus dem HTML-Export (ZIP) oder per Kommandozeile über die REST API v2.
- Inhalte sind gerendertes HTML nach DOMPurify-Bereinigung; Skripte aus Markdown werden nicht ausgeführt.
- Deutsch (CH/DE) und Englisch, Theme-Farben der Website, auch als Single-Part-App-Seite nutzbar.

## Webpart «Zuletzt geändert»

Das Paket enthält ein zweites Webpart, **Wissenswerk: Zuletzt geändert**, z. B. für die Intranet-Startseite:

- Liste der zuletzt geänderten Wissensseiten mit Bereich, Autor, Zeitpunkt («vor 5 Min.») und Vertraulichkeitsbezeichnung.
- **Autoren folgen:** Bei jedem Eintrag «Folgen» anklicken. Die Registerkarte **Gefolgt** zeigt dann nur Änderungen dieser Personen. Gespeichert wird über die SharePoint-Funktion «Personen folgen» im eigenen Benutzerprofil; ist sie im Tenant nicht verfügbar, merkt sich das Webpart die Auswahl im Browser.
- Einstellungen: Bibliothek, Titel, Anzahl Einträge, Seite mit dem Wissenswerk-Webpart (dorthin führen die Links), Folgen ein/aus.
- SharePoint filtert die Liste nach Berechtigungen: eingeschränkte Seiten sieht nur, wer sie lesen darf.

## Zugriff: öffentliche und eingeschränkte Inhalte

In der Leseansicht zeigt die Karte **Zugriff**, ob eine Seite öffentlich (alle mit Zugriff auf die Wissensdatenbank) oder eingeschränkt ist – und ob die Einschränkung auf der Seite selbst liegt oder vom Bereich geerbt ist.

Wer Berechtigungen verwalten darf, sieht **Zugriff verwalten**:

- **Gilt für:** nur diese Seite oder den ganzen Bereich (Ordner samt Unterseiten).
- **Wer darf lesen:** öffentlich oder eingeschränkt auf ausgewählte Personen und Gruppen (Microsoft-365-, Sicherheits- und SharePoint-Gruppen), je mit **Lesen** oder **Bearbeiten**.
- Websitebesitzer und die Person, die den Zugriff einschränkt, behalten immer Zugriff.
- Technisch sind das eigene SharePoint-Berechtigungen (Vererbung unterbrochen) – kein Frontmatter-Flag. Wer keinen Zugriff hat, sieht die Seite weder im Baum noch in der Suche oder in «Zuletzt geändert». «Öffentlich» stellt die Vererbung wieder her.

## Vertraulichkeitsbezeichnungen (Microsoft Purview)

Ist auf einer Datei eine Purview-Vertraulichkeitsbezeichnung gesetzt, zeigt Wissenswerk sie als Badge in der Leseansicht und in «Zuletzt geändert». Gelesen wird die Spalte `_DisplayName` der Bibliothek; es entstehen keine Zusatzkosten. Gesetzt werden Bezeichnungen weiterhin in SharePoint (Dateidetails) oder automatisch über Purview-Richtlinien.

## Beispielinhalte

Ist die gewählte Bibliothek leer, bietet das Webpart **Beispielinhalte anlegen** an (nur mit Bearbeitungsrecht). Es entstehen 12 Seiten in verschachtelten Ordnern (Erste Schritte, M365 › Exchange Online / Teams, Runbooks) und ein Bild unter `_assets/demo/`. Die Seiten zeigen alle Funktionen: Frontmatter, Hinweisboxen, Code, Tabellen, Wiki- und relative Links. Die Seite *Dynamische Verteilerlisten* wird zweimal gespeichert – mit Änderungsnotiz –, damit der Versionsvergleich sofort etwas zeigt. Bestehende Dateien werden nicht überschrieben.

Dieselben Inhalte liegen als Ordner unter [`demo-content/`](demo-content/) im Repository, z. B. zum Hochladen von Hand oder zum Testen des Markdown-Ordner-Imports von Microsoft:

```bash
npm run demo:export -- --out ./demo-content                                   # Bilder relativ verlinkt
npm run demo:export -- --out ./export --asset-base-url /sites/it/KB-Inhalte   # Bilder absolut verlinkt
```

## Ablage in der Bibliothek

```
KB-Inhalte/
├── index.md                       ← Startseite
├── m365/
│   ├── index.md                   ← Seite «M365» mit Unterseiten
│   └── exchange-online/
│       ├── index.md
│       └── dynamische-verteilerlisten.md
└── _assets/                       ← Bilder und Anhänge (im Baum ausgeblendet)
```

Ordner und Dateien, die mit `_` oder `.` beginnen, erscheinen nicht im Baum. Seitenreihenfolge: alphabetisch nach Titel.

Frontmatter (alle Felder optional):

```yaml
---
title: Dynamische Verteilerlisten
tags: [exchange, verteiler]
owner: Team M365
reviewBy: 2027-06-30
---
```

## Kompatibilität mit der SharePoint Knowledge Base von Microsoft

Microsoft baut mit der *SharePoint Knowledge Base* (Frontier-Vorschau) auf dasselbe Prinzip: Markdown-Dateien mit YAML-Frontmatter und Unterseiten. Diese Lösung ist so ausgelegt, dass ein späterer Wechsel möglich bleibt:

- Die Ablage ist ein normaler Ordnerbaum mit `.md`-Dateien. Der Markdown-Ordner-Import von Microsoft übernimmt die Ordnerhierarchie.
- Der Microsoft-Import kopiert **keine** Bilder, auf die per relativem Pfad verwiesen wird. Der Confluence-Import dieser Lösung legt Bilder deshalb in `_assets/` ab und verlinkt sie mit **absolutem, serverrelativem URL** – die Bilder funktionieren so auch nach einem Import.
- Das Frontmatter beschränkt sich auf wenige, neutrale Felder.
- Nicht dokumentiert ist bisher, ob die Microsoft-KB per REST/Graph lesbar ist und welches Frontmatter-Schema sie genau nutzt. Ob das Webpart eine Microsoft-KB direkt lesen kann, muss in einem Frontier-Tenant getestet werden.

## Bilder und Dateien

Im Editor gibt es drei Wege, wie bei GitHub:

- **Drag & Drop** von Bildern oder Dateien in das Markdown-Feld (an die Stelle, an der man loslässt),
- **Einfügen** mit Ctrl+V, z. B. Screenshots aus der Zwischenablage,
- **Auswählen** über das Bild-Symbol in der Werkzeugleiste oder den Link unter dem Textfeld.

Bilder werden als `![Name](URL)` eingebettet, andere Dateien (PDF, Word …) als Link. Abgelegt wird unter `_assets/uploads/<Jahr>/<Monat>/` mit eindeutigem Dateinamen und **absolutem, serverrelativem URL** – damit bleiben die Bilder auch beim Microsoft-Import erhalten. Maximal 25 MB pro Datei; Speichern ist erst möglich, wenn alle Uploads fertig sind.

## Umbenennen, Verschieben und Löschen

Im Menü **…** neben «Bearbeiten»:

- **Umbenennen:** neuer Titel und neuer Name in der Adresse (wird aus dem Titel vorgeschlagen). Bei einer Bereichsseite (`index.md`) wird der Ordner umbenannt.
- **Verschieben:** neuen Ablageort im Ordnerbaum wählen. Ein Bereich wird mit allen Unterseiten verschoben.
- **Löschen:** Seite bzw. Bereich landet im Papierkorb der Website und kann dort wiederhergestellt werden. Vorher zeigt das Webpart, welche Seiten noch hierher verlinken.

Nach dem Umbenennen oder Verschieben werden alle Seiten der Wissensdatenbank durchgesehen und Links angepasst:

- relative Links und Bilder, z. B. `[Teams](../m365/teams.md#abschnitt)`
- Referenzlinks (`[id]: pfad.md`), HTML-Links (`<a href>`, `<img src>`) und serverrelative Links in die Bibliothek
- `[[Wiki-Links]]` per Pfad, per Titel (bei Titeländerung) oder per Dateiname
- die eigenen Links der verschobenen Seite, damit sie vom neuen Ort aus stimmen

Code-Blöcke bleiben unverändert. Jede angepasste Seite erhält eine neue Version mit der Änderungsnotiz «Verschoben: … → …» bzw. «Umbenannt: …». Verschoben wird mit `SP.MoveCopyUtil`, der Versionsverlauf bleibt dabei erhalten. Die Startseite (`index.md` im Stammordner) kann nur einen neuen Titel erhalten.

## Versionierung

Die Lösung nutzt die normale Versionierung der Dokumentbibliothek – jedes Speichern erzeugt eine Version.

- **Verlauf:** *Versionsverlauf* unter dem Seitentitel oder in der Fusszeile öffnet ein Seitenpanel mit allen Versionen (neueste zuerst).
- **Vergleich:** zwei Versionen wählen (Standard: Vorversion ↔ aktuell). Ansichten:
  - *Nebeneinander* – alte und neue Fassung zeilenweise gegenübergestellt,
  - *Zeilen* – eine Spalte mit + / −,
  - *Formatiert* – gerenderte Seite, geänderte Absätze grün bzw. rot markiert.
  Unveränderte Abschnitte werden zusammengeklappt; geänderte Frontmatter-Felder erscheinen separat.
- **Wiederherstellen:** nur mit Bearbeitungsrecht. SharePoint legt dabei eine neue Version mit dem alten Inhalt an; es geht nichts verloren. Die Notiz «Wiederhergestellt aus Version x» wird automatisch gesetzt.
- **Änderungsnotiz:** Feld neben *Speichern*. Die Spalte `KbChangeNote` wird beim ersten Speichern automatisch angelegt, sofern der Benutzer Spalten anlegen darf. Sonst einmalig durch einen Besitzer anlegen lassen (mehrzeiliger Text, interner Name `KbChangeNote`); ohne Spalte wird ohne Notiz gespeichert.
- Titel und Notiz werden mit `ValidateUpdateListItem` (`bNewDocumentUpdate: true`) auf die eben entstandene Version geschrieben, damit pro Speichern nur eine Version entsteht. Im eigenen Tenant prüfen.

Empfehlung: In den Bibliothekseinstellungen die Anzahl aufbewahrter Versionen bewusst festlegen.

```powershell
# Beispiel: Hauptversionen, max. 100 Versionen behalten
Set-PnPList -Identity "KB-Inhalte" -EnableVersioning $true -MajorVersions 100
```

## Confluence-Import

### Im Webpart (HTML-Export)

1. In Confluence: *Space-Einstellungen › Space exportieren › HTML*.
2. Im Webpart *Confluence-Import* wählen, ZIP und Zielordner angeben, *Analysieren*.
3. Vorschau prüfen (Pfade, Warnungen) und importieren.

Umgewandelt werden Seitenbaum, Überschriften, Tabellen, Code-Makros (mit Sprache), Info/Tipp/Hinweis/Warnung (→ Hinweisboxen), Aufklapp- und Status-Makros, Bilder und Anhänge sowie interne Links (→ relative `.md`-Links). Unbekannte Makros bleiben als Hinweisbox mit Originalinhalt erhalten und werden als Warnung angezeigt. Die Confluence-ID steht im Frontmatter (`confluenceId`).

### Kommandozeile (REST API v2, Confluence Cloud)

```bash
export CONFLUENCE_EMAIL=vorname.name@firma.ch
export CONFLUENCE_TOKEN=…   # API-Token aus id.atlassian.com
npm run import:confluence -- \
  --site https://firma.atlassian.net \
  --space ITOPS \
  --out ./confluence-export \
  --target it-betrieb \
  --asset-base-url /sites/it/KB-Inhalte
```

Das Ergebnis ist ein lokaler Ordnerbaum. Diesen per *Hochladen › Ordner* oder OneDrive-Sync in die Bibliothek übernehmen. `--asset-base-url` (serverrelativer URL der Bibliothek) sorgt für absolute Bild-URLs; ohne die Option werden Bilder relativ verlinkt.

## Entwicklung

Voraussetzungen: Node.js 22 (siehe `.nvmrc`), SPFx 1.24.2 (Heft).

```bash
nvm use
npm install
npm start                 # lokale Workbench
npm run build             # Produktionsbuild + Paket
npm run test:shared       # Tests für Frontmatter, Pfade, Links anpassen, Umbenennen/Verschieben und Confluence
```

Das Paket liegt danach unter `sharepoint/solution/spfx-knowledge-base.sppkg`.

### Struktur

| Pfad | Inhalt |
| --- | --- |
| `src/webparts/knowledgeBase/` | Webpart, React-Komponenten, Texte (`loc/`) |
| `src/webparts/knowledgeBase/services/KbService.ts` | SharePoint-REST: Baum, Lesen/Speichern, Suche, Versionen, Zugriff, Folgen |
| `src/webparts/recentDocs/` | Webpart «Zuletzt geändert» |
| `src/webparts/knowledgeBase/services/pageOps.ts` | Umbenennen, Verschieben, Löschen und Anpassen der Links |
| `src/shared/` | Markdown-Rendering, Frontmatter, Pfade, Links anpassen (`relink.ts`), Versionsvergleich (ohne SPFx-Abhängigkeit) |
| `src/shared/confluence/` | Confluence → Markdown (Webpart und CLI) |
| `src/shared/demoContent.ts` | Beispielinhalte (Quelle für Webpart und `demo-content/`) |
| `tools/confluence-import/` | CLI für die Confluence REST API |
| `tools/demo-content/` | Export der Beispielinhalte als Ordner |
| `tools/loc-strings.js` | Quelle der Texte; im Ordner `loc/` mit `node ../../../../tools/loc-strings.js` erzeugen |
| `demo-content/` | Beispielinhalte als Markdown-Ordner |
| `docs/screenshots/` | Screenshots für dieses README |

## Bereitstellung

Das fertige Paket gibt es unter [Releases](https://github.com/mozilla0/spfx-knowledge-base/releases) – `spfx-knowledge-base.sppkg` herunterladen und in den App-Katalog hochladen. Für ein neues Release unter *Releases › Draft a new release* einen Tag `v<Version>` anlegen und veröffentlichen (Version muss zu `package.json` passen). Eine GitHub Action baut dann das Paket und hängt `spfx-knowledge-base.sppkg` automatisch an.

```bash
gh release create v0.8.0 --title "Wissenswerk v0.8.0" --generate-notes
```

```powershell
Connect-PnPOnline -Url https://<tenant>.sharepoint.com/sites/appcatalog -Interactive
Add-PnPApp -Path ./sharepoint/solution/spfx-knowledge-base.sppkg -Scope Tenant -Publish -Overwrite
```

Danach auf einer Seite das Webpart *Wissenswerk* einfügen und im Eigenschaftenbereich die Bibliothek wählen. Für eine Vollbild-Ansicht eignet sich eine Single-Part-App-Seite. Es sind keine API-Berechtigungen zu genehmigen.

Bearbeiten, Neue Seite, Import sowie Umbenennen, Verschieben und Löschen erscheinen nur für Benutzer, die in der Bibliothek Elemente hinzufügen und bearbeiten dürfen.

## Bekannte Grenzen und nächste Schritte

- Die Navigation nutzt den URL-Hash (`#/kb/…`); pro Seite sollte nur ein Exemplar des Webparts stehen.
- Links werden nur in Markdown-Seiten dieser Wissensdatenbank angepasst, nicht in SharePoint-Seiten, Teams oder E-Mails.
- Noch offen: «Verlinkt von» (Backlinks), Mermaid-Diagramme, Aufräumen nicht mehr verwendeter Uploads, Sortierung über `order` im Frontmatter, Entwürfe über Nebenversionen (veröffentlicht wird erst mit Hauptversion).

## Datenschutz

Wissenswerk speichert keine Daten ausserhalb des eigenen Microsoft-365-Tenants. Alle Inhalte liegen in der gewählten SharePoint-Bibliothek; das Webpart greift nur über die SharePoint-REST-API im Kontext des angemeldeten Benutzers darauf zu. Es gibt keine Telemetrie und keine Verbindungen zu Drittanbietern.

## Lizenz

[MIT](LICENSE) – frei verwendbar, auch kommerziell. Ohne Gewähr.
