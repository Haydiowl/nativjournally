import React, { useState, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, UploadCloud, FileUp, Loader2, CheckCircle2, AlertTriangle, Download } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import { useToast } from '../ui/Toast'
import DarkSelect from '../ui/DarkSelect'
import PageHeader from '../PageHeader'
import Button from '../ui/Button'
import EmptyState from '../ui/EmptyState'
import { isDuplicateTrade } from '../../lib/brokers'
import { defaultLogPortfolio, resolvePortfolioAccount } from '../../store/shellFilters'
import {
  validateCsvFile,
  parseCsvText,
  csvRowToTrade,
  CSV_TEMPLATE,
  type CsvParseResult,
} from '../../lib/csvImport'
import { formatPriceUsd } from '../../lib/formatPrice'

type Step = 'upload' | 'parsing' | 'review' | 'importing' | 'success'

const money = (v: number, signed = false): string =>
  `${signed && v > 0 ? '+' : ''}$${v.toFixed(2)}`

const CsvImportFlow: React.FC<{ embedded?: boolean; onExit?: () => void }> = ({ embedded, onExit }) => {
  const navigate = useNavigate()
  const toast = useToast()
  const { trades, portfolios, addTrade, shellFilters, settings } = useApp()
  const fileRef = useRef<HTMLInputElement>(null)

  const [step, setStep] = useState<Step>('upload')
  const [dragOver, setDragOver] = useState(false)
  const [fileError, setFileError] = useState('')
  const [fileName, setFileName] = useState('')
  const [parsed, setParsed] = useState<CsvParseResult | null>(null)
  const [selected, setSelected] = useState<Set<number>>(new Set())
  // Phase 3 — initialize from the active shell context, not a hardcoded name.
  const [portfolio, setPortfolio] = useState(() =>
    defaultLogPortfolio(portfolios, shellFilters.portfolio, settings.defaultPortfolio)
  )
  const [imported, setImported] = useState(0)
  const [skipped, setSkipped] = useState(0)

  const cancelToMethods = () => { if (onExit) onExit(); else navigate('/log-trade') }

  const readFile = (file: File) => {
    const problem = validateCsvFile(file)
    if (problem) {
      setFileError(problem)
      return
    }
    setFileError('')
    setFileName(file.name)
    setStep('parsing')
    const reader = new FileReader()
    reader.onload = () => {
      const result = parseCsvText(typeof reader.result === 'string' ? reader.result : '')
      if (result.rows.length === 0) {
        setFileError(`'${file.name}' has no trade rows. Choose a file with a header plus data.`)
        setStep('upload')
        return
      }
      setParsed(result)
      setSelected(new Set(result.rows.filter(r => r.errors.length === 0).map(r => r.index)))
      setStep('review')
    }
    reader.onerror = () => {
      setFileError(`Could not read '${file.name}'. Try again with another file.`)
      setStep('upload')
    }
    reader.readAsText(file)
  }

  const handleFiles = (files: FileList | null) => {
    if (files && files.length > 0) readFile(files[0])
  }

  const downloadTemplate = () => {
    const blob = new Blob([CSV_TEMPLATE], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'nativjournal-import-template.csv'
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  const toggleOne = (index: number) => {
    setSelected(prev => {
      const next = new Set(prev)
      if (next.has(index)) next.delete(index)
      else next.add(index)
      return next
    })
  }

  const toggleAll = () => {
    if (!parsed) return
    setSelected(prev => {
      const valid = parsed.rows.filter(r => r.errors.length === 0).map(r => r.index)
      if (prev.size === valid.length && valid.length > 0) return new Set<number>()
      return new Set(valid)
    })
  }

  const rowPnl = (index: number): number => {
    const row = parsed?.rows.find(r => r.index === index)
    if (!row || row.errors.length > 0) return 0
    const trade = csvRowToTrade(row, portfolio, fileName || 'CSV file')
    return trade.pnl
  }

  const handleImport = () => {
    if (!parsed) return
    // The form selection must resolve against the live registry — a portfolio
    // deleted while the flow was open must never silently become another one.
    const formAccount = resolvePortfolioAccount(portfolios, portfolio)
    if (!formAccount) {
      toast.addToast({
        title: 'Import blocked',
        description: 'The selected portfolio no longer exists. Pick another portfolio and try again.',
        variant: 'error',
      })
      return
    }
    setStep('importing')
    window.setTimeout(() => {
      let done = 0
      let skip = 0
      for (const row of parsed.rows) {
        if (!selected.has(row.index) || row.errors.length > 0) continue
        if (isDuplicateTrade(row, trades)) {
          skip += 1
          continue
        }
        // Row-level names come from the file and pass through untouched; the
        // stable id attaches only when the effective name resolves — the form
        // selection itself was validated above, so it always resolves.
        const rowName = row.portfolio || portfolio
        const rowId = rowName === portfolio
          ? formAccount.id
          : resolvePortfolioAccount(portfolios, rowName)?.id
        addTrade(csvRowToTrade(row, portfolio, fileName || 'CSV file', rowId))
        done += 1
      }
      setImported(done)
      setSkipped(skip)
      toast.addToast({
        title: done > 0 ? `Imported ${done} trade${done === 1 ? '' : 's'}` : 'Nothing imported',
        description: done > 0 ? `From ${fileName} into ${portfolio}` : 'Every selected row was a duplicate or invalid',
        variant: done > 0 ? 'success' : 'info',
      })
      setStep('success')
    }, 900)
  }

  const reset = () => {
    setStep('upload')
    setFileError('')
    setFileName('')
    setParsed(null)
    setSelected(new Set())
    setImported(0)
    setSkipped(0)
    if (fileRef.current) fileRef.current.value = ''
  }

  const dupCount = parsed?.rows.filter(r => r.errors.length === 0 && isDuplicateTrade(r, trades)).length ?? 0

  return (
    <div>
      {!embedded && (
        <>
          <button
            type="button"
            onClick={cancelToMethods}
            className="mb-4 flex items-center gap-2 text-sm text-gray-600 transition-colors hover:text-gray-900"
          >
            <ArrowLeft className="h-4 w-4" /> Back to Log Trade
          </button>
          <PageHeader title="CSV File Import" subtitle="Upload a CSV export from any broker." />
        </>
      )}

      {step === 'upload' && (
        <div className="max-w-2xl">
          <div
            role="button"
            tabIndex={0}
            aria-label="Upload CSV file"
            onClick={() => fileRef.current?.click()}
            onKeyDown={e => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                fileRef.current?.click()
              }
            }}
            onDragOver={e => {
              e.preventDefault()
              setDragOver(true)
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={e => {
              e.preventDefault()
              setDragOver(false)
              handleFiles(e.dataTransfer.files)
            }}
            className={[
              'flex cursor-pointer flex-col items-center rounded-lg border border-dashed px-6 py-14 text-center transition-colors',
              dragOver ? 'border-primary-600 bg-primary-600/10' : 'border-gray-600 bg-panel hover:border-gray-400',
            ].join(' ')}
          >
            <UploadCloud className="h-10 w-10 text-primary-400" />
            <p className="mt-3 text-base font-semibold text-gray-900">Upload File</p>
            <p className="mt-1 text-sm text-gray-500">Drop file here or choose file</p>
            <span className="mt-4 inline-flex h-10 items-center rounded-lg bg-elevated px-5 text-sm font-semibold text-gray-700">
              <FileUp className="mr-2 h-4 w-4" /> Choose File
            </span>
            <input
              ref={fileRef}
              type="file"
              accept=".csv,text/csv"
              aria-label="Choose CSV file"
              className="hidden"
              onChange={e => handleFiles(e.target.files)}
            />
          </div>
          {fileError && (
            <p role="alert" className="mt-3 flex items-start gap-2 text-sm text-red-500">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {fileError}
            </p>
          )}
          <p className="mt-2 text-xs text-gray-500">Allowed file extensions: csv · Max 5 MB</p>
          <button
            type="button"
            onClick={downloadTemplate}
            className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-primary-400 hover:underline"
          >
            <Download className="h-4 w-4" /> Download CSV template
          </button>
        </div>
      )}

      {step === 'parsing' && (
        <div className="flex max-w-2xl flex-col items-center rounded-xl border border-gray-200 bg-panel px-6 py-16 text-center">
          <Loader2 className="h-8 w-8 animate-spin text-primary-500" />
          <p className="mt-4 text-base font-semibold text-gray-900">Processing {fileName}…</p>
          <Button variant="default" size="sm" onClick={cancelToMethods} className="mt-6">
            Cancel
          </Button>
        </div>
      )}

      {step === 'review' && parsed && (
        <div className="max-w-4xl">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-gray-400">
              <span className="font-semibold text-gray-900">{parsed.validCount}</span> valid ·{' '}
              <span className="font-semibold text-red-500">{parsed.errorCount}</span> with errors ·{' '}
              <span className="font-semibold text-gray-900">{selected.size}</span> selected
              {dupCount > 0 && (
                <span className="ml-2 text-xs text-yellow-500">
                  {dupCount} possible duplicate{dupCount === 1 ? '' : 's'} will be skipped
                </span>
              )}
            </p>
            <div className="flex items-center gap-2">
              <label htmlFor="csv-portfolio" className="text-xs text-gray-500">
                Portfolio
              </label>
              <DarkSelect
                id="csv-portfolio"
                aria-label="Portfolio"
                value={portfolio}
                onChange={setPortfolio}
                options={portfolios.map(p => ({ value: p.name, label: p.name }))}
              />
            </div>
          </div>
          <label className="mb-2 flex cursor-pointer items-center gap-2 text-sm text-gray-700">
            <input
              type="checkbox"
              checked={parsed.validCount > 0 && selected.size === parsed.validCount}
              onChange={toggleAll}
              aria-label="Select all valid rows"
              className="h-4 w-4 rounded border-gray-300 text-primary-600 focus:ring-primary-500"
            />
            Select all valid rows
          </label>
          <div className="overflow-hidden rounded-xl border border-gray-200">
            <div className="max-h-[420px] overflow-y-auto">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 bg-elevated">
                  <tr className="text-xs uppercase tracking-wide text-gray-500">
                    <th className="px-3 py-2.5 font-medium"><span className="sr-only">Select</span></th>
                    <th className="px-3 py-2.5 font-medium">Row</th>
                    <th className="px-3 py-2.5 font-medium">Symbol</th>
                    <th className="px-3 py-2.5 font-medium">Date</th>
                    <th className="px-3 py-2.5 font-medium">Side</th>
                    <th className="px-3 py-2.5 text-right font-medium">Qty</th>
                    <th className="px-3 py-2.5 text-right font-medium">Entry</th>
                    <th className="px-3 py-2.5 text-right font-medium">Exit</th>
                    <th className="px-3 py-2.5 text-right font-medium">P&L</th>
                    <th className="px-3 py-2.5 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 bg-panel">
                  {parsed.rows.map(row => {
                    const invalid = row.errors.length > 0
                    const dup = !invalid && isDuplicateTrade(row, trades)
                    const pnl = rowPnl(row.index)
                    return (
                      <tr key={row.index} className={invalid ? 'opacity-70' : undefined}>
                        <td className="px-3 py-2.5">
                          <input
                            type="checkbox"
                            checked={selected.has(row.index)}
                            disabled={invalid}
                            onChange={() => toggleOne(row.index)}
                            aria-label={`Select row ${row.index}`}
                            className="h-4 w-4 rounded border-gray-300 text-primary-600 focus:ring-primary-500 disabled:opacity-40"
                          />
                        </td>
                        <td className="px-3 py-2.5 text-gray-500">{row.index}</td>
                        <td className="px-3 py-2.5 font-medium text-gray-900">{row.symbol || '—'}</td>
                        <td className="px-3 py-2.5 text-gray-400">{row.date || '—'}</td>
                        <td className="px-3 py-2.5 text-gray-400">{row.side === 'buy' ? 'Buy' : 'Sell'}</td>
                        <td className="px-3 py-2.5 text-right text-gray-400">{row.quantity || '—'}</td>
                        <td className="px-3 py-2.5 text-right text-gray-400">
                          {row.entryPrice ? `${formatPriceUsd(row.entryPrice)}` : '—'}
                        </td>
                        <td className="px-3 py-2.5 text-right text-gray-400">
                          {row.exitPrice ? `${formatPriceUsd(row.exitPrice)}` : '—'}
                        </td>
                        <td className={`px-3 py-2.5 text-right font-medium ${pnl >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                          {invalid ? '—' : money(pnl, true)}
                        </td>
                        <td className="px-3 py-2.5">
                          {invalid ? (
                            <span className="block max-w-48 truncate text-xs text-red-500" title={row.errors.join('; ')}>
                              {row.errors.join('; ')}
                            </span>
                          ) : dup ? (
                            <span className="rounded-full bg-yellow-500/15 px-1.5 py-0.5 text-[10px] font-medium text-yellow-600">
                              Duplicate
                            </span>
                          ) : (
                            <span className="rounded-full bg-green-500/15 px-1.5 py-0.5 text-[10px] font-medium text-green-600">
                              Ready
                            </span>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
          <div className="mt-4 flex justify-between">
            <Button variant="default" size="sm" onClick={reset}>
              Choose file
            </Button>
            <Button variant="primary" size="sm" onClick={handleImport} disabled={selected.size === 0}>
              Import {selected.size} Trade{selected.size === 1 ? '' : 's'}
            </Button>
          </div>
        </div>
      )}

      {step === 'importing' && (
        <div className="flex max-w-2xl flex-col items-center rounded-xl border border-gray-200 bg-panel px-6 py-16 text-center">
          <Loader2 className="h-8 w-8 animate-spin text-primary-500" />
          <p className="mt-4 text-base font-semibold text-gray-900">Importing {selected.size} trades…</p>
        </div>
      )}

      {step === 'success' && (
        <div className="max-w-2xl rounded-xl border border-gray-200 bg-panel p-6 text-center">
          <CheckCircle2 className="mx-auto h-10 w-10 text-green-500" />
          <p className="mt-3 text-lg font-semibold text-gray-900">Import complete</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-gray-500">
            Imported {imported} trade{imported === 1 ? '' : 's'} into {portfolio}
            {skipped > 0 && ` · ${skipped} duplicate${skipped === 1 ? '' : 's'} skipped`}.
          </p>
          <div className="mt-5 flex justify-center gap-3">
            <Button variant="default" size="sm" onClick={reset}>
              Import more
            </Button>
            <Button variant="primary" size="sm" onClick={() => navigate('/journal')}>
              View in Journal
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

export default CsvImportFlow
