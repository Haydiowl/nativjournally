import React from 'react'
import PageHeader from '../../components/PageHeader'
import SectionCard from '../../components/dashboard/SectionCard'
import EmptyState from '../../components/ui/EmptyState'

/**
 * Shared stub for admin modules that arrive in a later phase (PRD Phase 1
 * §3: "clearly indicate that a later phase has not yet implemented them.
 * Never create dead links"). Every admin nav item resolves to a route —
 * either the implemented Overview or this honest placeholder.
 */
const AdminStubPage: React.FC<{
  /** Sidebar label of the module, e.g. "Users". */
  title: string
  /** What the module will do when implemented (drives the expectation). */
  planned: string
}> = ({ title, planned }) => (
  <div>
    <PageHeader title={title} subtitle="Monovies Admin Panel" />
    <SectionCard title={`${title} module`} subtitle="This module has not been implemented yet.">
      <EmptyState
        title="Arrives in a later phase"
        description={planned}
      />
    </SectionCard>
  </div>
)

export default AdminStubPage
