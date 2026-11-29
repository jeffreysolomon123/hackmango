Schema (one object; `lens` is "{{lens}}" for every item):
```
{
  "lens": "{{lens}}",
  "items": [{
    "id": string,                 // "E-{{lens}}-001", "E-{{lens}}-002", ...
    "lens": "{{lens}}",
    "sourceType": "hn" | "reddit" | "github" | "review" | "forum" | "docs" | "news" | "devpost" | "web" | "user",
    "url": string (URL) | null,   // null only for the insider lens
    "title": string,
    "quote": string,              // 25 words or fewer, verbatim or clearly paraphrased
    "date": string | null,
    "summary": string,
    "who": string | null,
    "situation": string | null,
    "workaround": string | null,  // null = just venting
    "recurrence": number | null,  // 1-5
    "verified": null
  }]
}
```

Respond with ONE fenced `json` block matching this schema and nothing after it.
