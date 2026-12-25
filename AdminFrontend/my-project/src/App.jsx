import { lazy, Suspense, useEffect } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import Login from "./login/Login";
import ProtectedRoute from "./components/ProtectedRoute";

// Each page's code is a separate file, so the login screen shows sooner. Once
// signed in, all pages are fetched quietly in the background (PreloadPages), so
// opening one from the menu is instant.
const pageFiles = {
  HomeAnimation: () => import("./components/IntroAnimation/Home_animation"),
  EventsListPage: () => import("./Home/EventListPage"),
  CreateEventPage: () => import("./CreateEvent/Createeventpage"),
  EventDetailPage: () => import("./EventPage/EventDetailPage"),
  DashboardPage: () => import("./Dashboard/Dashboard"),
  AnalyticsPage: () => import("./Analytics/AnalyticsPage"),
  SettingsPage: () => import("./Settings/SettingsPage"),
  ForgotPassword: () => import("./login/ForgotPassword"),
  AdminsPage: () => import("./Admins/AdminsPage"),
  UsersListPage: () => import("./Users/UsersListPage"),
  CustomerDetailPage: () => import("./Users/CustomerDetailPage"),
  HeroManagementPage: () => import("./Heroes/HeroManagementPage"),
  BookingsPage: () => import("./Booking/BookingsPage"),
  UnpaidBookingsPage: () => import("./Booking/UnpaidBookingsPage"),
  LogsPage: () => import("./Logs/LogsPage"),
  TripsPage: () => import("./Trips/TripsPage"),
  MailboxPage: () => import("./Mailbox/MailboxPage"),
  FiltersPage: () => import("./Filters/FiltersPage"),
  TabManagerPage: () => import("./Tabs/TabManagerPage"),
  GuidesPage: () => import("./Guides/GuidesPage"),
  EnquiriesPage: () => import("./Enquiries/EnquiriesPage"),
  CouponsPage: () => import("./Coupons/CouponsPage"),
  ReviewsPage: () => import("./Reviews/ReviewsPage"),
  WaitlistPage: () => import("./Waitlist/WaitlistPage"),
  PartPaymentsPage: () => import("./PartPayments/PartPaymentsPage"),
  CancelRequestsPage: () => import("./CancelRequests/CancelRequestsPage"),
  CancelTripPage: () => import("./CancelTrip/CancelTripPage"),
  VendorsPage: () => import("./Vendors/VendorsPage"),
  DevelopmentPage: () => import("./Development/DevelopmentPage"),
  ServiceEditorPage: () => import("./Development/ServiceEditorPage"),
};
const HomeAnimation = lazy(pageFiles.HomeAnimation);
const EventsListPage = lazy(pageFiles.EventsListPage);
const CreateEventPage = lazy(pageFiles.CreateEventPage);
const EventDetailPage = lazy(pageFiles.EventDetailPage);
const DashboardPage = lazy(pageFiles.DashboardPage);
const AnalyticsPage = lazy(pageFiles.AnalyticsPage);
const SettingsPage = lazy(pageFiles.SettingsPage);
const ForgotPassword = lazy(pageFiles.ForgotPassword);
const AdminsPage = lazy(pageFiles.AdminsPage);
const UsersListPage = lazy(pageFiles.UsersListPage);
const CustomerDetailPage = lazy(pageFiles.CustomerDetailPage);
const HeroManagementPage = lazy(pageFiles.HeroManagementPage);
const BookingsPage = lazy(pageFiles.BookingsPage);
const UnpaidBookingsPage = lazy(pageFiles.UnpaidBookingsPage);
const LogsPage = lazy(pageFiles.LogsPage);
const TripsPage = lazy(pageFiles.TripsPage);
const MailboxPage = lazy(pageFiles.MailboxPage);
const FiltersPage = lazy(pageFiles.FiltersPage);
const TabManagerPage = lazy(pageFiles.TabManagerPage);
const GuidesPage = lazy(pageFiles.GuidesPage);
const EnquiriesPage = lazy(pageFiles.EnquiriesPage);
const CouponsPage = lazy(pageFiles.CouponsPage);
const ReviewsPage = lazy(pageFiles.ReviewsPage);
const WaitlistPage = lazy(pageFiles.WaitlistPage);
const PartPaymentsPage = lazy(pageFiles.PartPaymentsPage);
const CancelRequestsPage = lazy(pageFiles.CancelRequestsPage);
const CancelTripPage = lazy(pageFiles.CancelTripPage);
const VendorsPage = lazy(pageFiles.VendorsPage);
const DevelopmentPage = lazy(pageFiles.DevelopmentPage);
const ServiceEditorPage = lazy(pageFiles.ServiceEditorPage);

/** After sign-in, download every admin page's code while the browser is idle. */
function PreloadPages() {
  useEffect(() => {
    if (!localStorage.getItem("admin_token")) return undefined;
    let cancelled = false;
    const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 1500));
    const stopIdle = window.cancelIdleCallback || clearTimeout;
    const id = idle(async () => {
      for (const load of Object.values(pageFiles)) {
        if (cancelled) return;
        try { await load(); } catch { /* offline or new version: the page loads when opened */ }
      }
    }, { timeout: 4000 });
    return () => { cancelled = true; stopIdle(id); };
  }, []);
  return null;
}

function PageLoading() {
  return (
    <div className="flex min-h-screen items-center justify-center" role="status" aria-label="Loading">
      <span className="h-8 w-8 animate-spin rounded-full border-2 border-[#E3E8F0] border-t-[#0F3D91]" />
    </div>
  );
}

function App() {
  return (
    <BrowserRouter>
      <PreloadPages />
      <Suspense fallback={<PageLoading />}>
      <Routes>

        <Route path="/" element={
          <Login />}
        />

        <Route path="/forgot-password" element={<ForgotPassword />} />

        <Route
          path="/loading"
          element={
            <ProtectedRoute>
              <HomeAnimation />
            </ProtectedRoute>
          }
        />

        <Route path="/admin/dashboard" element={
          <ProtectedRoute>
            <DashboardPage />
          </ProtectedRoute>
        }
        />
        <Route path="/admin/home" element={
          <ProtectedRoute>
            <EventsListPage />
          </ProtectedRoute>
        }
        />

        <Route path="/admin/events" element={<Navigate to="/admin/home" replace />} />

        <Route path="/admin/events/:eventId/edit" element={
          <ProtectedRoute>
            <CreateEventPage />
          </ProtectedRoute>
        }
        />

        <Route path="/admin/events/new" element={
          <ProtectedRoute>
            <CreateEventPage />
          </ProtectedRoute>
        }
        />

        <Route path="/admin/events/:eventId" element={
          <ProtectedRoute>
            <EventDetailPage />
          </ProtectedRoute>
        }
        />
        <Route path="/admin/logs" element={
          <ProtectedRoute>
            <LogsPage />
          </ProtectedRoute>
        }
        />
        <Route path="/admin/bookings" element={
          <ProtectedRoute>
            <BookingsPage />
          </ProtectedRoute>
        }
        />
        <Route path="/admin/bookings/unpaid" element={
          <ProtectedRoute>
            <UnpaidBookingsPage />
          </ProtectedRoute>
        }
        />
        <Route path="/admin/enquiries" element={
          <ProtectedRoute>
            <EnquiriesPage />
          </ProtectedRoute>
        }
        />
        <Route path="/admin/reviews" element={
          <ProtectedRoute>
            <ReviewsPage />
          </ProtectedRoute>
        }
        />
        <Route path="/admin/waitlist" element={
          <ProtectedRoute>
            <WaitlistPage />
          </ProtectedRoute>
        }
        />
        <Route path="/admin/part-payments" element={
          <ProtectedRoute>
            <PartPaymentsPage />
          </ProtectedRoute>
        }
        />
        <Route path="/admin/cancel-trip" element={
          <ProtectedRoute>
            <CancelTripPage />
          </ProtectedRoute>
        }
        />
        <Route path="/admin/cancel-requests" element={
          <ProtectedRoute>
            <CancelRequestsPage />
          </ProtectedRoute>
        }
        />
        <Route path="/admin/coupons" element={
          <ProtectedRoute>
            <CouponsPage />
          </ProtectedRoute>
        }
        />
        <Route path="/admin/trips" element={
          <ProtectedRoute>
            <TripsPage />
          </ProtectedRoute>
        }
        />
        <Route path="/admin/mailbox" element={
          <ProtectedRoute>
            <MailboxPage />
          </ProtectedRoute>
        }
        />
        <Route path="/admin/tabs" element={
          <ProtectedRoute>
            <TabManagerPage />
          </ProtectedRoute>
        }
        />
        <Route path="/admin/filters" element={
          <ProtectedRoute>
            <FiltersPage />
          </ProtectedRoute>
        }
        />
        <Route path="/admin/development" element={
          <ProtectedRoute>
            <DevelopmentPage />
          </ProtectedRoute>
        }
        />
        <Route path="/admin/development/:id" element={
          <ProtectedRoute>
            <ServiceEditorPage />
          </ProtectedRoute>
        }
        />
        <Route path="/admin/guides" element={
          <ProtectedRoute>
            <GuidesPage />
          </ProtectedRoute>
        }
        />
        <Route path="/admin/vendors" element={
          <ProtectedRoute>
            <VendorsPage />
          </ProtectedRoute>
        }
        />
        <Route path="/admin/analytics" element={
          <ProtectedRoute>
            <AnalyticsPage />
          </ProtectedRoute>
        }
        />
        <Route path="/admin/heroes" element={
          <ProtectedRoute>
            <HeroManagementPage />
          </ProtectedRoute>
        }
        />

        <Route path="/admin/settings" element={
          <ProtectedRoute>
            <SettingsPage />
          </ProtectedRoute>
        }
        />

        <Route path="/admin/users" element={
          <ProtectedRoute>
            <UsersListPage />
          </ProtectedRoute>
        }
        />

        <Route path="/admin/users/:userId" element={
          <ProtectedRoute>
            <CustomerDetailPage />
          </ProtectedRoute>
        }
        />


        <Route path="/admin/admins" element={
          <ProtectedRoute>
            <AdminsPage />
          </ProtectedRoute>
        }
        />

        <Route path="*" element={<Navigate to="/admin/home" replace />} />
      </Routes>
      </Suspense>
    </BrowserRouter>
  );
}

export default App;