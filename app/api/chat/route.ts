import { createAgentUIStreamResponse } from "ai"
import { leadAgent } from "@/lib/agent"

export const maxDuration = 300

export async function POST(request: Request) {
  const { messages } = await request.json()

  return createAgentUIStreamResponse({
    agent: leadAgent,
    uiMessages: messages,
    onError: (error: unknown) => {
      if (error instanceof Error) return error.message
      if (typeof error === "string") return error
      return "Something went wrong. Please try again."
    },
  })
}
