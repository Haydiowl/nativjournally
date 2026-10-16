import React from 'react'
import { useParams, useNavigate, Navigate } from 'react-router-dom'
import { useApp } from '../context/AppContext'
import TradeDetails from './TradeDetails'
import TradeFormModal from '../components/addtrade/TradeFormModal'

const EditTrade: React.FC = () => {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { trades } = useApp()
  const trade = trades.find(t => t.id === id)

  if (!trade) {
    return <Navigate to="/journal" replace />
  }

  const close = () => navigate(`/trade/${trade.id}`)

  return (
    <>
      <div aria-hidden="true" className="pointer-events-none">
        <TradeDetails />
      </div>
      <TradeFormModal mode="edit" initialTrade={trade} onClose={close} />
    </>
  )
}

export default EditTrade
