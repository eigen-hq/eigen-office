import { QueryClientProvider } from '@tanstack/react-query';
import { I18nProvider } from 'react-aria-components';
import { RouterProvider } from 'react-router/dom';
import { CallProvider } from '@/features/calls';
import { followAccountSwitches } from '@/lib/api';
import { createQueryClient } from './query-client';
import { router } from './router';
import { locale } from '@/lib/i18n';
import { Toaster } from '@/components/ui/sonner';

const queryClient = createQueryClient();
// Another tab switched accounts or signed out: this one follows.
followAccountSwitches();

const navigate = (to: string) => void router.navigate(to);

export function App() {
  return (
    // React Aria's pickers in the language chosen (days, months, Monday first, the 24-hour clock).
    <I18nProvider locale={locale}>
      <QueryClientProvider client={queryClient}>
        {/* Calls ring and go on on every page – around the router, not inside a route. */}
        <CallProvider navigate={navigate}>
          <RouterProvider router={router} />
        </CallProvider>
        {/* Every toast of every page shows here – above an open dialog too: React Aria's modals
            leave a top layer pressable and readable. */}
        <div data-react-aria-top-layer="">
          {/* Over a phone's bar at the lower edge (`--app-foot`). */}
          <Toaster
            offset={{ bottom: 'calc(24px + var(--app-foot))' }}
            mobileOffset={{ bottom: 'calc(16px + var(--app-foot))' }}
          />
        </div>
      </QueryClientProvider>
    </I18nProvider>
  );
}
