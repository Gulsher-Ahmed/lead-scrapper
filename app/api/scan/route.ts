import { scanWebsite } from "@/lib/leads"

export const maxDuration = 300

const MAX_TARGETS = 100
const CONCURRENCY = 6

type Target = { id: string; website: string }

// Bulk website scan: crawls every target's own public website (robots.txt
// respected) and streams NDJSON results as each site finishes. No LLM involved,
// so this is fast and costs nothing.
export async function POST(req: Request) {
  const body = (await req.json()) as { targets?: Target[] }
  const targets = (body.targets ?? [])
    .filter((t) => typeof t.id === "string" && typeof t.website === "string")
    .slice(0, MAX_TARGETS)

  if (!targets.length) {
    return Response.json({ error: "No targets provided" }, { status: 400 })
  }

  const encoder = new TextEncoder()
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let index = 0
      async function worker() {
        while (index < targets.length) {
          const target = targets[index++]
          try {
            const result = await scanWebsite(target.id, target.website)
            controller.enqueue(encoder.encode(JSON.stringify(result) + "\n"))
          } catch {
            controller.enqueue(
              encoder.encode(JSON.stringify({ id: target.id, status: "unreachable" }) + "\n"),
            )
          }
        }
      }
      await Promise.all(
        Array.from({ length: Math.min(CONCURRENCY, targets.length) }, () => worker()),
      )
      controller.close()
    },
  })

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
    },
  })
}
