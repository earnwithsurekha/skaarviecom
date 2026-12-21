'use client';

import { Provider } from 'react-redux';
import { PersistGate } from 'redux-persist/integration/react';
import { Toaster } from 'react-hot-toast';
import { store, persistor } from '@/store';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { SessionProvider } from '@/contexts/SessionContext';
import LiveSupportChat from '@/components/LiveSupportChat';
import PushNotificationManager from '@/components/PushNotificationManager';

export function Providers({ children }) {
  return (
    <Provider store={store}>
      <PersistGate loading={null} persistor={persistor}>
        <ThemeProvider>
          <SessionProvider>
            {children}
            <PushNotificationManager />
            <Toaster
              position="top-right"
              toastOptions={{
              duration: 4000,
              style: {
                background: 'rgb(var(--color-surface))',
                color: 'rgb(var(--color-text))',
                border: '1px solid rgb(var(--color-border))',
                padding: '16px',
                borderRadius: '12px',
                boxShadow: '0 12px 30px -12px rgba(30, 18, 50, 0.3)',
              },
              success: {
                duration: 3000,
                style: {
                  background: 'rgb(var(--color-success))',
                  color: '#ffffff',
                  border: 'none',
                },
                iconTheme: {
                  primary: '#ffffff',
                  secondary: 'rgb(var(--color-success))',
                },
              },
              error: {
                duration: 4000,
                style: {
                  background: 'rgb(var(--color-danger))',
                  color: '#ffffff',
                  border: 'none',
                },
                iconTheme: {
                  primary: '#ffffff',
                  secondary: 'rgb(var(--color-danger))',
                },
              },
            }}
          />
          <LiveSupportChat />
        </SessionProvider>
        </ThemeProvider>
      </PersistGate>
    </Provider>
  );
}
