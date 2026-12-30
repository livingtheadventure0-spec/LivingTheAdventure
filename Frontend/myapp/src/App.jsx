// App.jsx
import { lazy, Suspense } from 'react';
import './index.css';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom'
import Home from './components/Home/Home.jsx'
import { AuthProvider } from './context/AuthContext.jsx';
import BackButton from './components/Nav/BackButton.jsx';
import FirstPhoto from './first/FirstPhoto.jsx';
import PageMeta from './seo/PageMeta.jsx';
import LoginToSave from './components/Common/LoginToSave.jsx';

// Pages other than Home are downloaded only when visited.
const EventDetail = lazy(() => import('./components/EventDetails/EventDetail.jsx'));
const ViewAll = lazy(() => import('./components/View/ViewAll.jsx'));
const Departures = lazy(() => import('./components/View/Departures.jsx'));
const Auth = lazy(() => import('./Authentication/Auth.jsx'));
const Profile = lazy(() => import('./components/Profile/Profile.jsx'));
const PartnerDashboard = lazy(() => import('./components/Partner/PartnerDashboard.jsx'));
const AboutUs = lazy(() => import('./components/Legal/AboutUs.jsx'));
const ContactUs = lazy(() => import('./components/Legal/ContactUs.jsx'));
const PrivacyPolicyPage = lazy(() => import('./components/Legal/PrivacyPolicyPage.jsx'));
const TermsConditions = lazy(() => import('./components/Legal/TermsConditions.jsx'));
const RefundPolicy = lazy(() => import('./components/Legal/RefundPolicy.jsx'));
const HelpCenter = lazy(() => import('./components/Legal/HelpCenter.jsx'));
const NotFound = lazy(() => import('./components/Legal/NotFound.jsx'));
const RateTrip = lazy(() => import('./components/Reviews/RateTrip.jsx'));
const DevelopmentPage = lazy(() => import('./components/Development/DevelopmentPage.jsx'));
const TabPage = lazy(() => import('./tabs/TabPage.jsx'));
const ServicePage = lazy(() => import('./components/Development/ServicePage.jsx'));

function App() {
  return (
    <AuthProvider>
      <Router>
        <PageMeta />
        <BackButton />
        <LoginToSave />
        <Suspense fallback={<FirstPhoto />}>
        <Routes>
          <Route path="/" element={<Home heroType="home" />} />
          <Route path="/treks" element={<Home heroType="trek" />} />
          <Route path="/trips" element={<Home heroType="trip" />} />
          <Route path="/adventure-activity" element={<Home heroType="adventure" />} />
          <Route path="/peak-expedition" element={<Home heroType="peek" />} />
          {/* Tabs added in the admin's Tab manager, e.g. Camping */}
          <Route path="/explore/:slug" element={<TabPage />} />
          <Route path="/explore/:slug/:list" element={<TabPage />} />
          <Route path="/development" element={<DevelopmentPage />} />
          <Route path="/development/:slug" element={<ServicePage />} />
          {/* The page's old address, kept for links people already have */}
          <Route path="/park-development-design" element={<Navigate to="/development" replace />} />
          <Route path="/eventDetails/:id" element={<EventDetail />} />

          <Route path="/adventure" element={<ViewAll event_type="adventure" />} />
          <Route path="/trip" element={<ViewAll event_type="trip" />} />
          <Route path="/trek" element={<ViewAll event_type="trek" />} />
          <Route path="/peak" element={<ViewAll event_type="peak" />} />
          <Route path="/special_event" element={<ViewAll event_type="special_event" />} />
          <Route path="/best_of_the_year" element={<ViewAll event_type="best_of_the_year" />} />

          <Route path="/adventure/upcoming" element={<ViewAll event_type="adventure" state="Upcoming" />} />
          <Route path="/adventure/launched" element={<ViewAll event_type="adventure" state="Launched Now!" />} />
          <Route path="/adventure/completed" element={<ViewAll event_type="adventure" state="Completed" />} />
          <Route path="/adventure/inprogress" element={<ViewAll event_type="adventure" state="In Progress" />} />
          <Route path="/adventure/launch" element={<ViewAll event_type="adventure" state="Launch" />} />


          <Route path="/trip/upcoming" element={<ViewAll event_type="trip" state="Upcoming" />} />
          <Route path="/trip/launched" element={<ViewAll event_type="trip" state="Launched Now!" />} />
          <Route path="/trip/completed" element={<ViewAll event_type="trip" state="Completed" />} />
          <Route path="/trip/inprogress" element={<ViewAll event_type="trip" state="In Progress" />} />
          <Route path="/trip/launch" element={<ViewAll event_type="trip" state="Launch" />} />


          <Route path="/trek/upcoming" element={<ViewAll event_type="trek" state="Upcoming" />} />
          <Route path="/trek/launched" element={<ViewAll event_type="trek" state="Launched Now!" />} />
          <Route path="/trek/completed" element={<ViewAll event_type="trek" state="Completed" />} />
          <Route path="/trek/inprogress" element={<ViewAll event_type="trek" state="In Progress" />} />
          <Route path="/trek/launch" element={<ViewAll event_type="trek" state="Launch" />} />

          <Route path="/peek/upcoming" element={<ViewAll event_type="peak" state="Upcoming" />} />
          <Route path="/peek/launched" element={<ViewAll event_type="peak" state="Launched Now!" />} />
          <Route path="/peek/completed" element={<ViewAll event_type="peak" state="Completed" />} />
          <Route path="/peek/inprogress" element={<ViewAll event_type="peak" state="In Progress" />} />
          <Route path="/peek/launch" element={<ViewAll event_type="peak" state="Launch" />} />

          <Route path="/special_event/upcoming" element={<ViewAll event_type="special_event" state="Upcoming" />} />
          <Route path="/special_event/launched" element={<ViewAll event_type="special_event" state="Launched Now!" />} />
          <Route path="/special_event/completed" element={<ViewAll event_type="special_event" state="Completed" />} />
          <Route path="/special_event/inprogress" element={<ViewAll event_type="special_event" state="In Progress" />} />
          <Route path="/special_event/launch" element={<ViewAll event_type="special_event" state="Launch" />} />

          <Route path="/best_of_the_year/upcoming" element={<ViewAll event_type="best_of_the_year" state="Upcoming" />} />
          <Route path="/best_of_the_year/launched" element={<ViewAll event_type="best_of_the_year" state="Launched Now!" />} />
          <Route path="/best_of_the_year/completed" element={<ViewAll event_type="best_of_the_year" state="Completed" />} />
          <Route path="/best_of_the_year/inprogress" element={<ViewAll event_type="best_of_the_year" state="In Progress" />} />
          <Route path="/best_of_the_year/launch" element={<ViewAll event_type="best_of_the_year" state="Launch" />} />

          {/* Same steps on both; the key starts each page fresh */}
          <Route path="/auth" element={<Auth key="login" />} />
          <Route path="/signup" element={<Auth key="signup" signup />} />

          {/* There is no separate "all events" page: the home page lists them */}
          <Route path="/events" element={<Departures />} />
          <Route path="/event" element={<Navigate to="/events" replace />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/partner" element={<PartnerDashboard />} />
          <Route path="/rate/:token" element={<RateTrip />} />

          {/* Legal & Info pages */}
          <Route path="/about" element={<AboutUs />} />
          <Route path="/contact-us" element={<ContactUs />} />
          <Route path="/privacy-policy" element={<PrivacyPolicyPage />} />
          <Route path="/terms-conditions" element={<TermsConditions />} />
          <Route path="/refund-policy" element={<RefundPolicy />} />
          <Route path="/help" element={<HelpCenter />} />

          {/* Any other address shows a friendly "page not found" page */}
          <Route path="*" element={<NotFound />} />
        </Routes>
        </Suspense>
      </Router>
    </AuthProvider>
  )
}

export default App
