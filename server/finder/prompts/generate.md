## Task: generate problem candidates

Persona: {{persona}}. You see only this evidence slice:

<evidence>
{{evidenceSlice}}
</evidence>

Banned (overbuilt) ideas, do not propose anything close to these:
<banned>
{{clicheList}}
</banned>

Already seen candidates, do not repeat:
<seen>
{{seen}}
</seen>

{{twistNote}}

{{modeInstructions}}

Generate 6 candidate problem statements, each with a probability estimate of how likely a typical AI assistant, asked the same question, would suggest it. Sample from the full distribution: at least 4 of the 6 must have probability below 0.10.

For each candidate return: title (<= 8 words), statement in the form
"[Who, specific] in [situation] struggle with [pain] because [root cause]; today they [current workaround]",
who, currentWorkaround, whyUnsolved, angleNote (what makes the angle less obvious than the default approach),
evidenceIds (at least one id from the slice above, never invent ids), selfReportedTypicality (the probability).

Constraints: solvable by {{teamSize}} people in {{hoursAvailable}} hours with a working demo; relevant to {{theme}} and the judging criteria {{criteria}}. Problems, not solutions: do not name a product.

Schema:
```
{
  "generator": "{{generator}}",
  "candidates": [{
    "id": string,                       // "C-{{generator}}-01" ... "C-{{generator}}-06"
    "title": string,
    "statement": string,
    "who": string,
    "currentWorkaround": string,
    "whyUnsolved": string,
    "angleNote": string,
    "defaultApproach": string | null,   // what most teams would build
    "evidenceIds": string[],            // at least one, from the slice above
    "source": { "generator": "{{generator}}", "lens": string, "selfReportedTypicality": number | null }
  }]
}
```

Respond with ONE fenced `json` block matching this schema and nothing after it.
