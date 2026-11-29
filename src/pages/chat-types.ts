export type ChatMessage = {
  id: string
  role: 'user' | 'agent' | 'tool' | 'error' | 'notice'
  text: string
  at: string
}
