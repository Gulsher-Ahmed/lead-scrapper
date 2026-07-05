'use client'

import { useEffect, useRef, useState } from 'react'
import type { LeadAgentUIMessage } from '@/lib/agent'
import { Button } from '@/components/ui/button'
import { ArrowUp, Globe, Loader2, Mail, Radar, Square } from 'lucide-react'
import { cn } from '@/lib/utils'

const SUGGESTIONS = [
  'Find coffee shops in Portland, Oregon and get their emails',
  'Marketing agencies in Manchester, UK',
  'Dentists in Austin, Texas with websites',
  'Restaurants near Brooklyn, New York',
]

type ChatPanelProps = {
  messages: LeadAgentUIMessage[]
  status: 'submitted' | 'streaming' | 'ready' | 'error'
  error: Error | undefined
  onSend: (text: string) => void
  onStop: () => void
}

export function ChatPanel({ messages, status, error, onSend, onStop }: ChatPanelProps) {
  const [input, setInput] = useState('')
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' })
  }, [messages, status])

  const busy = status === 'submitted' || status === 'streaming'

  function submit() {
    const text = input.trim()
    if (!text || busy) return
    onSend(text)
    setInput('')
  }

  return (
    <div className="flex h-full flex-col">
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-4">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col justify-center gap-6">
            <div className="flex flex-col gap-2">
              <h2 className="text-xl font-semibold text-balance">
                Who are you looking for?
              </h2>
              <p className="text-sm leading-relaxed text-muted-foreground text-pretty">
                Describe a business type and a location. I&apos;ll search OpenStreetMap for
                matching businesses, then check their own websites for publicly listed
                contact emails — all with free, open data.
              </p>
            </div>
            <div className="flex flex-col gap-2">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => onSend(s)}
                  className="rounded-lg border border-border bg-card px-3 py-2.5 text-left text-sm text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {messages.map((message) => (
              <Message key={message.id} message={message} />
            ))}
            {status === 'submitted' && (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                Thinking...
              </div>
            )}
            {error && (
              <p className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive text-pretty">
                {error.message || 'Something went wrong. Please try again.'}
              </p>
            )}
          </div>
        )}
      </div>

      <div className="border-t border-border p-4">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            submit()
          }}
          className="flex items-end gap-2 rounded-xl border border-border bg-card p-2 focus-within:border-primary/50"
        >
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (
                e.key === 'Enter' &&
                !e.shiftKey &&
                !(e.nativeEvent.isComposing || e.keyCode === 229)
              ) {
                e.preventDefault()
                submit()
              }
            }}
            rows={1}
            placeholder="e.g. Find bakeries in Chicago and their emails"
            aria-label="Message the lead agent"
            className="max-h-32 min-h-9 flex-1 resize-none bg-transparent px-2 py-1.5 text-sm outline-none placeholder:text-muted-foreground"
          />
          {busy ? (
            <Button
              type="button"
              size="icon"
              variant="secondary"
              onClick={onStop}
              aria-label="Stop generating"
              className="size-9 shrink-0 rounded-lg"
            >
              <Square className="size-3.5" aria-hidden="true" />
            </Button>
          ) : (
            <Button
              type="submit"
              size="icon"
              disabled={!input.trim()}
              aria-label="Send message"
              className="size-9 shrink-0 rounded-lg"
            >
              <ArrowUp className="size-4" aria-hidden="true" />
            </Button>
          )}
        </form>
        <p className="mt-2 text-center text-[11px] leading-relaxed text-muted-foreground">
          Open data from OpenStreetMap. Only publicly listed business emails, robots.txt
          respected.
        </p>
      </div>
    </div>
  )
}

function Message({ message }: { message: LeadAgentUIMessage }) {
  if (message.role === 'user') {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] rounded-xl rounded-br-sm bg-primary px-3.5 py-2.5 text-sm leading-relaxed text-primary-foreground">
          {message.parts.map((part, i) =>
            part.type === 'text' ? <span key={i}>{part.text}</span> : null,
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-2">
      {message.parts.map((part, i) => {
        if (part.type === 'text' && part.text.trim()) {
          return (
            <div
              key={i}
              className="max-w-[95%] whitespace-pre-wrap text-sm leading-relaxed text-foreground"
            >
              {part.text}
            </div>
          )
        }
        if (part.type === 'tool-searchBusinesses') {
          const done = part.state === 'output-available'
          const failed = part.state === 'output-error'
          const location =
            part.state !== 'input-streaming' && part.input
              ? (part.input as { location?: string }).location
              : undefined
          const output = done
            ? (part.output as { totalFound?: number; error?: string })
            : undefined
          return (
            <ToolChip
              key={i}
              icon={<Radar className="size-3.5" aria-hidden="true" />}
              active={!done && !failed}
              label={
                failed || output?.error
                  ? `Search failed${location ? ` for ${location}` : ''}`
                  : done
                    ? `Found ${output?.totalFound ?? 0} businesses${location ? ` in ${location}` : ''}`
                    : `Searching OpenStreetMap${location ? ` for ${location}` : ''}...`
              }
            />
          )
        }
        if (part.type === 'tool-findEmails') {
          const done = part.state === 'output-available'
          const failed = part.state === 'output-error'
          const output = done
            ? (part.output as { scanned?: number; found?: number })
            : undefined
          return (
            <ToolChip
              key={i}
              icon={<Mail className="size-3.5" aria-hidden="true" />}
              active={!done && !failed}
              label={
                failed
                  ? 'Email scan failed'
                  : done
                    ? `Scanned ${output?.scanned ?? 0} websites, found ${output?.found ?? 0} emails`
                    : 'Scanning websites for public emails...'
              }
            />
          )
        }
        return null
      })}
    </div>
  )
}

function ToolChip({
  icon,
  label,
  active,
}: {
  icon: React.ReactNode
  label: string
  active: boolean
}) {
  return (
    <div
      className={cn(
        'flex w-fit items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 text-xs',
        active ? 'text-foreground' : 'text-muted-foreground',
      )}
    >
      {active ? (
        <Loader2 className="size-3.5 animate-spin text-primary" aria-hidden="true" />
      ) : (
        <span className="text-primary">{icon}</span>
      )}
      {label}
    </div>
  )
}
