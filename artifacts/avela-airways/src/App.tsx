import { type ReactNode, useEffect } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MotionConfig } from 'framer-motion';
import { ErrorBoundary } from '@/components/error-boundary';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import NotFound from '@/pages/not-found';
import { Route, Switch, useLocation, Router as WouterRouter } from 'wouter';
import { Layout } from '@/components/layout';
import Home from '@/pages/home';
import Flights from '@/pages/flights';
import Booking from '@/pages/booking';
import Trips from '@/pages/trips';
import TicketPage from '@/pages/ticket';
import Destinations from '@/pages/destinations';
import Help from '@/pages/help';
import AuthPage from '@/pages/auth';
import { AuthProvider } from '@/lib/auth-context';

const queryClient = new QueryClient();

function ScrollTop() {
  const [location] = useLocation();
  useEffect(() => {
    if (!window.location.hash) window.scrollTo(0, 0);
  }, [location]);
  return null;
}

function Router() {
  return (
    <Layout>
      <ScrollTop />
      <RoutedErrorBoundary>
        <Switch>
          <Route path="/" component={Home} />
          <Route path="/flights" component={Flights} />
          <Route path="/booking" component={Booking} />
          <Route path="/trips" component={Trips} />
          <Route path="/ticket/:reference" component={TicketPage} />
          <Route path="/destinations" component={Destinations} />
          <Route path="/saved-destinations" component={Destinations} />
          <Route path="/help" component={Help} />
          <Route path="/auth" component={AuthPage} />
          <Route component={NotFound} />
        </Switch>
      </RoutedErrorBoundary>
    </Layout>
  );
}

function RoutedErrorBoundary({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  return <ErrorBoundary resetKey={location}>{children}</ErrorBoundary>;
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MotionConfig reducedMotion="user">
          <TooltipProvider>
            <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}>
              <Router />
            </WouterRouter>
            <Toaster />
          </TooltipProvider>
        </MotionConfig>
      </AuthProvider>
    </QueryClientProvider>
  );
}

export default App;
