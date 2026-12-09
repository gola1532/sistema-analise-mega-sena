import React from 'react';
import { pad2 } from '../lib/megasenaEngine';

interface DezenaBallProps {
  value: number;
  variant?: 'emerald' | 'gold' | 'neutral' | 'muted';
  size?: 'sm' | 'md' | 'lg';
}

export const DezenaBall: React.FC<DezenaBallProps> = ({
  value,
  variant = 'emerald',
  size = 'md',
}) => {
  const sizeClasses =
    size === 'sm'
      ? 'w-7 h-7 text-xs'
      : size === 'lg'
      ? 'w-11 h-11 text-base'
      : 'w-9 h-9 text-sm';

  const variantClasses =
    variant === 'gold'
      ? 'bg-[#d4af37]/15 border-[#d4af37]/60 text-[#f3d675]'
      : variant === 'neutral'
      ? 'bg-[#121c18] border-[#263830] text-slate-200'
      : variant === 'muted'
      ? 'bg-[#0b110f] border-[#1b2822] text-slate-500'
      : 'bg-emerald-500/15 border-emerald-500/45 text-emerald-300';

  return (
    <span
      className={`inline-flex items-center justify-center rounded-full border font-mono font-semibold tabular-nums select-none transition-colors ${sizeClasses} ${variantClasses}`}
    >
      {pad2(value)}
    </span>
  );
};
