---
title: Seiten anlegen
tags: [start]
owner: Team IT
---

## Neue Seite

1. Oben **+ Neue Seite** wählen.
2. Titel eingeben und den Ablageort (Ordner) wählen.
3. Inhalt schreiben, optional eine **Änderungsnotiz** ergänzen und **Speichern**.

## Unterseiten

Eine Seite mit Unterseiten ist ein **Ordner mit einer `index.md`**:

```text
m365/
├── index.md                  ← Seite «M365»
└── exchange-online/
    ├── index.md              ← Seite «Exchange Online»
    └── dynamische-verteilerlisten.md
```

Ordner legst du in der Bibliothek an; die `index.md` darin wird zur Bereichsseite.

## Eigenschaften (Frontmatter)

Am Anfang jeder Datei stehen optionale Eigenschaften:

```yaml
---
title: Dynamische Verteilerlisten
tags: [exchange, verteiler]
owner: Team M365
reviewBy: 2027-06-30
---
```

> [!NOTE]
> Jedes Speichern erzeugt eine neue Version. Über **Versionsverlauf** kannst du Versionen vergleichen und eine ältere wiederherstellen.
