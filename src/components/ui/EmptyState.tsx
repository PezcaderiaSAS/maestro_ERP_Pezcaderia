import React from 'react';

export interface EmptyStateAction {
  label: string;
  onClick: () => void;
  icon?: React.ReactNode;
  testId?: string;
}

export interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  subtitle?: string;
  primaryAction?: EmptyStateAction;
  secondaryAction?: EmptyStateAction;
  className?: string;
  testId?: string;
}

const DefaultEmptySvg: React.FC = () => (
  <svg
    className="w-8 h-8 text-slate-400"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.5}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
    <path d="m3.3 7 8.7 5 8.7-5" />
    <path d="M12 22V12" />
  </svg>
);

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  subtitle,
  primaryAction,
  secondaryAction,
  className = '',
  testId = 'empty-state',
}) => {
  return (
    <div
      data-testid={testId}
      className={`bg-slate-800/40 border border-white/10 rounded-2xl p-10 sm:p-12 text-center flex flex-col items-center justify-center ${className}`}
    >
      <div
        aria-hidden="true"
        data-testid={`${testId}-icon`}
        className="w-16 h-16 rounded-full bg-slate-800/80 border border-white/10 flex items-center justify-center mb-4 opacity-50"
      >
        {icon ?? <DefaultEmptySvg />}
      </div>
      <h3 className="text-lg font-bold text-white mb-1.5">{title}</h3>
      {subtitle && <p className="text-sm text-slate-400 max-w-md mb-6">{subtitle}</p>}
      {(primaryAction || secondaryAction) && (
        <div className="flex flex-wrap items-center justify-center gap-3">
          {primaryAction && (
            <button
              type="button"
              data-testid={primaryAction.testId}
              onClick={primaryAction.onClick}
              className="px-5 py-2.5 min-h-[44px] rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-sm transition-all cursor-pointer inline-flex items-center justify-center gap-2"
            >
              {primaryAction.icon}
              {primaryAction.label}
            </button>
          )}
          {secondaryAction && (
            <button
              type="button"
              data-testid={secondaryAction.testId}
              onClick={secondaryAction.onClick}
              className="px-5 py-2.5 min-h-[44px] rounded-xl border border-slate-600 bg-transparent text-slate-200 hover:bg-slate-800/60 font-semibold text-sm transition-all cursor-pointer inline-flex items-center justify-center gap-2"
            >
              {secondaryAction.icon}
              {secondaryAction.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
};
