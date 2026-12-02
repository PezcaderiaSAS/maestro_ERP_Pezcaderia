// src/main.tsx
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { LoggableDataService, initLogger } from './lib/consoleLogger';
import { LocalDataService } from './services/LocalDataService';
import { setInventoryDataService } from './store/useInventoryStore';
import { setPurchaseDataService } from './store/usePurchaseStore';
import { setEventDataService } from './store/useEventStore';
import { setOrderDataService } from './store/useOrderStore';
import { setClientDataService } from './store/useClientStore';
import { setSupplierDataService } from './store/useSupplierStore';
import { setCategoryDataService } from './store/useCategoryStore';
import { setDriverDataService } from './store/useDriverStore';
import { setEmployeeDataService } from './store/useEmployeeStore';
import { setExpenseDataService } from './store/useExpenseStore';
import { setDynamicFieldDataService } from './store/useDynamicFieldStore';
import { setARDataService } from './store/useARStore';
import { setReturnDataService } from './store/useReturnStore';
import { setWarehouseDataService } from './store/useWarehouseStore';
import { setIntegrationDataService } from './store/useIntegrationStore';
import { setCashDataService } from './store/useCashStore';
import { setMovementDataService } from './store/useMovementStore';

import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from './lib/queryClient';
import { usePwaStore } from './store/usePwaStore';

initLogger();

// Inicialización controlada del Service Worker y listeners PWA
if (typeof window !== 'undefined') {
  usePwaStore.getState().initPwaListeners();
}

if (import.meta.env.DEV || localStorage.getItem('debug')) {
  const wrapped = new LoggableDataService(new LocalDataService());
  setInventoryDataService(wrapped);
  setPurchaseDataService(wrapped);
  setEventDataService(wrapped);
  setOrderDataService(wrapped);
  setClientDataService(wrapped);
  setSupplierDataService(wrapped);
  setCategoryDataService(wrapped);
  setDriverDataService(wrapped);
  setEmployeeDataService(wrapped);
  setExpenseDataService(wrapped);
  setDynamicFieldDataService(wrapped);
  setARDataService(wrapped);
  setReturnDataService(wrapped);
  setWarehouseDataService(wrapped);
  setIntegrationDataService(wrapped);
  setCashDataService(wrapped);
  setMovementDataService(wrapped);
}

const initTelemetryDeferred = async () => {
  try {
    const [Sentry, { default: LogRocket }, { default: setupLogRocketReact }] = await Promise.all([
      import('@sentry/react'),
      import('logrocket'),
      import('logrocket-react'),
    ]);

    Sentry.init({
      dsn: "https://b9bccb14c98d597a78ab0da5af1d66be@o4512204356780032.ingest.us.sentry.io/4512204361564160",
      integrations: [
        Sentry.browserTracingIntegration(),
        Sentry.replayIntegration(),
      ],
      tracesSampleRate: 1.0,
      replaysSessionSampleRate: 0.1,
      replaysOnErrorSampleRate: 1.0,
    });

    LogRocket.init('dlunqp/maestro_erp');
    setupLogRocketReact();
  } catch (err) {
    console.warn('[Telemetry] Error en inicialización diferida:', err);
  }
};

if (typeof window !== 'undefined') {
  const ric = (window as any).requestIdleCallback as ((cb: () => void, opts?: { timeout: number }) => void) | undefined;
  if (typeof ric === 'function') {
    ric(() => {
      void initTelemetryDeferred();
    }, { timeout: 2500 });
  } else {
    window.setTimeout(() => {
      void initTelemetryDeferred();
    }, 1500);
  }
}

function ErrorButton() {
  // Solo se renderiza si se habilita explícitamente en desarrollo con VITE_ENABLE_DEBUG_BUTTON
  const showDebug = import.meta.env.DEV && import.meta.env.VITE_ENABLE_DEBUG_BUTTON === 'true';
  if (!showDebug) return null;

  return (
    <button
      onClick={() => {
        // Send a log before throwing the error
        console.info('User triggered test error', {
          action: 'test_error_button_click',
        });
        throw new Error('This is your first error!');
      }}
      className="fixed bottom-4 right-4 bg-red-600 text-white px-4 py-2 rounded-lg z-50 font-bold shadow-lg hover:bg-red-700"
    >
      Break the world
    </button>
  );
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
      <ErrorButton />
    </QueryClientProvider>
  </React.StrictMode>,
);
