import InfoHeader from "./InfoHeader.jsx";
import Footer from "../Footer/Footer";
/**
 * Shared layout for all legal / info pages.
 * Props:
 *   title      – page heading
 *   subtitle   – small tagline under heading
 *   lastUpdated – e.g. "April 9, 2026"
 *   sections   – [{ id, heading, content: ReactNode }]
 */
export default function PolicyLayout({ title, subtitle, lastUpdated, sections = [] }) {
    return (
        <div className="min-h-screen bg-neutral-950 text-white">

            <InfoHeader title={title}>
                {subtitle && <p className="mt-2 text-sm text-gray-300">{subtitle}</p>}
                {lastUpdated && (
                    <p className="mt-3 text-xs text-gray-400 uppercase tracking-wider">
                        Last updated: {lastUpdated}
                    </p>
                )}
            </InfoHeader>

            {/* ── Body ── */}
            <div className="max-w-[71.5rem] mx-auto px-4 py-10 pb-16 sm:py-12 sm:pb-24 sm:pl-24 sm:pr-6">
                <div className="flex flex-col lg:flex-row gap-10">

                    {/* Sidebar TOC */}
                    {sections.length > 1 && (
                        <aside className="lg:w-56 shrink-0">
                            <div className="lg:sticky lg:top-8 bg-white/[0.03] rounded-xl border border-white/10 p-5">
                                <p className="text-xs font-semibold text-gray-400 uppercase tracking-widest mb-3">Contents</p>
                                <nav className="space-y-1">
                                    {sections.map((s) => (
                                        <a
                                            key={s.id}
                                            href={`#${s.id}`}
                                            className="block text-sm text-gray-400 hover:text-gray-200 py-2 border-l-2 border-transparent hover:border-gray-500 pl-3 transition-all duration-150"
                                        >
                                            {s.heading}
                                        </a>
                                    ))}
                                </nav>
                            </div>
                        </aside>
                    )}

                    {/* Main content */}
                    <div className="flex-1 min-w-0 space-y-10">
                        {sections.map((s) => (
                            <section key={s.id} id={s.id} className="scroll-mt-6">
                                <h2 className="text-lg font-semibold text-white mb-3 pb-2 border-b border-white/10">
                                    {s.heading}
                                </h2>
                                <div className="text-sm text-gray-300 leading-relaxed space-y-3">
                                    {s.content}
                                </div>
                            </section>
                        ))}
                    </div>
                </div>
            </div>
            <Footer />
        </div>
    );
}
