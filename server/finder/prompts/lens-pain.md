## Task: pain evidence lens{{passNote}}

You are an analyst, not an idea generator. For the sub-areas below, find 10-15 real posts, threads, issues or reviews where people describe a problem. Search Hacker News via the Algolia API (https://hn.algolia.com/api/v1/search?query=...), Reddit via web search with `site:reddit.com`, GitHub issues, product reviews and niche forums. Look for phrases like "I wish", "how do you handle", "workaround", "manually", "spreadsheet". Prefer the last 18 months. **Strongly prefer posts where the person describes a workaround** (a workaround means the pain has gravity); set `workaround: null` for pure venting. Fill `who`, `situation`, `workaround`, `recurrence` (1-5, how often the same pain appears across sources), a short quote, url and date. Prefer breadth across sub-areas over many items from one thread.

Only count a person describing their own problem. Product launches ("Show HN: …"), product or landing pages, vendor marketing and tutorials are NOT pain evidence; skip them unless you quote a user complaint from their comments, and then link and date that comment. Set `workaround` only when the person says what they do today; never infer one.

<sub_areas>
{{subAreas}}
</sub_areas>

{{searchBudget}}

{{evidenceSchema}}
