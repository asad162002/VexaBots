'use client';

interface SpinnerProps {
  size?: 'sm' | 'md' | 'lg';
}

/** Console spinner: a rotating square, since nothing in this UI is round. */
export default function Spinner({ size = 'md' }: SpinnerProps) {
  const sizeClasses = {
    sm: 'w-3.5 h-3.5',
    md: 'w-5 h-5',
    lg: 'w-7 h-7',
  };

  return (
    <div
      className={`animate-spin rounded-[2px] border-2 border-border border-t-primary ${sizeClasses[size]}`}
    />
  );
}
