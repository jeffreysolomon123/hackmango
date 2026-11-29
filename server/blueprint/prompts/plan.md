## Task: the build plan a coding agent will follow

The strategy below is locked. Turn it into a build plan precise enough that a coding agent (Claude Code or Codex) can implement it task by task in an empty project folder, without asking questions. The team has {{hoursAvailable}} hours and {{teamSize}} people; skills: {{skills}}.

- `stack`: the simplest stack that ships the must-haves in time and that the team knows (prefer their skills). One entry per layer you need. Use a sponsor's product where the strategy says so and set `sponsor`. `purpose` says what it does in this product in 2-5 plain words ("user interface", "stores requests", "matches people"); `why` is the reason for the choice. Only name libraries and APIs that really exist.
- `architecture`: a diagram of the system, in the format below (template "system"). 4-10 nodes, every node linked to something, ids in lowercase-kebab-case, titles at most 24 characters, subtitles at most 48, link labels at most 18, no emoji. Use groups such as "Client", "Server", "Data". Mark the node that makes the demo special with `highlight`. Icons: "lucide:<name>" (e.g. lucide:server, lucide:database, lucide:bot, lucide:smartphone) or "brand:<simple-icons slug>" (e.g. brand:react, brand:nodedotjs, brand:postgresql); leave `icon` out if unsure.
- `dataModel`: the entities the app stores, with their key fields. Empty if it stores nothing.
- `milestones`: 3-6 milestones in build order. Milestone 1 is a walking skeleton that runs end to end with fake data. Every milestone ends with something you can demo (`demoable`). The last milestone is demo hardening: seed data, the golden path rehearsed, fallbacks for anything live.
- Each task: ids T1, T2… unique across the whole plan; `detail` says exactly what to build (routes, components, functions, prompts); `files` are paths it creates or changes, consistent with `fileTree`; `acceptance` are checks a person or a test can run; `hours` honest; `dependsOn` lists earlier task ids. Total hours of all tasks must fit in {{hoursAvailable}} hours of work for {{teamSize}} people. Only must-have and should-have features get tasks; cut features get none.
- `fileTree`: the project's files and folders, one path per entry, folders ending in "/".
- `setup`: the exact commands and steps to get a dev environment running (install, env vars by NAME only, never values).
- `agentRules`: 5-10 rules for the coding agent: conventions, what not to do (e.g. never commit secrets, keep the demo path working after every task, do not add features outside the plan).
- `openQuestions`: anything the team must decide or check before or during the build.

<strategy>
{{strategy}}
</strategy>

<problem>
{{problem}}
</problem>

<hackathon>
{{hackathon}}
</hackathon>

Schema:
```
{
  "stack": [{ "layer": "frontend" | "backend" | "data" | "ai" | "infra" | "other", "choice": string, "purpose": string, "why": string, "sponsor": string | null }],
  "architecture": {
    "version": 1, "template": "system", "title": string, "subtitle": string,
    "groups": [{ "id": string, "label": string }],
    "nodes": [{ "id": string, "kind": "service" | "datastore" | "external" | "user" | "queue", "icon": string, "title": string, "subtitle": string, "group": string }],
    "links": [{ "from": string, "to": string, "label": string, "style": "solid" | "dashed" }],
    "highlight": string
  },
  "dataModel": [{ "entity": string, "fields": string[], "notes": string | null }],
  "milestones": [{
    "id": "M1", "name": string, "goal": string, "demoable": string,
    "tasks": [{ "id": "T1", "title": string, "detail": string, "files": string[], "acceptance": string[], "hours": number, "dependsOn": string[] }]
  }],
  "fileTree": string[],
  "setup": string[],
  "agentRules": string[],
  "openQuestions": string[]
}
```

Respond with ONE fenced `json` block matching this schema and nothing after it.
