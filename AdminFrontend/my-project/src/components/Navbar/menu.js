// The admin menu: sections and their pages. Used by the sidebar and by the
// Admins page (to show which pages each access area opens).
import { CalendarCheck, CalendarClock, CalendarX, CloudRain, Inbox, CalendarDays, ChartColumn, Mail, Compass, PanelsTopLeft, House, Images, LayoutDashboard, ScrollText, BellRing, ShieldCheck, SlidersHorizontal, Star, Store, TicketPercent, TreePine, Users, Wallet } from "lucide-react";

// Grouped by how often the team uses them: daily work first, set-up pages last.
// `newUntil` = shows a small "New" tag until that moment, so the team notices a new page.
// `within` = this page is part of another one, so it is only in the menu of admins who can't open that one.
// `badge` = key in GET /admin-search/counts (things waiting for the team).
export const NAV_GROUPS = [
    {
        title: "Daily work",
        links: [
            { label: "Bookings", keywords: "orders payments tickets confirmed paid", to: "/admin/bookings", icon: CalendarCheck },
            { label: "Trip calendar", keywords: "events schedules dates trips seats price pickup roster coordinator reminders", to: "/admin/trips", icon: CalendarDays },
            { label: "Enquiries", keywords: "contact messages leads questions", to: "/admin/enquiries", icon: Inbox, badge: "enquiries" },
            { label: "Cancel requests", keywords: "refund cancellation cancel", to: "/admin/cancel-requests", icon: CalendarX, badge: "cancel_requests", urgent: true },
            { label: "Cancel a trip", keywords: "event cancelled weather refund everyone move new date reschedule", to: "/admin/cancel-trip", icon: CloudRain },
            { label: "Unpaid follow-up", keywords: "pending payment failed abandoned", to: "/admin/bookings/unpaid", icon: CalendarClock },
            { label: "Part payments", keywords: "advance balance due deposit pay later emi switch overdue", to: "/admin/part-payments", icon: Wallet, badge: "part_payments", urgent: true },
            { label: "Mailbox", keywords: "email info@ inbox mail reply compose gmail", to: "/admin/mailbox", icon: Mail, badge: "mailbox" },
        ],
    },
    {
        title: "Customers",
        links: [
            { label: "Customers", keywords: "users people accounts phone", to: "/admin/users", icon: Users },
            { label: "Reviews", keywords: "ratings feedback testimonials stars rate your trip email review request", to: "/admin/reviews", icon: Star, badge: "reviews" },
            { label: "Seat waitlist", keywords: "full notify alerts waiting seats", to: "/admin/waitlist", icon: BellRing },
        ],
    },
    {
        title: "Website",
        links: [
            { label: "Events", keywords: "home trips treks create edit new event prices dates", to: "/admin/home", icon: House },
            { label: "Tabs & banners", keywords: "tab manager tabs home banners hero heroes slider images photos videos sections categories order priority home page rows menu camping new tab posters vertical horizontal groups near pune sahyadri himalayas upcoming", to: "/admin/tabs", icon: PanelsTopLeft, newUntil: "2027-01-02T23:59:59+05:30" },
            { label: "Development", keywords: "camp summer school adventure park attractions services corporate training resort brochure", to: "/admin/development", icon: TreePine },
            { label: "Home banners", keywords: "heroes banner slider images photos videos homepage", to: "/admin/heroes", icon: Images, within: "/admin/tabs" },
            { label: "Coupon codes", keywords: "discount promo offer voucher", to: "/admin/coupons", icon: TicketPercent },
            { label: "Website filters", keywords: "categories tags filter", to: "/admin/filters", icon: SlidersHorizontal },
        ],
    },
    {
        title: "Reports",
        links: [
            { label: "Dashboard", keywords: "overview stats revenue", to: "/admin/dashboard", icon: LayoutDashboard },
            { label: "Analytics", keywords: "visitors traffic charts reports", to: "/admin/analytics", icon: ChartColumn },
            { label: "Logs", keywords: "history activity audit changes", to: "/admin/logs", icon: ScrollText },
        ],
    },
    {
        title: "Team",
        links: [
            { label: "Coordinators", keywords: "guides leaders staff team trek leader", to: "/admin/guides", icon: Compass },
            { label: "Vendors & Partners", keywords: "vendor driver b2b client travel partner agent commission deal hotel stay food transport bus vehicle supplier send details event deal price partner messages chat dashboard", to: "/admin/vendors", icon: Store, badge: "partner_messages" },
            { label: "Admins", keywords: "roles permissions access team", to: "/admin/admins", icon: ShieldCheck },
        ],
    },
];
