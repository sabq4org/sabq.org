import React from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from '../../client/src/lib/queryClient';
import { Toaster } from '../../client/src/components/ui/toaster';
import SystemSettings from '../../client/src/pages/SystemSettings';
import { LanguageProvider } from '../../client/src/contexts/LanguageContext';
import { LiveRegionProvider } from '../../client/src/contexts/LiveRegionContext';
import '../../client/src/index.css';

createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={queryClient}>
    <LanguageProvider><LiveRegionProvider>
      <SystemSettings />
      <Toaster />
    </LiveRegionProvider></LanguageProvider>
  </QueryClientProvider>,
);
