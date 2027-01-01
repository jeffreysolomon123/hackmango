// Deck API: GET /api/deck (draft state + saved deck), POST start / cancel / save.
// The page polls GET while a draft runs; it is one agent call, so no SSE.

import express, { Router } from 'express'
import { z } from 'zod'
import { DeckChatSendRequest, DeckEditMarkRequest } from '../../shared/deck/chat.ts'
import { Deck } from '../../shared/deck/schemas.ts'
import type { DeckChatService } from '../deck/chat.ts'
import type { DeckService } from '../deck/service.ts'
import { HttpError } from '../http.ts'
import type { ProjectState } from '../project/project.ts'

const SaveRequest = z.object({ deck: Deck })

export function deckRoutes(project: ProjectState, deck: DeckService, chat: DeckChatService) {
  const r = Router()
  const root = () => {
    const p = project.get()
    if (!p) throw new HttpError(409, 'no_project', 'Open a project folder first.')
    return p.path
  }

  r.get('/api/deck', async (_req, res) => {
    res.json(await deck.get(root()))
  })

  r.post('/api/deck/start', async (_req, res) => {
    res.json({ state: await deck.start(root()) })
  })

  r.post('/api/deck/cancel', async (_req, res) => {
    res.json({ state: await deck.cancel(root()) })
  })

  r.post('/api/deck/save', async (req, res) => {
    const { deck: body } = SaveRequest.parse(req.body ?? {})
    res.json({ deck: await deck.save(root(), body) })
  })

  // Pictures for slides: the body is the raw image; the answer is the URL to put in an image element.
  r.post('/api/deck/assets', express.raw({ type: 'image/*', limit: '9mb' }), async (req, res) => {
    const data = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0)
    const name = await deck.saveAsset(root(), String(req.headers['content-type'] ?? '').split(';')[0].trim(), data)
    res.status(201).json({ url: `/api/deck/assets/${name}` })
  })

  r.get('/api/deck/assets/:name', async (req, res) => {
    const file = await deck.assetFile(root(), String(req.params.name))
    if (!file) throw new HttpError(404, 'not_found', 'No such picture.')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cache-Control', 'private, max-age=31536000, immutable')
    res.sendFile(file, { dotfiles: 'allow' }) // the path is ours (validated name in .hackmango/), never the request's
  })

  // Deck chat: sending returns at once with status "thinking"; the editor polls GET.
  r.get('/api/deck/chat', async (_req, res) => {
    res.json({ chat: await chat.get(root()) })
  })

  r.post('/api/deck/chat', async (req, res) => {
    const { message, slideId } = DeckChatSendRequest.parse(req.body)
    res.status(202).json({ chat: await chat.send(root(), message, slideId) })
  })

  r.post('/api/deck/chat/retry', async (_req, res) => {
    res.status(202).json({ chat: await chat.retry(root()) })
  })

  r.post('/api/deck/chat/cancel', async (_req, res) => {
    res.json({ chat: await chat.cancel(root()) })
  })

  r.post('/api/deck/chat/clear', async (_req, res) => {
    res.json({ chat: await chat.clear(root()) })
  })

  r.post('/api/deck/chat/mark', async (req, res) => {
    const { editId, applied } = DeckEditMarkRequest.parse(req.body)
    res.json({ chat: await chat.mark(root(), editId, applied) })
  })

  return r
}
