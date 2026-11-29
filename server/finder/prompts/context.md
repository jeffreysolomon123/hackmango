## Task: extract the hackathon context

Fetch {{url}} (and its rules, details or resources subpages if they exist) or use the pasted text below. Extract the hackathon context into the `HackathonContext` schema. List anything you could not find in `missingFields` and set `confidence` honestly. Do not guess judging weights; use null.

<pasted_text>
{{pastedText}}
</pasted_text>

Schema:
```
{
  "name": string,
  "platform": string | null,            // devpost, devfolio, other
  "url": string (URL) | null,
  "deadline": string | null,            // ISO 8601 if known
  "theme": string | null,
  "providedProblemStatements": [{ "id": string, "title": string, "text": string }],
  "judgingCriteria": [{ "name": string, "weight": number | null, "description": string | null }],
  "sponsors": [{ "name": string, "tech": string[], "prizeTrack": string | null }],
  "submissionRequirements": string[],
  "prizes": [{ "name": string, "value": string | null, "sponsor": string | null }],   // value as written, e.g. "$2,500" or "Keyboard"
  "teamLimits": string | null,
  "missingFields": string[],
  "confidence": number                  // 0 to 1
}
```

Respond with ONE fenced `json` block matching this schema and nothing after it.
