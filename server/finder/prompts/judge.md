## Task: judge pairs

You are {{persona}}. Below are {{pairCount}} pairs of problem candidates. For each pair decide which is the stronger hackathon project foundation for {{hackathonName}}. Judge each pair independently.
Score using: evidence strength, pain intensity (a described workaround is stronger than a complaint), novelty (use the crowdedness data), fit with judging criteria {{criteria}}, feasibility in {{hoursAvailable}} hours, demo-ability.
Rules: you must cite evidenceIds for your decision; do not reward polish or confident wording; a saturated idea cannot win on novelty. If equal, say "tie".

<pairs>
{{pairs}}
</pairs>

Schema:
```
{ "judgments": [{ "pairId": string, "winner": "A" | "B" | "tie", "confidence": number, "reasons": string[], "citedEvidenceIds": string[] }] }
```

Respond with ONE fenced `json` block matching this schema and nothing after it.
