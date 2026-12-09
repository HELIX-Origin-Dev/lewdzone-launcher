import React from 'react';
import ReactDOM from 'react-dom/client';
import './styles/global.scss';
import { App } from './App';

async function bootstrap(): Promise<void> {
  if (!window.lz) {
    const { installCapacitorBridge } = await import('./platform/capacitorBridge');
    installCapacitorBridge();
  }

  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
}

void bootstrap();
