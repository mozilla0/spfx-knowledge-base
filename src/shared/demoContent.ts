/**
 * Beispielinhalte für eine leere Wissensdatenbank.
 * Zeigen alle Funktionen: Verschachtelung, Frontmatter, Hinweisboxen, Code, Tabellen,
 * Wiki-Links, relative Links, Bilder und eine Seite mit zwei Versionen.
 *
 * {{ASSETS}} wird beim Anlegen durch den URL des Ordners _assets/demo ersetzt.
 */

export interface IDemoFile {
  path: string;
  content: string;
  /** Optional: zweite Fassung, als neue Version mit Änderungsnotiz gespeichert. */
  update?: { content: string; note: string };
  /** Nicht-Markdown (z. B. SVG). */
  binary?: boolean;
}

const architekturSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 240" font-family="Segoe UI, Noto Sans, sans-serif" font-size="15">
  <rect width="720" height="240" fill="#FAF9F8"/>
  <g fill="#FFFFFF" stroke="#0F6CBD" stroke-width="2">
    <rect x="24" y="80" width="170" height="80" rx="8"/>
    <rect x="275" y="80" width="170" height="80" rx="8"/>
    <rect x="526" y="30" width="170" height="70" rx="8"/>
    <rect x="526" y="140" width="170" height="70" rx="8"/>
  </g>
  <g fill="#242424" text-anchor="middle">
    <text x="109" y="116">Dokument-</text><text x="109" y="136">bibliothek (.md)</text>
    <text x="360" y="116">SPFx-Webpart</text><text x="360" y="136">Wissensdatenbank</text>
    <text x="611" y="62">Leser</text><text x="611" y="82" fill="#616161" font-size="13">Browser, Teams</text>
    <text x="611" y="172">Copilot / Agenten</text><text x="611" y="192" fill="#616161" font-size="13">optional</text>
  </g>
  <g stroke="#616161" stroke-width="2" fill="none" marker-end="url(#a)">
    <path d="M194 120h76"/><path d="M445 110l76-35"/><path d="M445 130l76 35"/>
  </g>
  <defs><marker id="a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0l10 5-10 5z" fill="#616161"/></marker></defs>
</svg>
`;

export const DEMO_FILES: IDemoFile[] = [
  {
    path: 'index.md',
    content: `---
title: Willkommen in der Wissensdatenbank
tags: [start]
owner: Team IT
---

Diese Wissensdatenbank besteht aus **Markdown-Dateien** in einer SharePoint-Dokumentbibliothek. Jeder Ordner ist ein Bereich, jede \`.md\`-Datei eine Seite.

![Aufbau der Lösung]({{ASSETS}}/architektur.svg)

## Bereiche

| Bereich | Inhalt |
| --- | --- |
| [Erste Schritte](erste-schritte/index.md) | So liest und schreibst du hier |
| [M365](m365/index.md) | Anleitungen zu Exchange Online und Teams |
| [Runbooks](runbooks/index.md) | Schritt-für-Schritt-Abläufe bei Störungen |

> [!TIP]
> Oben rechts findest du die Suche. Sie durchsucht den Inhalt aller Seiten über die SharePoint-Suche.

## Neu hier?

Lies zuerst [[Schreibregeln]] und danach [[Seiten anlegen]].
`
  },
  {
    path: 'erste-schritte/index.md',
    content: `---
title: Erste Schritte
tags: [start]
owner: Team IT
---

Hier steht alles, was du zum Lesen und Mitschreiben brauchst.

- [Schreibregeln](schreibregeln.md) – Markdown in zwei Minuten
- [Seiten anlegen](seiten-anlegen.md) – neue Seiten, Ordner und Eigenschaften
`
  },
  {
    path: 'erste-schritte/schreibregeln.md',
    content: `---
title: Schreibregeln
tags: [start, markdown]
owner: Team IT
reviewBy: 2027-12-31
---

Seiten werden in **Markdown** geschrieben. Die wichtigsten Elemente:

## Text

*Kursiv*, **fett**, ~~durchgestrichen~~ und \`Code im Text\`.

## Listen

- Punkt
- Noch ein Punkt
  - Eingerückt

1. Erster Schritt
2. Zweiter Schritt

## Links

- Andere Seite über den Titel: [[Dynamische Verteilerlisten]]
- Andere Seite mit eigenem Text: [[Teams-Richtlinien|Richtlinien für Teams]]
- Relativer Link: [Runbooks](../runbooks/index.md)
- Sprung auf dieser Seite: [zu den Hinweisboxen](#hinweisboxen)
- Externer Link: [Markdown-Referenz](https://www.markdownguide.org/cheat-sheet/)

## Hinweisboxen

> [!NOTE]
> Ein neutraler Hinweis.

> [!TIP]
> Ein Tipp, der Zeit spart.

> [!IMPORTANT]
> Etwas, das man wissen muss.

> [!WARNING]
> Hier ist Vorsicht nötig.

> [!CAUTION]
> Diese Aktion kann Schaden anrichten.

## Code

\`\`\`powershell
Connect-ExchangeOnline -UserPrincipalName admin@contoso.ch
Get-Mailbox -ResultSize 10 | Select-Object DisplayName, PrimarySmtpAddress
\`\`\`

\`\`\`json
{ "title": "Beispiel", "tags": ["demo"] }
\`\`\`

## Tabellen

| Spalte | Bedeutung |
| --- | --- |
| \`title\` | Titel der Seite |
| \`tags\` | Schlagwörter, durch Komma getrennt |
| \`owner\` | Verantwortliche Person oder Team |
| \`reviewBy\` | Datum der nächsten Prüfung |
`
  },
  {
    path: 'erste-schritte/seiten-anlegen.md',
    content: `---
title: Seiten anlegen
tags: [start]
owner: Team IT
---

## Neue Seite

1. Oben **+ Neue Seite** wählen.
2. Titel eingeben und den Ablageort (Ordner) wählen.
3. Inhalt schreiben, optional eine **Änderungsnotiz** ergänzen und **Speichern**.

## Unterseiten

Eine Seite mit Unterseiten ist ein **Ordner mit einer \`index.md\`**:

\`\`\`text
m365/
├── index.md                  ← Seite «M365»
└── exchange-online/
    ├── index.md              ← Seite «Exchange Online»
    └── dynamische-verteilerlisten.md
\`\`\`

Ordner legst du in der Bibliothek an; die \`index.md\` darin wird zur Bereichsseite.

## Eigenschaften (Frontmatter)

Am Anfang jeder Datei stehen optionale Eigenschaften:

\`\`\`yaml
---
title: Dynamische Verteilerlisten
tags: [exchange, verteiler]
owner: Team M365
reviewBy: 2027-06-30
---
\`\`\`

> [!NOTE]
> Jedes Speichern erzeugt eine neue Version. Über **Versionsverlauf** kannst du Versionen vergleichen und eine ältere wiederherstellen.
`
  },
  {
    path: 'm365/index.md',
    content: `---
title: M365
tags: [m365]
owner: Team M365
---

Anleitungen und Standards rund um Microsoft 365.

- [Exchange Online](exchange-online/index.md)
- [[Teams-Richtlinien]]
`
  },
  {
    path: 'm365/exchange-online/index.md',
    content: `---
title: Exchange Online
tags: [exchange]
owner: Team M365
---

Postfächer, Verteilerlisten und Mailfluss.
`
  },
  {
    path: 'm365/exchange-online/dynamische-verteilerlisten.md',
    content: `---
title: Dynamische Verteilerlisten
tags: [exchange, verteiler]
owner: Team M365
reviewBy: 2026-12-31
---

Dynamische Verteilerlisten berechnen ihre Mitglieder bei jedem Versand aus Attributen im Verzeichnis.

## Wann verwenden

- Empfängerkreis folgt Attributen
- Keine manuelle Pflege gewünscht

## Einrichtung

\`\`\`powershell
New-DynamicDistributionGroup -Name "IT-Alle" \`
  -RecipientFilter "(Department -eq 'IT')"
\`\`\`

Mitglieder prüfen: siehe Exchange Admin Center.
`,
    update: {
      note: 'Filter-Beispiel ergänzt, Prüfdatum verlängert',
      content: `---
title: Dynamische Verteilerlisten
tags: [exchange, verteiler, powershell]
owner: Team M365
reviewBy: 2027-06-30
---

Dynamische Verteilerlisten berechnen ihre Mitglieder bei jedem Versand aus Attributen im Verzeichnis. Sie eignen sich für Gruppen, die sich häufig ändern.

## Wann verwenden

- Empfängerkreis folgt klaren Attributen (Abteilung, Standort)
- Keine manuelle Pflege gewünscht
- Kein Einsatz als Sicherheitsgruppe nötig

> [!NOTE]
> In Outlook sind dynamische Listen im Adressbuch nicht aufklappbar.

## Einrichtung

\`\`\`powershell
New-DynamicDistributionGroup -Name "IT-Alle" \`
  -RecipientFilter "(Department -eq 'IT')"
\`\`\`

## Filter testen

\`\`\`powershell
$group = Get-DynamicDistributionGroup "IT-Alle"
Get-Recipient -RecipientPreviewFilter $group.RecipientFilter | Select-Object DisplayName
\`\`\`

| Attribut | Beispiel |
| --- | --- |
| Department | IT |
| Office | Standort Nord |
`
    }
  },
  {
    path: 'm365/exchange-online/postfachberechtigungen.md',
    content: `---
title: Postfachberechtigungen
tags: [exchange, berechtigungen]
owner: Team M365
---

| Berechtigung | Wirkung | Befehl |
| --- | --- | --- |
| Vollzugriff | Postfach öffnen und lesen | \`Add-MailboxPermission\` |
| Senden als | Als Postfach senden | \`Add-RecipientPermission\` |
| Senden im Auftrag | «im Auftrag von» | \`Set-Mailbox -GrantSendOnBehalfTo\` |

\`\`\`powershell
Add-MailboxPermission -Identity info@contoso.ch -User anna@contoso.ch -AccessRights FullAccess -AutoMapping $true
\`\`\`

> [!WARNING]
> Vollzugriff gibt Einsicht in **alle** Mails des Postfachs. Nur nach Freigabe durch den Postfachbesitzer vergeben.
`
  },
  {
    path: 'm365/teams/teams-richtlinien.md',
    content: `---
title: Teams-Richtlinien
tags: [teams, richtlinien]
owner: Team M365
---

## Namensgebung

Teams heissen \`<Bereich>-<Thema>\`, zum Beispiel \`IT-Betrieb\` oder \`HR-Rekrutierung\`.

## Gäste

> [!IMPORTANT]
> Gäste nur in Teams mit der Vertraulichkeitsbezeichnung **Intern – mit Gästen** einladen.

## Aufbewahrung

Chats und Kanalnachrichten werden gemäss Aufbewahrungsrichtlinie gespeichert. Zugriff auf geteilte Postfächer: siehe [[Postfachberechtigungen]].
`
  },
  {
    path: 'runbooks/index.md',
    content: `---
title: Runbooks
tags: [runbook]
owner: Team Betrieb
---

Abläufe für wiederkehrende Aufgaben und Störungen. Jedes Runbook folgt demselben Aufbau: **Auslöser**, **Prüfen**, **Beheben**, **Abschliessen**.
`
  },
  {
    path: 'runbooks/stoerung-e-mail-zustellung.md',
    content: `---
title: Störung E-Mail-Zustellung
tags: [runbook, exchange, stoerung]
owner: Team Betrieb
---

## Auslöser

Benutzer melden, dass Mails nicht ankommen oder mit einer Unzustellbarkeitsmeldung zurückkommen.

## Prüfen

1. Status im Microsoft 365 Admin Center unter *Dienststatus* ansehen.
2. Nachrichtenablaufverfolgung:

   \`\`\`powershell
   Get-MessageTraceV2 -SenderAddress anna@contoso.ch -StartDate (Get-Date).AddHours(-6) -EndDate (Get-Date)
   \`\`\`

3. Bei Verteilerlisten: Einstellungen für externe Absender prüfen, siehe [[Dynamische Verteilerlisten]].

## Beheben

> [!CAUTION]
> Mailflussregeln nie direkt in der Produktion ändern, ohne die Änderung im Change-Board einzutragen.

## Abschliessen

- Ticket mit Ursache und Massnahme dokumentieren
- Falls neu: Erkenntnis hier im Runbook ergänzen
`
  },
  {
    path: 'runbooks/zertifikat-erneuern.md',
    content: `---
title: Zertifikat erneuern
tags: [runbook, zertifikat]
owner: Team Betrieb
reviewBy: 2027-03-31
---

## Auslöser

Ein App-Zertifikat läuft in weniger als 30 Tagen ab.

## Beheben

\`\`\`bash
openssl req -x509 -newkey rsa:3072 -sha256 -days 365 -nodes \\
  -keyout app.key -out app.crt -subj "/CN=app-kb"
\`\`\`

1. Zertifikat in der App-Registrierung hochladen.
2. Neuen Fingerabdruck in der Konfiguration eintragen.
3. Altes Zertifikat nach erfolgreichem Test entfernen.

> [!TIP]
> Ablaufdaten aller App-Registrierungen lassen sich mit Microsoft Graph abfragen und überwachen.
`
  },
  {
    path: '_assets/demo/architektur.svg',
    content: architekturSvg,
    binary: true
  }
];

export function demoContent(file: IDemoFile, assetsUrl: string): string {
  return file.content.replace(/\{\{ASSETS\}\}/g, assetsUrl);
}

export function demoUpdateContent(file: IDemoFile, assetsUrl: string): string | undefined {
  return file.update ? file.update.content.replace(/\{\{ASSETS\}\}/g, assetsUrl) : undefined;
}
