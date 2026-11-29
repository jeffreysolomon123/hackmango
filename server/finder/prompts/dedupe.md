## Task: deduplicate candidates

Group candidates that describe essentially the same problem for the same person. For each group keep the best-phrased candidate (unchanged, with its original `id`) and list the ids of the others in `mergedFrom`. Output only the survivors, best first. Keep at most {{cap}} survivors. Do not invent new candidates or ids, and do not change `evidenceIds`.

<candidates>
{{candidates}}
</candidates>

Schema:
```
{ "candidates": [ /* the surviving candidate objects, same shape as the input, with mergedFrom filled */ ] }
```

Respond with ONE fenced `json` block matching this schema and nothing after it.
