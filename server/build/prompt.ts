// The prompts for one build task and for one change the user asks for. Each is a fresh agent call, so the prompt carries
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
  /** Changes already made because the user asked: later work must keep them. */
  changes: string[]
  platform: NodeJS.Platform
}

const list = (items: string[]) => items.map((s) => `- ${s}`).join('\n')

/** Working rules for every call that may write to the project. */
const RULES = [
  'After that, before each group of tool calls, say in one short sentence what you are about to do. The user is watching live.',
  'Never leave a long-running process (dev server, watcher) running in the foreground. Start it in the background, check it, and stop it.',
  'Stay inside the project folder. Do not edit or delete anything under `.hackmango/`. Do not run `git push`, do not install anything globally, do not use sudo, and do not run destructive commands outside build output.',
  'If you cannot finish because of something only the user can fix (a missing API key, an account, a decision), stop and report it as blocked. Do not fake the result.',
  'A check that needs a person or a real device (scanning with a phone, printing, judging the look) does not block you. If the work itself is finished, report it as done, mark that check as not passed, and say in its note what the user should try. They see it when they review the milestone.',
]

const finalAnswer = (platform: NodeJS.Platform, checks: string) =>
  '## Final answer\n\n' +
    'End with ONE fenced `json` block and nothing after it:\n' +
      '```json\n' +
      '{\n' +
      '  "status": "done" | "blocked",\n' +
      '  "summary": "one or two sentences: what works now, or what blocks you",\n' +
      '  "userSummary": "one sentence for someone who does not code: what the product can do now that it could not before",\n' +
      '  "tryIt": { "command": "npm run dev", "url": "http://localhost:3000/", "steps": ["Press the red button: the counter goes up"] } | null,\n' +
      `  "checks": [{ "text": "${checks}", "pass": true | false, "note": "how you checked it, or why it fails" }]\n` +
      '}\n' +
      '```\n\n' +
      `\`tryIt\` is how the user tries the product as it is now. \`command\` is ONE command, typed in the project folder and run with ${platform === 'win32' ? 'cmd.exe on Windows' : 'sh'}, that starts the app and keeps it running, with no extra setup or keys; ` +
      '`url` is the localhost page to open first; use null for either if there is none. `steps` are 1-4 short things to do and what they should see. ' +
      'Only give what you ran and saw work. Use null for `tryIt` if there is nothing to try yet.'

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

  if (i.changes.length) {
    out.push('## Changes the user already had made')
    out.push(`These are in the project. Keep them; where they conflict with the brief, they win.\n<changes>\n${list(i.changes)}\n</changes>`)
  }

  if (i.notes.length) {
    out.push('## Notes from the user')
    out.push(`These came in during the build. Follow them; where they conflict with the brief, the notes win.\n<notes>\n${list(i.notes)}\n</notes>`)
  }

  out.push('## How to work')
  out.push(
    list([
      'Do this task only. Do not start later tasks, and do not build anything the brief marks as cut.',
      'Look at what exists before you write. An earlier attempt at this task may have been stopped part-way: continue it rather than starting over.',
      'Begin with one or two sentences for the user, before any tool call: what this task adds to the product and why it matters to the people who will use it. Plain words, no file names, libraries or code terms.',
      'Check your work by running things: install what the task needs, then run the tests, type check or script that proves each "done when" line.',
      ...RULES,
    ]),
  )

  out.push(finalAnswer(i.platform, '<each done-when line, word for word>'))

  return out.join('\n\n') + '\n'
}

export type ChangePromptInput = Pick<TaskPromptInput, 'productName' | 'briefPath' | 'done' | 'changes' | 'platform'> & {
  change: string
  /** Planned tasks not finished yet. */
  later: { id: string; title: string }[]
}

/** One change or fix the user asked for, made on its own between tasks or after the build. */
export function changePrompt(i: ChangePromptInput): string {
  const out: string[] = []
  out.push(`You are the coding agent for "${i.productName}", a hackathon project built from a written plan. The current directory is the project folder. The user has been trying it and wants something changed.`)
  out.push(`## The change\n<change>\n${i.change}\n</change>`)
  out.push(`The full brief is in \`${i.briefPath}\`, for background. Where the change conflicts with it, the change wins.`)
  out.push('## Built so far')
  out.push(i.done.map((d) => `- ${d.id} ${d.title}: ${d.summary}`).join('\n') || 'No planned task is finished yet.')
  if (i.changes.length) out.push(`## Earlier changes the user asked for (keep them)\n${list(i.changes)}`)
  if (i.later.length) out.push(`## Planned for later (do not start these unless the change asks for it)\n${list(i.later.map((t) => `${t.id} ${t.title}`))}`)
  out.push('## How to work')
  out.push(
    list([
      'Make this change and nothing else. Keep everything that works now working.',
      'If it reports a problem, reproduce it and find the cause before you fix it. An earlier attempt may have been stopped part-way: look at what exists first.',
      'If it turns out to be a question, change nothing and answer it in `userSummary`.',
      'Begin with one or two sentences for the user, before any tool call: what you are going to change. Plain words, no file names, libraries or code terms.',
      'Check your work by running things: the existing tests, and the changed part itself.',
      ...RULES,
    ]),
  )
  out.push(finalAnswer(i.platform, '<what you checked, in plain words>'))
  return out.join('\n\n') + '\n'
}
