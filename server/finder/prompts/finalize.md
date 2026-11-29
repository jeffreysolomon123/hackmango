## Task: write up the finalists

Given the top-ranked candidates with their evidence, novelty checks and tournament results, produce `Finalist` records for these {{count}} candidates, in this order (they were already picked under a diversity constraint). Mark exactly one `recommended` (normally the first).

`oneLiner` is the problem statement people see first: ONE sentence, at most 15 words. `summary` is the description under it: at most 2 sentences and about 40 words, saying who has the problem and what you would build for them. Pitch both at a technical judge who has not read anything else: precise and concrete, but no jargon, acronyms, or implementation details (no data models, query languages, library names or scoring methods), and not dumbed down either. Every other detail belongs in the other fields. `demoGoldenPath` must be a single concrete flow a judge can watch working in two minutes. Be concrete about `feasibility.hoursNeeded` (the team has {{hoursAvailable}} hours) and flag risks honestly. `topEvidenceIds` must come from the candidate's own evidence. When a sponsor's product is central to the hackathon (see `sponsors` below), name that exact product, not just the company.

{{ownModeNote}}

<finalists>
{{finalists}}
</finalists>

<hackathon>
{{context}}
</hackathon>

Schema:
```
{
  "finalists": [{
    "candidateId": string, "rank": number, "recommended": boolean,
    "oneLiner": string,                  // the problem statement, <= 15 words
    "summary": string,                   // <= 2 sentences, ~40 words, no jargon
    "who": string, "today": string, "whyUnsolved": string,
    "topEvidenceIds": string[],          // up to 3
    "noveltyNote": string, "crowdedness": number,
    "hackathonFit": [{ "criterion": string, "fit": string }],
    "feasibility": { "hoursNeeded": number, "fitsHoursAvailable": boolean, "notes": string },
    "demoGoldenPath": string, "risks": string[], "whyThisRank": string
  }],
  "viability": "real" | "crowded" | "weak" | null,
  "sharpenedStatement": string | null,
  "wedgeAngles": string[]
}
```

Respond with ONE fenced `json` block matching this schema and nothing after it.
