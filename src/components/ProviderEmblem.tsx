import React from 'react';
import { Mail } from 'lucide-react';
import type { EmailProvider } from '../types/inbox';

interface ProviderEmblemProps {
  provider: EmailProvider;
  size?: number;
}

export const ProviderEmblem: React.FC<ProviderEmblemProps> = ({ provider, size = 36 }) => {
  if (provider === 'gmail') {
    return (
      <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" className="shrink-0">
        <path fill="#4285F4" d="M6 39V17.5l10 7.5V39H9.5A3.5 3.5 0 0 1 6 35.5z" />
        <path fill="#34A853" d="M42 39V17.5l-10 7.5V39h6.5a3.5 3.5 0 0 0 3.5-3.5z" />
        <path fill="#FBBC05" d="M32 25l10-7.5V13a3.5 3.5 0 0 0-5.6-2.8L32 13.5z" />
        <path fill="#EA4335" d="M16 25l8 6 8-6V13.5l-8 6-8-6z" />
        <path fill="#C5221F" d="M6 17.5l10 7.5V13.5l-4.4-3.3A3.5 3.5 0 0 0 6 13z" />
      </svg>
    );
  }

  if (provider === 'yahoo') {
    return (
      <div
        style={{ width: size, height: size }}
        className="shrink-0 rounded-lg bg-[#6001D2] text-white flex items-center justify-center font-bold text-sm tracking-tight"
      >
        Y!
      </div>
    );
  }

  if (provider === 'zoho') {
    return (
      <div
        style={{ width: size, height: size }}
        className="shrink-0 rounded-lg bg-[#E42527] text-white flex items-center justify-center font-bold text-sm"
      >
        Z
      </div>
    );
  }

  if (provider === 'yandex') {
    return (
      <div
        style={{ width: size, height: size }}
        className="shrink-0 rounded-lg bg-[#FC3F1D] text-white flex items-center justify-center font-bold text-sm"
      >
        Ya
      </div>
    );
  }

  if (provider === 'aol') {
    return (
      <div
        style={{ width: size, height: size }}
        className="shrink-0 rounded-lg bg-[#0F172A] text-white flex items-center justify-center font-bold text-xs tracking-tight"
      >
        Aol
      </div>
    );
  }

  return (
    <div
      style={{ width: size, height: size }}
      className="shrink-0 rounded-lg bg-slate-700 text-white flex items-center justify-center"
    >
      <Mail className="w-4 h-4" />
    </div>
  );
};
