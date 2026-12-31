```mermaid
graph TD
  A[Seed] --> B{Dry?}

  B -->|yes| C[Shelf]
```

```issues
label: claims
team: TST
```

```dataview
TABLE length, since
FROM #boats
WHERE length > 10
```

```query
tag:#boats
```

```canvas
id: 12
```
