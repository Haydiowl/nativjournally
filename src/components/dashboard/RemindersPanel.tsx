import React, { useState } from 'react'
import { Trash2, Plus, GripVertical, Check, Pencil } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import { useToast } from '../ui/Toast'
import Modal from '../ui/Modal'
import DarkSelect from '../ui/DarkSelect'
import Button from '../ui/Button'
import Input from '../ui/Input'
import SectionCard from './SectionCard'
import InfoHint from '../ui/InfoHint'

const RemindersPanel: React.FC = () => {
  const { reminderLists, addReminderList, addReminder, deleteReminder, toggleReminder, editReminder, moveReminder } = useApp()
  const toast = useToast()
  const [listId, setListId] = useState(reminderLists[0]?.id ?? 'default')
  const [draft, setDraft] = useState('')
  const [listModalOpen, setListModalOpen] = useState(false)
  const [newListName, setNewListName] = useState('')
  const [listError, setListError] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editText, setEditText] = useState('')
  const [dragId, setDragId] = useState<string | null>(null)
  const [dropIndex, setDropIndex] = useState<number | null>(null)

  const activeList = reminderLists.find(l => l.id === listId) ?? reminderLists[0]

  const handleAdd = () => {
    if (!draft.trim() || !activeList) return
    addReminder(activeList.id, draft)
    setDraft('')
  }

  const handleCreateList = () => {
    const created = addReminderList(newListName)
    if (!created) {
      setListError(newListName.trim() ? 'A list with this name already exists' : 'List name is required')
      return
    }
    setListId(created.id)
    setNewListName('')
    setListError('')
    setListModalOpen(false)
    toast.addToast({ title: 'List created', description: `"${created.name}" is ready`, variant: 'success' })
  }

  return (
    <>
      <SectionCard
        labelledBy="Key reminders"
        /* Phase 4 §2 — the card fills the height left in the dashboard's right
           column, so it starts right below the KPI tiles and ends on Profit
           Goal's bottom line. The inner `min-h-0 flex-1 overflow-y-auto` list
           means a long list scrolls inside the card and never expands the
           dashboard. Below `lg` the column is auto-height, so the flex fill is
           inert and the card hugs its content (the list keeps its mobile cap). */
        className="min-h-0 flex-1"
        title="Key Reminders"
        subtitle="The trading rules you want to review before every session."
        info={
          <InfoHint content="A personal checklist of trading rules. Tick items off as you review them; the list is stored per list and never changes your trade data." />
        }
        action={
          <DarkSelect
            aria-label="Reminder list"
            value={activeList?.id ?? ''}
            onChange={v => {
              if (v === '__new__') {
                setNewListName('')
                setListError('')
                setListModalOpen(true)
              } else {
                setListId(v)
              }
            }}
            options={[
              ...reminderLists.map(l => ({ value: l.id, label: l.name })),
              { value: '__new__', label: '+ Add new list' },
            ]}
            className="min-w-[9rem] py-1.5 text-sm"
          />
        }
      >

        <div className="flex gap-2">
          <input
            type="text"
            placeholder="New reminder"
            aria-label="New reminder"
            value={draft}
            onChange={e => setDraft(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') {
                e.preventDefault()
                handleAdd()
              }
            }}
            className="min-w-0 flex-1 rounded-md border border-line bg-elevated px-3 py-2 text-sm text-gray-900 placeholder-gray-400 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
          />
          <Button variant="default" size="sm" leftIcon={<Plus className="h-4 w-4" />} onClick={handleAdd} disabled={!draft.trim()}>
            Add
          </Button>
        </div>

        {/* Below `lg` the card hugs its content, so the list is capped — it
            still scrolls rather than stretching the page. At `lg` the card
            fills the dashboard column, and `contain-strict` keeps the list's
            content size out of the grid's intrinsic row sizing: a long list
            scrolls inside the fixed card instead of growing the dashboard. */}
        {activeList && activeList.items.length > 0 ? (
          <ul className="mt-3 min-h-0 flex-1 space-y-2 overflow-y-auto pr-1 max-h-[22rem] lg:max-h-none lg:contain-strict">
            {activeList.items.map((item, index) => (
              <li
                key={item.id}
                onDragOver={e => {
                  e.preventDefault()
                  setDropIndex(index)
                }}
                onDrop={e => {
                  e.preventDefault()
                  if (dragId && dragId !== item.id) moveReminder(activeList.id, dragId, index)
                  setDragId(null)
                  setDropIndex(null)
                }}
                className={[
                  'flex items-center gap-2.5 rounded-md border bg-elevated px-3 py-2.5',
                  dropIndex === index && dragId ? 'border-primary-600/60' : 'border-line',
                ].join(' ')}
              >
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={item.done}
                  aria-label={`Mark reminder ${item.done ? 'not done' : 'done'}: ${item.text}`}
                  onClick={() => toggleReminder(activeList.id, item.id)}
                  className={[
                    'flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors',
                    item.done ? 'border-primary-600 bg-primary-600 text-white' : 'border-gray-500 hover:border-primary-500',
                  ].join(' ')}
                >
                  {item.done && <Check className="h-3.5 w-3.5" />}
                </button>
                {editingId === item.id ? (
                  <input
                    autoFocus
                    aria-label="Edit reminder text"
                    value={editText}
                    onChange={e => setEditText(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        editReminder(activeList.id, item.id, editText)
                        setEditingId(null)
                      } else if (e.key === 'Escape') {
                        setEditingId(null)
                      }
                    }}
                    onBlur={() => {
                      if (editText.trim()) editReminder(activeList.id, item.id, editText)
                      setEditingId(null)
                    }}
                    className="min-w-0 flex-1 rounded-md border border-primary-600/60 bg-panel px-2 py-1 text-sm text-gray-900 focus:outline-none"
                  />
                ) : (
                  <span
                    className={`min-w-0 flex-1 truncate text-sm ${item.done ? 'text-gray-500 line-through' : 'text-gray-800'}`}
                    title={item.text}
                  >
                    {item.text}
                  </span>
                )}
                {editingId !== item.id && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(item.id)
                      setEditText(item.text)
                    }}
                    aria-label={`Edit reminder ${item.text}`}
                    className="shrink-0 rounded-md p-1 text-gray-500 transition-colors hover:text-primary-400"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                )}
                <span
                  draggable
                  onDragStart={e => {
                    setDragId(item.id)
                    e.dataTransfer.effectAllowed = 'move'
                  }}
                  onDragEnd={() => {
                    setDragId(null)
                    setDropIndex(null)
                  }}
                  title="Drag to reorder"
                  aria-label={`Drag to reorder ${item.text}`}
                  className="shrink-0 cursor-grab touch-none rounded p-0.5 text-gray-600 transition-colors hover:text-primary-400 active:cursor-grabbing"
                >
                  <GripVertical className="h-4 w-4" aria-hidden="true" />
                </span>
                <button
                  type="button"
                  onClick={() => deleteReminder(activeList.id, item.id)}
                  aria-label={`Delete reminder ${item.text}`}
                  className="shrink-0 rounded-md p-1 text-gray-500 transition-colors hover:text-red-500"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="py-4 text-center text-sm text-gray-500">No reminders in this list yet.</p>
        )}
      </SectionCard>

      <Modal
        isOpen={listModalOpen}
        onClose={() => setListModalOpen(false)}
        title="New reminder list"
        size="sm"
        footer={
          <>
            <Button variant="default" size="sm" onClick={() => setListModalOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" onClick={handleCreateList}>
              Create
            </Button>
          </>
        }
      >
        <Input
          label="List name"
          placeholder="e.g. Trading Rules"
          value={newListName}
          onChange={e => {
            setNewListName(e.target.value)
            if (listError) setListError('')
          }}
          error={listError}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              e.preventDefault()
              handleCreateList()
            }
          }}
        />
      </Modal>
    </>
  )
}

export default RemindersPanel
