import React, { useState } from 'react'

interface BrokerLogoProps {
  name: string
  logo?: string
  className?: string
}

/**
 * Broker mark for the Broker / Exchange Sync cards.
 *
 * The initials tile is always rendered as the base layer, so a missing, slow or
 * failed logo image degrades to a clean monogram instead of leaving an empty
 * hole in the card (§5). When the image does load it is painted on top.
 */
const BrokerLogo: React.FC<BrokerLogoProps> = ({ name, logo, className = '' }) => {
  const [failed, setFailed] = useState(false)

  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(w => w[0])
    .join('')
    .toUpperCase()

  const showImage = !!logo && !failed

  return (
    <span className={`relative flex shrink-0 items-center justify-center ${className}`}>
      <span
        aria-hidden="true"
        className="absolute inset-0 flex items-center justify-center rounded-md bg-elevated text-sm font-semibold text-primary-400"
      >
        {initials}
      </span>
      {showImage && (
        <img
          src={logo}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          className="absolute inset-0 h-full w-full rounded-md object-contain"
        />
      )}
    </span>
  )
}

export default BrokerLogo
