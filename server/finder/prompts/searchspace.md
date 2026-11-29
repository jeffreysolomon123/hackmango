## Task: map the search space

Inputs: mode {{mode}}, the hackathon context and the user profile below.

Produce {{subAreaCount}} `subAreas`, each `{name, rationale, complaintKeywords[], defaultApproach}`. Prefer specific niches over broad categories ("freelance translators invoicing in 3 currencies" beats "fintech"). `complaintKeywords` are the words people actually use when complaining about this, for searching forums.

{{modeInstructions}}

<context>
{{context}}
</context>

<profile>
{{profile}}
</profile>

Schema:
```
{ "subAreas": [{ "name": string, "rationale": string, "complaintKeywords": string[], "defaultApproach": string | null }] }
```

Respond with ONE fenced `json` block matching this schema and nothing after it.
