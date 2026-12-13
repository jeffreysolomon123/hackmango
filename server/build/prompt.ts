// The prompt for one build task. Each task is a fresh agent call, so the prompt carries
// everything that call needs: where the brief is, what is already done, the task, the
// user's notes, the working rules and the report format.

import type { Milestone, PlanTask } from '../../shared/blueprint/schemas.ts'

export type TaskPromptInput = {
  productName: string
  /** Path of BLUEPRINT.md, relative to the project folder. */
  briefPath: string
  milestone: Milestone
  task: PlanTask
  /** Finished tasks, in order, with what the agent reported for each. */
  done: { id: string; title: string; summary: string }[]
  notes: string[]
}

const list = (items: string[]) => items.map((s) => `- ${s}`).join('\n')

export function taskPrompt(i: TaskPromptInput): string {
  const t = i.task
  const out: string[] = []

  out.push(
    `You are the coding agent building "${i.productName}", a hackathon project, from a written plan. ` +
      `You work one task at a time. The current directory is the project folder.`,
  )
  out.push(`The full brief is in \`${i.briefPath}\`. Read it first: it has the rules, stack, architecture, data model, file tree and setup steps.`)

  out.push('## Progress so far')
  out.push(
    i.done.length
      ? i.done.map((d) => `- ${d.id} ${d.title}: ${d.summary}`).join('\n')
      : 'No task is finished yet. The folder may be empty or may hold earlier work: look before you write.',
  )

  out.push(`## Your task: ${t.id} · ${t.title}`)
  out.push(`Part of milestone ${i.milestone.id} (${i.milestone.name}): ${i.milestone.goal}`)
  out.push(`<task>\n${t.detail}\n</task>`)
  if (t.files.length) out.push(`Files: ${t.files.map((f) => `\`${f}\``).join(', ')}`)
  if (t.dependsOn.length) out.push(`Depends on: ${t.dependsOn.join(', ')}`)
  out.push(`<done_when>\n${list(t.acceptance)}\n</done_when>`)

  if (i.notes.length) {
    out.push('## Notes from the user')
    out.push(`These came in during the build. Follow them; where they conflict with the brief, the notes win.\n<notes>\n${list(i.notes)}\n</notes>`)
  }

  out.push('## How to work')
  out.push(
    list([
      'Do this task only. Do not start later tasks, and do not build anything the brief marks as cut.',
      'Look at what exists before you write. An earlier attempt at this task may have been stopped part-way: continue it rather than starting over.',
      'Before each group of tool calls, say in one short sentence what you are about to do. The user is watching live.',
      'Check your work by running things: install what the task needs, then run the tests, type check or script that proves each "done when" line.',
      'Never leave a long-running process (dev server, watcher) running in the foreground. Start it in the background, check it, and stop it.',
      'Stay inside the project folder. Do not edit or delete anything under `.hackmango/`. Do not run `git push`, do not install anything globally, do not use sudo, and do not run destructive commands outside build output.',
      'If you cannot finish because of something only the user can fix (a missing API key, an account, a decision), stop and report it as blocked. Do not fake the result.',
    ]),
  )

  out.push('## Final answer')
  out.push(
    'End with ONE fenced `json` block and nothing after it:\n' +
      '```json\n' +
      '{\n' +
      '  "status": "done" | "blocked",\n' +
      '  "summary": "one or two sentences: what works now, or what blocks you",\n' +
      '  "checks": [{ "text": "<each done-when line, word for word>", "pass": true | false, "note": "how you checked it, or why it fails" }]\n' +
      '}\n' +
      '```',
  )

  return out.join('\n\n') + '\n'
}
