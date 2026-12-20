---
title: Schreibregeln
tags: [start, markdown]
owner: Team IT
reviewBy: 2027-12-31
---

Seiten werden in **Markdown** geschrieben. Die wichtigsten Elemente:

## Text

*Kursiv*, **fett**, ~~durchgestrichen~~ und `Code im Text`.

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

```powershell
Connect-ExchangeOnline -UserPrincipalName admin@contoso.ch
Get-Mailbox -ResultSize 10 | Select-Object DisplayName, PrimarySmtpAddress
```

```json
{ "title": "Beispiel", "tags": ["demo"] }
```

## Tabellen

| Spalte | Bedeutung |
| --- | --- |
| `title` | Titel der Seite |
| `tags` | Schlagwörter, durch Komma getrennt |
| `owner` | Verantwortliche Person oder Team |
| `reviewBy` | Datum der nächsten Prüfung |
