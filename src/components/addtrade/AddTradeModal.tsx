import React from 'react'
import TradeFormModal from './TradeFormModal'

interface AddTradeModalProps {
  onClose: () => void
}

/** Create-mode trade form. Edit mode lives in TradeFormModal (`mode="edit"`). */
const AddTradeModal: React.FC<AddTradeModalProps> = ({ onClose }) => (
  <TradeFormModal mode="create" onClose={onClose} />
)

export default AddTradeModal
