## Task: novelty and crowdedness check

For this candidate, search Devpost, GitHub, Product Hunt and the web for existing solutions and past hackathon projects addressing the same problem for the same user. List up to 6 `similar` items with real urls and what they do differently. Rate `crowdedness` 1-5 (1 empty, 5 saturated) from what you found, not from intuition. Write `gapNote`: what is genuinely still unaddressed. If crowdedness >= 4, propose 2-3 `sharperAngles` that would differentiate.

<candidate>
{{candidate}}
</candidate>

Schema:
```
{
  "candidateId": "{{candidateId}}",
  "similar": [{ "url": string (URL), "name": string, "similarity": number, "whatTheyDoDifferently": string }],
  "crowdedness": number,          // 1-5
  "gapNote": string,
  "sharperAngles": string[]       // only if crowdedness >= 4
}
```

Respond with ONE fenced `json` block matching this schema and nothing after it.
