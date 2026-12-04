import { lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import Login from "./login/Login";
import ProtectedRoute from "./components/ProtectedRoute";

// Every other page loads only when it is opened, so the login screen and the
// first page show sooner.
const HomeAnimation = lazy(() => import("./components/IntroAnimation/Home_animation"));
const EventsListPage = lazy(() => import("./Home/EventListPage"));
const CreateEventPage = lazy(() => import("./CreateEvent/Createeventpage"));
const EventDetailPage = lazy(() => import("./EventPage/EventDetailPage"));
const DashboardPage = lazy(() => import("./Dashboard/Dashboard"));
const ComingSoonPage = lazy(() => import("./components/ComingSoonPage"));
const AnalyticsPage = lazy(() => import("./Analytics/AnalyticsPage"));
const SettingsPage = lazy(() => import("./Settings/SettingsPage"));
const ForgotPassword = lazy(() => import("./login/ForgotPassword"));
const AdminsPage = lazy(() => import("./Admins/AdminsPage"));
const UsersListPage = lazy(() => import("./Users/UsersListPage"));
const HeroManagementPage = lazy(() => import("./Heroes/HeroManagementPage"));
const BookingsPage = lazy(() => import("./Booking/BookingsPage"));
const LogsPage = lazy(() => import("./Logs/LogsPage"));
const TripsPage = lazy(() => import("./Trips/TripsPage"));
const FiltersPage = lazy(() => import("./Filters/FiltersPage"));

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
        <Route path="/admin/trips" element={
          <ProtectedRoute>
            <TripsPage />
          </ProtectedRoute>
        }
        />
        <Route path="/admin/filters" element={
          <ProtectedRoute>
            <FiltersPage />
          </ProtectedRoute>
        }
        />
        <Route path="/admin/guides" element={
          <ProtectedRoute>
            <ComingSoonPage pageName="Guides" />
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