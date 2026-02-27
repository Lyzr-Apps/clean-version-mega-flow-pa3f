'use client'

import React, { useState, useMemo, useCallback } from 'react'
import { callAIAgent } from '@/lib/aiAgent'
import { copyToClipboard } from '@/lib/clipboard'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { HiOutlineDocumentText, HiOutlineClipboardDocument, HiOutlineArrowDownTray, HiOutlineSparkles, HiOutlineCheck, HiOutlineExclamationTriangle, HiOutlineArrowPath, HiOutlineChevronDown, HiOutlineChevronUp } from 'react-icons/hi2'
import { FiFileText, FiActivity, FiType, FiAlignLeft } from 'react-icons/fi'
import { BiBot } from 'react-icons/bi'

// ── Types ──────────────────────────────────────────────────────────────────────

interface CleanDraftResponse {
  cleaned_report: string
  cleanup_summary: string
  word_count_original: number
  word_count_cleaned: number
  readability_improvements: string[]
}

// ── Constants ──────────────────────────────────────────────────────────────────

const AGENT_ID = '69a0e25f9062382d494cb253'

const SAMPLE_INPUT = `This report was initially drafted on March 15th, and then revised on March 18th. NOTE: The following section was rewritten after feedback from the team lead. As per the previous version (see v2.3), we had originally planned to launch in Q2, but this was later changed to Q3 (see revised timeline below).

TRACK CHANGES: [DELETED: "We expect a 15% increase"] [INSERTED: "We project a 12% increase"] in quarterly revenue. The marketing team (as noted in their earlier memo, which was subsequently updated) believes that the revised projections are more conservative yet achievable.

Per the last meeting (ref: meeting notes v4, superseding v3 and v2), stakeholders agreed that:
- The original budget allocation (which was first set at $500K, then revised to $450K, and finally settled at $475K) should remain unchanged
- Timeline adjustments (previously discussed in the March 10th draft, then again in the March 14th revision) are approved
- Resource allocation per the updated HR memo (replacing the earlier version from February) is confirmed

TODO: Remove this note before final submission. Also need to clean up the formatting from the Word doc conversion. The track changes artifacts should not appear in the final version.

In conclusion, based on the most recent analysis (which supersedes the preliminary analysis from last month), our team recommends proceeding with Phase 2 implementation as outlined in the revised project charter (v5, final).`

const SAMPLE_RESPONSE: CleanDraftResponse = {
  cleaned_report: `We project a 12% increase in quarterly revenue. The marketing team believes that the revised projections are conservative yet achievable.

Following stakeholder agreement, the key decisions are:

- The budget allocation of $475K remains unchanged
- Timeline adjustments are approved
- Resource allocation per the updated HR memo is confirmed

Based on the most recent analysis, our team recommends proceeding with Phase 2 implementation as outlined in the revised project charter.`,
  cleanup_summary: 'Removed 8 revision artifacts, 3 internal notes, 2 track change markers, and 4 redundant version references. Consolidated conflicting budget figures to the final agreed amount.',
  word_count_original: 198,
  word_count_cleaned: 78,
  readability_improvements: [
    'Removed all track change markers and revision history references',
    'Eliminated internal TODO notes and formatting artifacts',
    'Consolidated multiple budget revision references into final figure ($475K)',
    'Simplified meeting reference chains (v2, v3, v4) to single authoritative statement',
    'Improved sentence flow by removing parenthetical version citations',
  ],
}

const CLEANUP_OPTIONS = [
  { value: 'full', label: 'Full Cleanup (Both)' },
  { value: 'clarity', label: 'Clarity & Readability' },
  { value: 'artifacts', label: 'Remove Revision Artifacts' },
]

// ── ErrorBoundary ──────────────────────────────────────────────────────────────

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; error: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props)
    this.state = { hasError: false, error: '' }
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error: error.message }
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-background text-foreground">
          <div className="text-center p-8 max-w-md">
            <h2 className="text-xl font-semibold mb-2">Something went wrong</h2>
            <p className="text-muted-foreground mb-4 text-sm">{this.state.error}</p>
            <button
              onClick={() => this.setState({ hasError: false, error: '' })}
              className="px-4 py-2 bg-primary text-primary-foreground rounded-md text-sm"
            >
              Try again
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

// ── Markdown Renderer ──────────────────────────────────────────────────────────

function formatInline(text: string) {
  const parts = text.split(/\*\*(.*?)\*\*/g)
  if (parts.length === 1) return text
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <strong key={i} className="font-semibold">
        {part}
      </strong>
    ) : (
      part
    )
  )
}

function renderMarkdown(text: string) {
  if (!text) return null
  return (
    <div className="space-y-2">
      {text.split('\n').map((line, i) => {
        if (line.startsWith('### '))
          return (
            <h4 key={i} className="font-semibold text-sm mt-3 mb-1">
              {line.slice(4)}
            </h4>
          )
        if (line.startsWith('## '))
          return (
            <h3 key={i} className="font-semibold text-base mt-3 mb-1">
              {line.slice(3)}
            </h3>
          )
        if (line.startsWith('# '))
          return (
            <h2 key={i} className="font-bold text-lg mt-4 mb-2">
              {line.slice(2)}
            </h2>
          )
        if (line.startsWith('- ') || line.startsWith('* '))
          return (
            <li key={i} className="ml-4 list-disc text-sm leading-relaxed">
              {formatInline(line.slice(2))}
            </li>
          )
        if (/^\d+\.\s/.test(line))
          return (
            <li key={i} className="ml-4 list-decimal text-sm leading-relaxed">
              {formatInline(line.replace(/^\d+\.\s/, ''))}
            </li>
          )
        if (!line.trim()) return <div key={i} className="h-1" />
        return (
          <p key={i} className="text-sm leading-relaxed">
            {formatInline(line)}
          </p>
        )
      })}
    </div>
  )
}

// ── Loading Skeleton ───────────────────────────────────────────────────────────

function OutputSkeleton() {
  return (
    <div className="space-y-4 animate-pulse p-4">
      <div className="h-4 bg-muted rounded w-3/4" />
      <div className="h-4 bg-muted rounded w-full" />
      <div className="h-4 bg-muted rounded w-5/6" />
      <div className="h-3 bg-muted rounded w-0" />
      <div className="h-4 bg-muted rounded w-full" />
      <div className="h-4 bg-muted rounded w-2/3" />
      <div className="h-3 bg-muted rounded w-0" />
      <div className="h-4 bg-muted rounded w-4/5" />
      <div className="h-4 bg-muted rounded w-full" />
      <div className="h-4 bg-muted rounded w-1/2" />
    </div>
  )
}

// ── Stats Panel ────────────────────────────────────────────────────────────────

function StatsPanel({ data }: { data: CleanDraftResponse }) {
  const [expandedImprovements, setExpandedImprovements] = useState(false)
  const improvements = Array.isArray(data?.readability_improvements) ? data.readability_improvements : []
  const originalCount = data?.word_count_original ?? 0
  const cleanedCount = data?.word_count_cleaned ?? 0
  const reductionPercent = originalCount > 0 ? Math.round(((originalCount - cleanedCount) / originalCount) * 100) : 0

  return (
    <div className="space-y-4">
      {/* Word Count Comparison */}
      <Card className="bg-card border-border shadow-md">
        <CardHeader className="pb-3 pt-4 px-4">
          <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-2">
            <FiActivity className="w-4 h-4 text-primary" />
            Word Count Analysis
          </CardTitle>
        </CardHeader>
        <CardContent className="px-4 pb-4">
          <div className="grid grid-cols-3 gap-3">
            <div className="text-center p-3 bg-secondary rounded-lg">
              <p className="text-2xl font-bold text-foreground">{originalCount}</p>
              <p className="text-xs text-muted-foreground mt-1">Original</p>
            </div>
            <div className="text-center p-3 bg-secondary rounded-lg">
              <p className="text-2xl font-bold text-primary">{cleanedCount}</p>
              <p className="text-xs text-muted-foreground mt-1">Cleaned</p>
            </div>
            <div className="text-center p-3 bg-secondary rounded-lg">
              <p className="text-2xl font-bold text-accent">{reductionPercent}%</p>
              <p className="text-xs text-muted-foreground mt-1">Reduced</p>
            </div>
          </div>
          {originalCount > 0 && (
            <div className="mt-3">
              <div className="w-full bg-muted rounded-full h-2">
                <div
                  className="bg-primary rounded-full h-2 transition-all duration-700"
                  style={{ width: `${Math.max(5, 100 - reductionPercent)}%` }}
                />
              </div>
              <p className="text-xs text-muted-foreground mt-1.5 text-center">
                {originalCount - cleanedCount} words removed
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Cleanup Summary */}
      {data?.cleanup_summary && (
        <Card className="bg-card border-border shadow-md">
          <CardHeader className="pb-3 pt-4 px-4">
            <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-2">
              <FiAlignLeft className="w-4 h-4 text-primary" />
              Cleanup Summary
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4 pb-4">
            <p className="text-sm text-secondary-foreground leading-relaxed">
              {data.cleanup_summary}
            </p>
          </CardContent>
        </Card>
      )}

      {/* Readability Improvements */}
      {improvements.length > 0 && (
        <Card className="bg-card border-border shadow-md">
          <CardHeader className="pb-3 pt-4 px-4">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-2">
                <HiOutlineSparkles className="w-4 h-4 text-primary" />
                Improvements Made
                <Badge variant="secondary" className="ml-1 text-xs">{improvements.length}</Badge>
              </CardTitle>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setExpandedImprovements(!expandedImprovements)}
                className="h-7 px-2 text-muted-foreground hover:text-foreground"
              >
                {expandedImprovements ? (
                  <HiOutlineChevronUp className="w-4 h-4" />
                ) : (
                  <HiOutlineChevronDown className="w-4 h-4" />
                )}
              </Button>
            </div>
          </CardHeader>
          {expandedImprovements && (
            <CardContent className="px-4 pb-4 pt-0">
              <ul className="space-y-2">
                {improvements.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2 text-sm text-secondary-foreground leading-relaxed">
                    <HiOutlineCheck className="w-4 h-4 text-primary mt-0.5 flex-shrink-0" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
          )}
        </Card>
      )}
    </div>
  )
}

// ── Agent Status ───────────────────────────────────────────────────────────────

function AgentStatus({ isActive }: { isActive: boolean }) {
  return (
    <div className="flex items-center gap-2 px-3 py-1.5 bg-secondary rounded-lg">
      <BiBot className="w-4 h-4 text-primary" />
      <span className="text-xs text-muted-foreground">Clean Draft Agent</span>
      <span className={`w-2 h-2 rounded-full ${isActive ? 'bg-primary animate-pulse' : 'bg-muted-foreground'}`} />
    </div>
  )
}

// ── Main Page ──────────────────────────────────────────────────────────────────

export default function Page() {
  const [inputText, setInputText] = useState('')
  const [result, setResult] = useState<CleanDraftResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [cleanupFocus, setCleanupFocus] = useState('full')
  const [copyFeedback, setCopyFeedback] = useState(false)
  const [sampleData, setSampleData] = useState(false)
  const [activeAgentId, setActiveAgentId] = useState<string | null>(null)

  const displayInput = sampleData && !inputText ? SAMPLE_INPUT : inputText
  const displayResult = sampleData && !result ? SAMPLE_RESPONSE : result

  const wordCount = useMemo(() => {
    const text = displayInput.trim()
    if (!text) return 0
    return text.split(/\s+/).filter(Boolean).length
  }, [displayInput])

  const charCount = useMemo(() => {
    return displayInput.length
  }, [displayInput])

  const isInputTooShort = displayInput.trim().length > 0 && displayInput.trim().length < 10

  const handleGenerate = useCallback(async () => {
    const textToProcess = displayInput.trim()
    if (!textToProcess || textToProcess.length < 10) return

    setLoading(true)
    setError(null)
    setResult(null)
    setActiveAgentId(AGENT_ID)

    const focusLabel = CLEANUP_OPTIONS.find((o) => o.value === cleanupFocus)?.label ?? 'Full Cleanup (Both)'
    const message = `[Cleanup Focus: ${focusLabel}]\n\n${textToProcess}`

    try {
      const agentResult = await callAIAgent(message, AGENT_ID)

      if (agentResult.success && agentResult?.response?.result) {
        const data = agentResult.response.result as CleanDraftResponse
        setResult(data)
      } else {
        setError(agentResult?.error ?? agentResult?.response?.message ?? 'Failed to generate clean version. Please try again.')
      }
    } catch (err) {
      setError('An unexpected error occurred. Please try again.')
    } finally {
      setLoading(false)
      setActiveAgentId(null)
    }
  }, [displayInput, cleanupFocus])

  const handleCopy = useCallback(async () => {
    const textToCopy = displayResult?.cleaned_report ?? ''
    if (!textToCopy) return
    const success = await copyToClipboard(textToCopy)
    if (success) {
      setCopyFeedback(true)
      setTimeout(() => setCopyFeedback(false), 2000)
    }
  }, [displayResult])

  const handleDownload = useCallback(() => {
    const textToDownload = displayResult?.cleaned_report ?? ''
    if (!textToDownload) return
    const blob = new Blob([textToDownload], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'clean-draft.txt'
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }, [displayResult])

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-background text-foreground">
        {/* ── Header ────────────────────────────────────────────────── */}
        <header className="border-b border-border bg-card">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex items-center justify-between h-16">
              {/* Left: Logo + Title */}
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-primary flex items-center justify-center">
                  <HiOutlineDocumentText className="w-5 h-5 text-primary-foreground" />
                </div>
                <div>
                  <h1 className="text-lg font-semibold font-serif text-foreground leading-tight">CleanDraft</h1>
                  <p className="text-xs text-muted-foreground leading-tight">Polish revision-heavy reports into clean prose</p>
                </div>
              </div>

              {/* Right: Cleanup Focus + Sample Toggle */}
              <div className="flex items-center gap-4">
                <div className="hidden sm:flex items-center gap-2">
                  <Label htmlFor="cleanup-focus" className="text-xs text-muted-foreground whitespace-nowrap">Focus:</Label>
                  <Select value={cleanupFocus} onValueChange={setCleanupFocus}>
                    <SelectTrigger id="cleanup-focus" className="w-[200px] h-8 text-xs bg-secondary border-border">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-popover border-border">
                      {CLEANUP_OPTIONS.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value} className="text-xs">
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <Separator orientation="vertical" className="h-6 hidden sm:block" />

                <div className="flex items-center gap-2">
                  <Label htmlFor="sample-toggle" className="text-xs text-muted-foreground">Sample Data</Label>
                  <Switch
                    id="sample-toggle"
                    checked={sampleData}
                    onCheckedChange={(checked) => {
                      setSampleData(checked)
                      if (!checked) {
                        setResult(null)
                      }
                    }}
                  />
                </div>
              </div>
            </div>
          </div>
        </header>

        {/* Mobile Cleanup Focus */}
        <div className="sm:hidden px-4 py-3 bg-card border-b border-border">
          <div className="flex items-center gap-2">
            <Label htmlFor="cleanup-focus-mobile" className="text-xs text-muted-foreground whitespace-nowrap">Focus:</Label>
            <Select value={cleanupFocus} onValueChange={setCleanupFocus}>
              <SelectTrigger id="cleanup-focus-mobile" className="flex-1 h-8 text-xs bg-secondary border-border">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="bg-popover border-border">
                {CLEANUP_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value} className="text-xs">
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* ── Main Content ──────────────────────────────────────────── */}
        <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          {/* Action Bar */}
          <div className="flex items-center justify-between mb-6">
            <AgentStatus isActive={!!activeAgentId} />
            <Button
              onClick={handleGenerate}
              disabled={loading || !displayInput.trim() || isInputTooShort}
              className="bg-primary text-primary-foreground hover:bg-primary/90 px-6 h-10 font-medium shadow-md"
            >
              {loading ? (
                <>
                  <HiOutlineArrowPath className="w-4 h-4 mr-2 animate-spin" />
                  Polishing your report...
                </>
              ) : (
                <>
                  <HiOutlineSparkles className="w-4 h-4 mr-2" />
                  Generate Clean Version
                </>
              )}
            </Button>
          </div>

          {/* Split Panels */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* ── Left Panel: Input ──────────────────────────────────── */}
            <Card className="bg-card border-border shadow-md flex flex-col">
              <CardHeader className="pb-3 pt-4 px-4">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-2">
                    <FiFileText className="w-4 h-4 text-primary" />
                    Original Report
                  </CardTitle>
                  {isInputTooShort && (
                    <span className="text-xs text-destructive">Min 10 characters required</span>
                  )}
                </div>
              </CardHeader>
              <CardContent className="px-4 pb-4 flex-1 flex flex-col">
                <textarea
                  value={sampleData && !inputText ? SAMPLE_INPUT : inputText}
                  onChange={(e) => {
                    setInputText(e.target.value)
                    if (sampleData) setSampleData(false)
                  }}
                  placeholder="Paste your revision-heavy report here..."
                  rows={16}
                  className="flex-1 w-full resize-none rounded-lg bg-input border border-border p-4 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring leading-relaxed min-h-[300px]"
                />
                <div className="flex items-center justify-between mt-3 text-xs text-muted-foreground">
                  <div className="flex items-center gap-3">
                    <span className="flex items-center gap-1">
                      <FiType className="w-3.5 h-3.5" />
                      {wordCount} words
                    </span>
                    <span>{charCount} characters</span>
                  </div>
                  {displayInput.trim().length > 0 && !sampleData && (
                    <button
                      onClick={() => {
                        setInputText('')
                        setResult(null)
                        setError(null)
                      }}
                      className="text-muted-foreground hover:text-foreground transition-colors text-xs underline"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </CardContent>
            </Card>

            {/* ── Right Panel: Output ────────────────────────────────── */}
            <Card className="bg-card border-border shadow-md flex flex-col">
              <CardHeader className="pb-3 pt-4 px-4">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-2">
                    <HiOutlineSparkles className="w-4 h-4 text-primary" />
                    Clean Version
                  </CardTitle>
                  {displayResult && (
                    <div className="flex items-center gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={handleCopy}
                        className="h-7 px-2 text-muted-foreground hover:text-foreground"
                        title="Copy to clipboard"
                      >
                        {copyFeedback ? (
                          <>
                            <HiOutlineCheck className="w-4 h-4 text-primary" />
                            <span className="text-xs text-primary ml-1">Copied!</span>
                          </>
                        ) : (
                          <HiOutlineClipboardDocument className="w-4 h-4" />
                        )}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={handleDownload}
                        className="h-7 px-2 text-muted-foreground hover:text-foreground"
                        title="Download as .txt"
                      >
                        <HiOutlineArrowDownTray className="w-4 h-4" />
                      </Button>
                    </div>
                  )}
                </div>
              </CardHeader>
              <CardContent className="px-4 pb-4 flex-1 flex flex-col">
                {loading ? (
                  <OutputSkeleton />
                ) : error ? (
                  <div className="flex-1 flex flex-col items-center justify-center text-center p-6">
                    <HiOutlineExclamationTriangle className="w-10 h-10 text-destructive mb-3" />
                    <p className="text-sm text-destructive font-medium mb-1">Generation Failed</p>
                    <p className="text-xs text-muted-foreground mb-4 max-w-xs">{error}</p>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleGenerate}
                      className="border-border text-foreground"
                    >
                      <HiOutlineArrowPath className="w-3.5 h-3.5 mr-1.5" />
                      Try Again
                    </Button>
                  </div>
                ) : displayResult ? (
                  <div className="flex-1 flex flex-col">
                    <ScrollArea className="flex-1 min-h-[300px] max-h-[500px]">
                      <div className="pr-4">
                        {renderMarkdown(displayResult?.cleaned_report ?? '')}
                      </div>
                    </ScrollArea>
                    {(displayResult?.word_count_cleaned ?? 0) > 0 && (
                      <div className="mt-3 text-xs text-muted-foreground flex items-center gap-1">
                        <FiType className="w-3.5 h-3.5" />
                        {displayResult.word_count_cleaned} words
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex-1 flex flex-col items-center justify-center text-center p-6 min-h-[300px]">
                    <div className="w-14 h-14 rounded-full bg-secondary flex items-center justify-center mb-4">
                      <HiOutlineDocumentText className="w-7 h-7 text-muted-foreground" />
                    </div>
                    <p className="text-sm text-muted-foreground font-medium mb-1">Your clean version will appear here</p>
                    <p className="text-xs text-muted-foreground max-w-xs">
                      Paste your report on the left, choose a cleanup focus, and click Generate Clean Version
                    </p>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* ── Stats Section ───────────────────────────────────────── */}
          {displayResult && (
            <div className="mt-6">
              <StatsPanel data={displayResult} />
            </div>
          )}

          {/* ── Agent Info ──────────────────────────────────────────── */}
          <div className="mt-8 mb-4">
            <Card className="bg-card border-border shadow-sm">
              <CardContent className="px-4 py-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <BiBot className="w-5 h-5 text-primary" />
                    <div>
                      <p className="text-xs font-medium text-foreground">Clean Draft Agent</p>
                      <p className="text-xs text-muted-foreground">Polishes revision-heavy reports into clean, readable prose</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`w-2 h-2 rounded-full ${activeAgentId ? 'bg-primary animate-pulse' : 'bg-muted-foreground'}`} />
                    <span className="text-xs text-muted-foreground">
                      {activeAgentId ? 'Processing' : 'Ready'}
                    </span>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </main>
      </div>
    </ErrorBoundary>
  )
}
