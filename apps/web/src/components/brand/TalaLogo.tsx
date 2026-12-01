import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import talaLogoBadge from '../../assets/tala-logo-badge.png';
import talaLogoLight from '../../assets/tala-logo-light.png';
import talaLogoTransparent from '../../assets/tala-logo.png';
import './brand.css';

interface TalaLogoProps {
  size?: number;
  variant?: 'medallion' | 'floating';
  animated?: boolean;
  interactive?: boolean;
  glow?: boolean;
  className?: string;
  alt?: string;
  onClick?: () => void;
}

export const TalaLogo: React.FC<TalaLogoProps> = ({
  size = 40,
  variant = 'medallion',
  animated = false,
  interactive = false,
  glow = false,
  className = '',
  alt = 'TALA',
  onClick,
}) => {
  const { theme } = useApp();
  const [pulseKey, setPulseKey] = useState(0);

  const src =
    variant === 'floating'
      ? theme === 'light'
        ? talaLogoLight
        : talaLogoTransparent
      : theme === 'light'
        ? talaLogoLight
        : talaLogoBadge;

  const handleClick = () => {
    setPulseKey((k) => k + 1);
    onClick?.();
  };

  const classes = [
    'tala-logo-frame',
    variant === 'floating' ? 'tala-logo-frame--floating' : '',
    glow ? 'tala-logo-frame--glow' : '',
    animated ? 'tala-logo-frame--animated' : '',
    interactive || onClick ? 'tala-logo-frame--interactive' : '',
    pulseKey > 0 ? 'tala-logo-frame--pulse-once' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      className={classes}
      style={{ width: size, height: size }}
      onClick={onClick || interactive ? handleClick : undefined}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
    >
      <div className="tala-logo-inner">
        <img
          src={src}
          alt={alt}
          className="tala-logo-img"
          draggable={false}
        />
        {(animated || interactive) && <span key={pulseKey} className="tala-logo-sheen" aria-hidden="true" />}
      </div>
    </div>
  );
};
