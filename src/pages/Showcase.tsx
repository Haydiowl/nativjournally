import React, { useState } from 'react'
import {
  Button, IconButton, Input, Select, Dropdown, Tabs, Card, CardHeader, CardContent, CardFooter,
  Badge, Tooltip, Modal, Drawer, ToastProvider, useToast, Spinner, LoadingOverlay,
  LoadingPage, EmptyState, ErrorState, Skeleton, SkeletonCard, SkeletonTable,
} from '../components/ui'
import {
  Search, Plus, Settings, Bell, User, Heart, Star, Trash2, Edit2, X, Check,
  ChevronDown, Filter, Download, MoreHorizontal, AlertCircle,
} from 'lucide-react'

const Showcase: React.FC = () => {
  return (
    <ToastProvider>
      <ShowcaseContent />
    </ToastProvider>
  )
}

const ShowcaseContent: React.FC = () => {
  const toast = useToast()
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [isDrawerOpen, setIsDrawerOpen] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [activeTab, setActiveTab] = useState('buttons')
  const [dropdownValue, setDropdownValue] = useState('')
  const [iconDropdownValue, setIconDropdownValue] = useState('')
  const [inputValue, setInputValue] = useState('')
  const [showLoading, setShowLoading] = useState(false)

  const tabs = [
    { id: 'buttons', label: 'Buttons' },
    { id: 'forms', label: 'Forms' },
    { id: 'feedback', label: 'Feedback' },
    { id: 'layout', label: 'Layout' },
    { id: 'overlays', label: 'Overlays' },
  ]

  const dropdownOptions = [
    { value: '1', label: 'Option 1' },
    { value: '2', label: 'Option 2' },
    { value: '3', label: 'Option 3' },
  ]

  const selectOptions = [
    { value: 'a', label: 'Choice A' },
    { value: 'b', label: 'Choice B' },
    { value: 'c', label: 'Choice C' },
  ]

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-gray-900">Component Showcase</h1>
        <p className="mt-1 text-sm text-gray-500">nativJournal Design System — Phase 1</p>
      </div>

      <Tabs tabs={tabs} activeTab={activeTab} onChange={setActiveTab} variant="underline" size="md" />

      <div className="mt-8">
        {activeTab === 'buttons' && (
          <div className="space-y-8">
            <Card>
              <CardHeader title="Button Variants" subtitle="All button style variants" />
              <CardContent>
                <div className="flex flex-wrap gap-3">
                  <Button variant="default">Default</Button>
                  <Button variant="primary">Primary</Button>
                  <Button variant="secondary">Secondary</Button>
                  <Button variant="outline">Outline</Button>
                  <Button variant="ghost">Ghost</Button>
                  <Button variant="danger">Danger</Button>
                  <Button variant="success">Success</Button>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader title="Button Sizes" subtitle="Extra small to large" />
              <CardContent>
                <div className="flex flex-wrap items-center gap-3">
                  <Button size="xs">XS</Button>
                  <Button size="sm">Small</Button>
                  <Button size="md">Medium</Button>
                  <Button size="lg">Large</Button>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader title="Button States" subtitle="Loading, disabled, with icons" />
              <CardContent>
                <div className="flex flex-wrap items-center gap-3">
                  <Button isLoading>Loading</Button>
                  <Button disabled>Disabled</Button>
                  <Button variant="primary" leftIcon={<Plus className="h-4 w-4" />}>With Icon</Button>
                  <Button variant="outline" rightIcon={<ChevronDown className="h-4 w-4" />}>Dropdown</Button>
                  <Button variant="primary" isLoading leftIcon={<Plus className="h-4 w-4" />}>Saving</Button>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader title="Icon Buttons" subtitle="Icon-only buttons with variants and sizes" />
              <CardContent>
                <div className="flex flex-wrap items-center gap-3">
                  <IconButton aria-label="Search"><Search className="h-5 w-5" /></IconButton>
                  <IconButton variant="primary" aria-label="Add"><Plus className="h-5 w-5" /></IconButton>
                  <IconButton variant="danger" aria-label="Delete"><Trash2 className="h-5 w-5" /></IconButton>
                  <IconButton variant="ghost" aria-label="Settings"><Settings className="h-5 w-5" /></IconButton>
                  <IconButton variant="primary" size="sm" aria-label="Bell"><Bell className="h-4 w-4" /></IconButton>
                  <IconButton variant="primary" size="lg" aria-label="User"><User className="h-6 w-6" /></IconButton>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader title="Badges" subtitle="Status indicators and labels" />
              <CardContent>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge>Default</Badge>
                  <Badge variant="primary">Primary</Badge>
                  <Badge variant="success">Success</Badge>
                  <Badge variant="danger">Danger</Badge>
                  <Badge variant="warning">Warning</Badge>
                  <Badge variant="info">Info</Badge>
                  <Badge variant="outline">Outline</Badge>
                  <Badge variant="primary" dot>With Dot</Badge>
                  <Badge variant="success" size="md">Medium</Badge>
                  <Badge variant="primary" size="xs">XS</Badge>
                  <Badge variant="primary" removable onRemove={() => toast.addToast({ title: 'Badge dismissed', variant: 'info' })}>Removable</Badge>
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {activeTab === 'forms' && (
          <div className="space-y-8">
            <Card>
              <CardHeader title="Inputs" subtitle="Text input fields with states" />
              <CardContent>
                <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                  <Input label="Default" placeholder="Enter text..." />
                  <Input label="With Value" value={inputValue} onChange={e => setInputValue(e.target.value)} placeholder="Type here..." />
                  <Input label="With Error" error="This field is required" placeholder="Invalid input" />
                  <Input label="Disabled" disabled placeholder="Cannot edit" />
                  <Input label="With Hint" hint="This is a helpful hint" placeholder="Enter..." />
                  <Input label="With Icon" leftIcon={<Search className="h-4 w-4" />} placeholder="Search..." />
                  <Input type="email" label="Email" placeholder="user@example.com" />
                  <Input type="number" label="Number" placeholder="0.00" />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader title="Select" subtitle="Native select dropdown" />
              <CardContent>
                <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                  <Select label="Basic Select" options={selectOptions} placeholder="Choose..." />
                  <Select label="With Error" options={selectOptions} error="Required field" />
                  <Select label="Filled Variant" options={selectOptions} variant="filled" placeholder="Choose..." />
                  <Select label="Disabled" options={selectOptions} disabled />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader title="Dropdown" subtitle="Custom dropdown component" />
              <CardContent>
                <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                  <Dropdown
                    label="Basic Dropdown"
                    options={dropdownOptions}
                    value={dropdownValue}
                    onChange={setDropdownValue}
                    placeholder="Select option..."
                  />
                  <Dropdown
                    label="With Icons"
                    options={[
                      { value: '1', label: 'Edit', icon: <Edit2 className="h-4 w-4" /> },
                      { value: '2', label: 'Delete', icon: <Trash2 className="h-4 w-4" /> },
                      { value: '3', label: 'Star', icon: <Star className="h-4 w-4" /> },
                    ]}
                    value={iconDropdownValue}
                    onChange={setIconDropdownValue}
                    placeholder="Choose action..."
                  />
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {activeTab === 'feedback' && (
          <div className="space-y-8">
            <Card>
              <CardHeader title="Loading States" subtitle="Spinners and loading indicators" />
              <CardContent>
                <div className="flex flex-wrap items-center gap-6">
                  <div className="text-center"><Spinner size="xs" /><p className="mt-2 text-xs text-gray-500">XS</p></div>
                  <div className="text-center"><Spinner size="sm" /><p className="mt-2 text-xs text-gray-500">SM</p></div>
                  <div className="text-center"><Spinner size="md" /><p className="mt-2 text-xs text-gray-500">MD</p></div>
                  <div className="text-center"><Spinner size="lg" /><p className="mt-2 text-xs text-gray-500">LG</p></div>
                  <div className="text-center"><Spinner size="xl" /><p className="mt-2 text-xs text-gray-500">XL</p></div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader title="Empty State" subtitle="When there is no data to display" />
              <CardContent>
                <EmptyState
                  title="No trades found"
                  description="Get started by adding your first trade to the journal."
                  action={{ label: 'Add Trade', onClick: () => toast.addToast({ title: 'Action clicked', variant: 'info' }) }}
                />
              </CardContent>
            </Card>

            <Card>
              <CardHeader title="Error State" subtitle="When something goes wrong" />
              <CardContent>
                <ErrorState
                  title="Failed to load trades"
                  description="We couldn't fetch your trade data. Check your connection and try again."
                  onRetry={() => toast.addToast({ title: 'Retrying...', variant: 'info' })}
                />
              </CardContent>
            </Card>

            <Card>
              <CardHeader title="Skeleton Loaders" subtitle="Content placeholders while loading" />
              <CardContent>
                <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                  <div>
                    <p className="mb-2 text-sm font-medium text-gray-700">Skeleton Card</p>
                    <SkeletonCard />
                  </div>
                  <div>
                    <p className="mb-2 text-sm font-medium text-gray-700">Skeleton Table</p>
                    <SkeletonTable rows={4} cols={4} />
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader title="Toast Notifications" subtitle="Click to trigger different toast types" />
              <CardContent>
                <div className="flex flex-wrap gap-3">
                  <Button variant="success" size="sm" onClick={() => toast.addToast({ title: 'Success!', description: 'Operation completed successfully.', variant: 'success' })}>Success</Button>
                  <Button variant="danger" size="sm" onClick={() => toast.addToast({ title: 'Error!', description: 'Something went wrong.', variant: 'error' })}>Error</Button>
                  <Button variant="outline" size="sm" onClick={() => toast.addToast({ title: 'Warning', description: 'Please review before continuing.', variant: 'warning' })}>Warning</Button>
                  <Button variant="default" size="sm" onClick={() => toast.addToast({ title: 'Info', description: 'Here is some information.', variant: 'info' })}>Info</Button>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader title="Loading Overlay" subtitle="Overlay on top of content" />
              <CardContent>
                <LoadingOverlay isLoading={showLoading} message="Processing...">
                  <div className="rounded-lg border border-gray-200 p-6 text-center">
                    <p className="text-sm text-gray-600">This is the content underneath the loading overlay.</p>
                  </div>
                </LoadingOverlay>
                <Button className="mt-4" size="sm" variant="outline" onClick={() => { setShowLoading(true); setTimeout(() => setShowLoading(false), 2000); }}>
                  Toggle Overlay (2s)
                </Button>
              </CardContent>
            </Card>

            <Card>
              <CardHeader title="Tooltip" subtitle="Hover over elements to see tooltips" />
              <CardContent>
                <div className="flex flex-wrap items-center gap-4">
                  <Tooltip content="This is a tooltip">
                    <Button variant="outline" size="sm">Hover me</Button>
                  </Tooltip>
                  <Tooltip content="Delete this item" position="bottom">
                    <IconButton variant="danger" size="sm" aria-label="Delete"><Trash2 className="h-4 w-4" /></IconButton>
                  </Tooltip>
                  <Tooltip content="Star this item" position="right">
                    <IconButton variant="ghost" size="sm" aria-label="Star"><Star className="h-4 w-4" /></IconButton>
                  </Tooltip>
                  <Tooltip content="Add to favorites" position="left">
                    <IconButton variant="ghost" size="sm" aria-label="Favorite"><Heart className="h-4 w-4" /></IconButton>
                  </Tooltip>
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {activeTab === 'layout' && (
          <div className="space-y-8">
            <Card>
              <CardHeader title="Card Variants" subtitle="Different card styles" />
              <CardContent>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <Card variant="default" padding="md"><p className="text-sm">Default Card</p></Card>
                  <Card variant="bordered" padding="md"><p className="text-sm">Bordered Card</p></Card>
                  <Card variant="elevated" padding="md"><p className="text-sm">Elevated Card</p></Card>
                  <Card variant="interactive" padding="md"><p className="text-sm">Interactive Card</p></Card>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader title="Card Paddings" subtitle="Different padding sizes" />
              <CardContent>
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                  <Card padding="sm"><p className="text-sm">Small</p></Card>
                  <Card padding="md"><p className="text-sm">Medium</p></Card>
                  <Card padding="lg"><p className="text-sm">Large</p></Card>
                  <Card padding="none"><div className="p-3"><p className="text-sm">None</p></div></Card>
                </div>
              </CardContent>
            </Card>

            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              <Card variant="elevated">
                <CardHeader title="With Header" subtitle="Card subtitle text" action={<IconButton variant="ghost" size="sm" aria-label="More" onClick={() => toast.addToast({ title: 'More options', variant: 'info' })}><MoreHorizontal className="h-4 w-4" /></IconButton>} />
                <CardContent><p className="text-sm text-gray-600">Card content goes here. This demonstrates the header, content, and footer structure.</p></CardContent>
                <CardFooter>
                  <Button size="sm" variant="ghost" onClick={() => toast.addToast({ title: 'Cancelled', variant: 'info' })}>Cancel</Button>
                  <Button size="sm" variant="primary" onClick={() => toast.addToast({ title: 'Saved!', variant: 'success' })}>Save</Button>
                </CardFooter>
              </Card>
            </div>
          </div>
        )}

        {activeTab === 'overlays' && (
          <div className="space-y-8">
            <Card>
              <CardHeader title="Modal" subtitle="Dialog overlay component" />
              <CardContent>
                <div className="flex flex-wrap gap-3">
                  <Button variant="primary" onClick={() => setIsModalOpen(true)}>Open Modal</Button>
                  <Button variant="outline" onClick={() => setIsDrawerOpen(true)}>Open Drawer</Button>
                </div>
              </CardContent>
            </Card>

            <Modal
              isOpen={isModalOpen}
              onClose={() => setIsModalOpen(false)}
              title="Example Modal"
              description="This is a modal dialog with a title, description, and footer actions."
              footer={
                <>
                  <Button variant="ghost" size="sm" onClick={() => setIsModalOpen(false)}>Cancel</Button>
                  <Button variant="primary" size="sm" onClick={() => { setIsModalOpen(false); toast.addToast({ title: 'Confirmed!', variant: 'success' }); }}>Confirm</Button>
                </>
              }
            >
              <p className="text-sm text-gray-600">This is the modal body content. You can put any content here including forms, text, or other components.</p>
            </Modal>

            <Drawer
              isOpen={isDrawerOpen}
              onClose={() => setIsDrawerOpen(false)}
              title="Example Drawer"
              description="This slides in from the right side."
              footer={
                <>
                  <Button variant="ghost" size="sm" onClick={() => setIsDrawerOpen(false)}>Close</Button>
                  <Button variant="primary" size="sm" onClick={() => { setIsDrawerOpen(false); toast.addToast({ title: 'Saved!', variant: 'success' }); }}>Save</Button>
                </>
              }
            >
              <p className="text-sm text-gray-600">Drawer content goes here. This is useful for detail views or forms that don't need a full page.</p>
            </Drawer>
          </div>
        )}
      </div>
    </div>
  )
}

export default Showcase