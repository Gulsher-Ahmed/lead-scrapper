'use client'

import { useMemo } from 'react'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import { ChevronLeft, ChevronRight, Mail, MailX, Star, Tag } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { SavedLead } from '@/components/lead-manager'

type Stage = 'new' | 'contacted' | 'qualified' | 'won' | 'lost'

const STAGES: { key: Stage; label: string; color: string; borderColor: string }[] = [
  { key: 'new', label: 'New', color: 'text-blue-400', borderColor: 'border-t-blue-500' },
  { key: 'contacted', label: 'Contacted', color: 'text-amber-400', borderColor: 'border-t-amber-500' },
  { key: 'qualified', label: 'Qualified', color: 'text-purple-400', borderColor: 'border-t-purple-500' },
  { key: 'won', label: 'Won', color: 'text-green-400', borderColor: 'border-t-green-500' },
  { key: 'lost', label: 'Lost', color: 'text-red-400', borderColor: 'border-t-red-500' },
]

const STAGE_ORDER: Stage[] = ['new', 'contacted', 'qualified', 'won', 'lost']

type Props = {
  leads: SavedLead[]
  onStageChange: (leadId: number, newStage: string) => void
  onSelectLead: (lead: SavedLead) => void
}

export function PipelineBoard({ leads, onStageChange, onSelectLead }: Props) {
  const leadsByStage = useMemo(() => {
    const grouped: Record<Stage, SavedLead[]> = {
      new: [],
      contacted: [],
      qualified: [],
      won: [],
      lost: [],
    }
    for (const lead of leads) {
      const stage = (lead.stage as Stage) || 'new'
      if (grouped[stage]) {
        grouped[stage].push(lead)
      } else {
        grouped.new.push(lead)
      }
    }
    return grouped
  }, [leads])

  return (
    <div className="flex gap-3 h-full p-4 overflow-x-auto">
      {STAGES.map((stage) => (
        <div
          key={stage.key}
          className={cn(
            'flex flex-col min-w-[260px] w-[260px] rounded-xl border border-border bg-secondary/20 border-t-2',
            stage.borderColor,
          )}
        >
          <div className="flex items-center justify-between px-3 py-2.5 border-b border-border">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {stage.label}
            </h3>
            <span className="text-[10px] font-medium text-muted-foreground bg-secondary rounded-full px-1.5 py-0.5 min-w-[20px] text-center">
              {leadsByStage[stage.key].length}
            </span>
          </div>

          <ScrollArea className="flex-1 px-2 py-2">
            <div className="flex flex-col gap-2">
              {leadsByStage[stage.key].length === 0 ? (
                <p className="text-xs text-muted-foreground/40 text-center py-8">
                  No leads
                </p>
              ) : (
                leadsByStage[stage.key].map((lead) => (
                  <LeadCard
                    key={lead.id}
                    lead={lead}
                    onStageChange={onStageChange}
                    onSelectLead={onSelectLead}
                  />
                ))
              )}
            </div>
          </ScrollArea>
        </div>
      ))}
    </div>
  )
}

function LeadCard({
  lead,
  onStageChange,
  onSelectLead,
}: {
  lead: SavedLead
  onStageChange: (leadId: number, newStage: string) => void
  onSelectLead: (lead: SavedLead) => void
}) {
  const currentIndex = STAGE_ORDER.indexOf(lead.stage as Stage)
  const canMoveLeft = currentIndex > 0
  const canMoveRight = currentIndex < STAGE_ORDER.length - 1
  const score = lead.scoreOverride ?? lead.score

  return (
    <div
      className="group relative rounded-lg border border-border bg-background/60 p-3 transition-all hover:border-primary/30 hover:bg-background cursor-pointer"
      onClick={() => onSelectLead(lead)}
    >
      {/* Move buttons */}
      <div className="absolute top-2 right-2 flex gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
        {canMoveLeft && (
          <button
            type="button"
            className="rounded p-0.5 text-muted-foreground hover:text-foreground hover:bg-secondary"
            onClick={(e) => {
              e.stopPropagation()
              onStageChange(lead.id, STAGE_ORDER[currentIndex - 1])
            }}
          >
            <ChevronLeft className="size-3.5" />
          </button>
        )}
        {canMoveRight && (
          <button
            type="button"
            className="rounded p-0.5 text-muted-foreground hover:text-foreground hover:bg-secondary"
            onClick={(e) => {
              e.stopPropagation()
              onStageChange(lead.id, STAGE_ORDER[currentIndex + 1])
            }}
          >
            <ChevronRight className="size-3.5" />
          </button>
        )}
      </div>

      <p className="text-sm font-medium truncate pr-12">{lead.name}</p>

      <div className="mt-1.5 flex items-center gap-1.5">
        {lead.email ? (
          <>
            <Mail className="size-3 text-green-400" />
            <span className="text-xs text-muted-foreground truncate">{lead.email}</span>
          </>
        ) : (
          <>
            <MailX className="size-3 text-muted-foreground/50" />
            <span className="text-xs text-muted-foreground/50">no email</span>
          </>
        )}
      </div>

      <div className="mt-2 flex items-center gap-1.5 flex-wrap">
        {lead.category && (
          <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4">
            {lead.category}
          </Badge>
        )}
        {score > 0 && (
          <span
            className={cn(
              'text-[10px] font-semibold flex items-center gap-0.5',
              score >= 60 ? 'text-green-400' : score >= 30 ? 'text-amber-400' : 'text-red-400',
            )}
          >
            <Star className="size-2.5" />
            {score}
          </span>
        )}
      </div>

      {lead.tags.length > 0 && (
        <div className="mt-2 flex items-center gap-1 flex-wrap">
          <Tag className="size-2.5 text-muted-foreground/50" />
          {lead.tags.slice(0, 3).map((tag) => (
            <span key={tag} className="text-[10px] rounded-full bg-secondary px-1.5 text-muted-foreground">
              {tag}
            </span>
          ))}
          {lead.tags.length > 3 && (
            <span className="text-[10px] text-muted-foreground/50">+{lead.tags.length - 3}</span>
          )}
        </div>
      )}
    </div>
  )
}
