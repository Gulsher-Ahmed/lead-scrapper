'use client'

import { useEffect, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Separator } from '@/components/ui/separator'
import { Textarea } from '@/components/ui/textarea'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Globe,
  Mail,
  MessageSquare,
  Phone,
  Plus,
  Tag,
  X,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { LeadScoring } from '@/components/lead-scoring'
import type { SavedLead, Activity } from '@/components/lead-manager'

type Props = {
  lead: SavedLead
  activities: Activity[]
  onUpdate: (updates: Partial<SavedLead>) => void
  onClose: () => void
  onStageChange: (stage: string) => void
}

export function LeadDetailPanel({ lead, activities, onUpdate, onClose, onStageChange }: Props) {
  const [newTag, setNewTag] = useState('')
  const [notes, setNotes] = useState(lead.notes ?? '')
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    setNotes(lead.notes ?? '')
  }, [lead.notes, lead.id])

  function handleCopyEmail() {
    if (lead.email) {
      navigator.clipboard.writeText(lead.email)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
  }

  function handleAddTag() {
    const tag = newTag.trim().toLowerCase()
    if (tag && !lead.tags.includes(tag)) {
      onUpdate({ tags: [...lead.tags, tag] })
      setNewTag('')
    }
  }

  function handleRemoveTag(tag: string) {
    onUpdate({ tags: lead.tags.filter((t) => t !== tag) })
  }

  function handleNotesBlur() {
    if (notes !== (lead.notes ?? '')) {
      onUpdate({ notes })
    }
  }

  const socials = lead.socials ?? {}
  const socialEntries = Object.entries(socials).filter(([, v]) => v) as [string, string][]

  return (
    <div className="w-full max-w-md border-l border-border bg-background flex flex-col shrink-0">
      {/* Header */}
      <div className="flex items-start justify-between p-4 border-b border-border">
        <div className="flex-1 min-w-0">
          <h2 className="text-base font-semibold truncate">{lead.name}</h2>
          <p className="text-xs text-muted-foreground mt-0.5">{lead.category}</p>
          {lead.address && (
            <p className="text-xs text-muted-foreground/70 mt-0.5 truncate">{lead.address}</p>
          )}
        </div>
        <div className="flex items-center gap-2 ml-3">
          <Select value={lead.stage} onValueChange={(v) => { if (v) onStageChange(v) }}>
            <SelectTrigger className="w-[120px] h-8 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="new">New</SelectItem>
              <SelectItem value="contacted">Contacted</SelectItem>
              <SelectItem value="qualified">Qualified</SelectItem>
              <SelectItem value="won">Won</SelectItem>
              <SelectItem value="lost">Lost</SelectItem>
            </SelectContent>
          </Select>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-muted-foreground hover:text-foreground hover:bg-secondary"
          >
            <X className="size-4" />
          </button>
        </div>
      </div>

      {/* Content */}
      <ScrollArea className="flex-1">
        <div className="p-4 space-y-5">
          {/* Contact */}
          <section>
            <SectionTitle>Contact</SectionTitle>
            <div className="space-y-2">
              {lead.email ? (
                <div className="flex items-center justify-between rounded-md bg-secondary/50 px-2.5 py-1.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <Mail className="size-3.5 text-green-400 shrink-0" />
                    <span className="text-sm truncate">{lead.email}</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyEmail}
                    className="rounded p-1 text-muted-foreground hover:text-foreground"
                  >
                    {copied ? <CheckCircle2 className="size-3 text-green-400" /> : <Copy className="size-3" />}
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2 rounded-md bg-secondary/50 px-2.5 py-1.5">
                  <Mail className="size-3.5 text-muted-foreground/50" />
                  <span className="text-sm text-muted-foreground/50">No email found</span>
                </div>
              )}

              {lead.phone && (
                <div className="flex items-center gap-2 rounded-md bg-secondary/50 px-2.5 py-1.5">
                  <Phone className="size-3.5 text-muted-foreground" />
                  <span className="text-sm">{lead.phone}</span>
                </div>
              )}

              {lead.website && (
                <div className="flex items-center justify-between rounded-md bg-secondary/50 px-2.5 py-1.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <Globe className="size-3.5 text-muted-foreground shrink-0" />
                    <span className="text-sm truncate">{hostnameOf(lead.website)}</span>
                  </div>
                  <a href={lead.website} target="_blank" rel="noopener noreferrer" className="rounded p-1 text-muted-foreground hover:text-foreground">
                    <ExternalLink className="size-3" />
                  </a>
                </div>
              )}

              {socialEntries.length > 0 && (
                <div className="flex items-center gap-1.5 pt-1">
                  {socialEntries.map(([platform, url]) => (
                    <a
                      key={platform}
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded border border-border px-1.5 py-0.5 text-[10px] font-bold uppercase text-muted-foreground hover:text-foreground hover:border-primary/40"
                    >
                      {platform === 'linkedin' ? 'in' : platform === 'instagram' ? 'ig' : platform === 'twitter' ? 'X' : platform.charAt(0)}
                    </a>
                  ))}
                </div>
              )}

              {lead.allEmails && lead.allEmails.length > 1 && (
                <div className="pt-1">
                  <span className="text-[10px] uppercase tracking-wide text-muted-foreground">Other emails</span>
                  <div className="flex flex-wrap gap-1 mt-1">
                    {lead.allEmails.slice(1, 5).map((email) => (
                      <span key={email} className="text-[11px] font-mono text-muted-foreground bg-secondary rounded px-1.5 py-0.5">
                        {email}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </section>

          <Separator />

          {/* Score */}
          <section>
            <LeadScoring lead={lead} scoreOverride={lead.scoreOverride} />
          </section>

          <Separator />

          {/* Tags */}
          <section>
            <SectionTitle>Tags</SectionTitle>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {lead.tags.map((tag) => (
                <Badge key={tag} variant="secondary" className="text-xs gap-1 pr-1">
                  {tag}
                  <button
                    type="button"
                    onClick={() => handleRemoveTag(tag)}
                    className="ml-0.5 rounded-full hover:bg-secondary p-0.5"
                  >
                    <X className="size-2.5" />
                  </button>
                </Badge>
              ))}
              {lead.tags.length === 0 && (
                <span className="text-xs text-muted-foreground/50">No tags</span>
              )}
            </div>
            <div className="flex gap-1.5">
              <Input
                placeholder="Add tag..."
                value={newTag}
                onChange={(e) => setNewTag(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') { e.preventDefault(); handleAddTag() }
                }}
                className="h-7 text-xs"
              />
              <Button variant="outline" size="sm" onClick={handleAddTag} disabled={!newTag.trim()} className="h-7">
                <Plus className="size-3" />
              </Button>
            </div>
          </section>

          <Separator />

          {/* Notes */}
          <section>
            <SectionTitle>Notes</SectionTitle>
            <Textarea
              placeholder="Add notes about this lead..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              onBlur={handleNotesBlur}
              className="min-h-[80px] text-sm resize-none"
            />
            <p className="text-[10px] text-muted-foreground/50 mt-1">Auto-saves on blur</p>
          </section>

          <Separator />

          {/* Activity Timeline */}
          <section>
            <SectionTitle>Activity</SectionTitle>
            <div className="space-y-0">
              {activities.length === 0 ? (
                <p className="text-xs text-muted-foreground/50 py-2">No activity yet</p>
              ) : (
                activities.map((activity, index) => (
                  <div key={activity.id} className="flex gap-2.5 pb-3 relative">
                    {index < activities.length - 1 && (
                      <div className="absolute left-[9px] top-5 bottom-0 w-px bg-border" />
                    )}
                    <div className="shrink-0 size-[18px] rounded-full bg-secondary flex items-center justify-center text-muted-foreground mt-0.5">
                      <ActivityIcon type={activity.type} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs leading-relaxed">{activity.message}</p>
                      <p className="text-[10px] text-muted-foreground/60 mt-0.5">
                        {formatTime(activity.createdAt)}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      </ScrollArea>
    </div>
  )
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2.5">
      {children}
    </h3>
  )
}

function ActivityIcon({ type }: { type: string }) {
  switch (type) {
    case 'stage_changed': return <ArrowRight className="size-3" />
    case 'note': return <MessageSquare className="size-3" />
    case 'tagged': return <Tag className="size-3" />
    case 'created': return <CheckCircle2 className="size-3" />
    default: return <Clock className="size-3" />
  }
}

function formatTime(ts: string): string {
  const date = new Date(ts)
  const now = new Date()
  const diffMs = now.getTime() - date.getTime()
  const diffMins = Math.floor(diffMs / 60000)
  const diffHours = Math.floor(diffMins / 60)
  const diffDays = Math.floor(diffHours / 24)
  if (diffMins < 1) return 'just now'
  if (diffMins < 60) return `${diffMins}m ago`
  if (diffHours < 24) return `${diffHours}h ago`
  if (diffDays < 7) return `${diffDays}d ago`
  return date.toLocaleDateString()
}

function hostnameOf(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, '') } catch { return url }
}
