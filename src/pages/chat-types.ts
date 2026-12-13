export type ChatMessage = {
  id: string
  role: 'user' | 'agent' | 'tool' | 'error' | 'notice'
  text: string
  at: string
  /** A hackathon-details card in this reply was saved to Details. */
  hackathonSaved?: boolean
}
