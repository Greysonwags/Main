import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './index.css';
import { StoreProvider } from './state/store';
import { ToastProvider } from './state/toasts';
import { WriterProvider } from './state/writer';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StoreProvider>
      <WriterProvider>
        <ToastProvider>
          <App />
        </ToastProvider>
      </WriterProvider>
    </StoreProvider>
  </StrictMode>,
);
