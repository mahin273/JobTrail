import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { ErrorBoundary } from "../components/ErrorBoundary.js";
import { ToastProvider } from "../components/Toast.js";
import { AnalyticsPage } from "../features/analytics/AnalyticsPage.js";
import { AuthProvider, useAuth } from "../features/auth/AuthProvider.js";
import { LoginPage } from "../features/auth/LoginPage.js";
import { BoardPage } from "../features/board/BoardPage.js";
import { CalendarPage } from "../features/calendar/CalendarPage.js";
import { CapturePage } from "../features/capture/CapturePage.js";
import { CompaniesPage } from "../features/companies/CompaniesPage.js";
import { ContactsPage } from "../features/contacts/ContactsPage.js";
import { ApplicationDetailPage } from "../features/detail/ApplicationDetailPage.js";
import { DocumentsPage } from "../features/documents/DocumentsPage.js";
import { HomePage } from "../features/home/HomePage.js";
import { ImportExportPage } from "../features/import/ImportExportPage.js";
import { LandingPage } from "../features/landing/LandingPage.js";
import { SettingsPage } from "../features/settings/SettingsPage.js";
import { TablePage } from "../features/table/TablePage.js";
import { AppShell } from "./AppShell.js";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
    },
  },
});

function ProtectedRoutes() {
  const { user, booting } = useAuth();
  const location = useLocation();

  if (booting) {
    return (
      <div className="min-h-screen bg-black text-[#FAFAFA] flex items-center justify-center p-6">
        <div className="w-full max-w-sm space-y-3">
          <div className="h-4 w-32 animate-pulse rounded bg-zinc-900" />
          <div className="h-24 animate-pulse rounded-lg border border-zinc-800 bg-zinc-950" />
        </div>
      </div>
    );
  }

  if (!user) {
    if (location.pathname === "/") {
      return <LandingPage />;
    }
    const next = `${location.pathname}${location.search}`;
    return <Navigate to={`/login?next=${encodeURIComponent(next)}`} replace />;
  }

  return (
    <AppShell>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={location.pathname}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
        >
          <Routes location={location}>
            <Route path="/" element={<HomePage />} />
            <Route path="/board" element={<BoardPage />} />
            <Route path="/applications" element={<TablePage />} />
            <Route path="/applications/:id" element={<ApplicationDetailPage />} />
            <Route path="/calendar" element={<CalendarPage />} />
            <Route path="/analytics" element={<AnalyticsPage />} />
            <Route path="/companies" element={<CompaniesPage />} />
            <Route path="/contacts" element={<ContactsPage />} />
            <Route path="/documents" element={<DocumentsPage />} />
            <Route path="/import" element={<ImportExportPage />} />
            <Route path="/capture" element={<CapturePage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </motion.div>
      </AnimatePresence>
    </AppShell>
  );
}

function NotFoundPage() {
  return (
    <div className="jt-panel rounded-lg p-8 text-center">
      <h1 className="text-lg font-semibold">404 — Page not found</h1>
      <p className="mt-1 text-sm text-[#A1A1AA]">That route does not exist.</p>
    </div>
  );
}

export function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ErrorBoundary>
        <QueryClientProvider client={queryClient}>
          <ToastProvider>
            <BrowserRouter>
              <AuthProvider>
                <Routes>
                  <Route path="/login" element={<LoginPage />} />
                  <Route path="/welcome" element={<LandingPage />} />
                  <Route path="/*" element={<ProtectedRoutes />} />
                </Routes>
              </AuthProvider>
            </BrowserRouter>
          </ToastProvider>
        </QueryClientProvider>
      </ErrorBoundary>
    </MotionConfig>
  );
}
