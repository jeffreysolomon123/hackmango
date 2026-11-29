## Task: the strategy for this hackathon project

The team has chosen the problem below. Decide HOW they win with it. Be decisive: rank, cut, commit. The team has {{hoursAvailable}} hours and {{teamSize}} people; skills: {{skills}}.

- `productName`: short, plain, pronounceable. No "AI" suffix, no puns that need explaining.
- `pitch`: ONE sentence (at most 20 words) a judge could repeat to another judge.
- `coreInsight`: why this angle works where the default approach most teams take does not. Use the novelty check.
- `targetUser`: the specific person and the exact moment they reach for it.
- `judgingPlan`: one entry per judging criterion (use the real criteria and weights below; if there are none, use: impact, technical depth, creativity, presentation, with weight null). `howWeScore` names the concrete thing in the demo that earns the points.
- `features`: 6-10 features, each `must`, `should` or `cut`, with honest `hours` estimates. Must-haves together must fit in about 60% of {{hoursAvailable}} hours, leaving room for integration, polish and the pitch. Cut things that do not show up in the demo. Every must-have is something a judge can see.
- `risks`: 3-6 real risks (API limits, data access, demo fragility, scope), each with a concrete mitigation.
- `sponsorUse`: only sponsors whose technology genuinely fits; empty if none. Name the exact product.

You may use WebSearch / WebFetch to check what a sponsor API or key library can actually do, but keep it short: at most 4 lookups.

<problem>
{{problem}}
</problem>

<evidence>
{{evidence}}
</evidence>

<novelty>
{{novelty}}
</novelty>

<hackathon>
{{hackathon}}
</hackathon>

Schema:
```
{
  "productName": string,
  "pitch": string,
  "coreInsight": string,
  "targetUser": { "who": string, "moment": string },
  "winningAngle": string,
  "judgingPlan": [{ "criterion": string, "weight": number | null, "howWeScore": string }],
  "features": [{ "name": string, "why": string, "priority": "must" | "should" | "cut", "hours": number }],
  "risks": [{ "risk": string, "severity": "low" | "medium" | "high", "mitigation": string }],
  "sponsorUse": [{ "sponsor": string, "how": string }]
}
```

Respond with ONE fenced `json` block matching this schema and nothing after it.
