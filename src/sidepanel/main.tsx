import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '@/app/App';
import { createAppServices } from '@/app/bootstrap';
import { AppServicesProvider } from '@/shared/services/app-services';
import '@/styles/globals.css';

const container = document.getElementById('root');
if (container === null) {
  throw new Error('PixelSync Inspector could not find the #root element.');
}

const services = createAppServices();

createRoot(container).render(
  <StrictMode>
    <AppServicesProvider services={services}>
      <App />
    </AppServicesProvider>
  </StrictMode>,
);
