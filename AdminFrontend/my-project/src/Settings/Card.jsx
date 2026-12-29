/** One white block of the Settings page: a title, a line about it, a button or switch on the right. */
export default function Card({ title, text, action, children }) {
  return (
    <section className="rounded-2xl border border-[#E3E8F0] bg-white p-5">
      <div className="mb-5 flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-[#0F172A]">{title}</h2>
          {text && <p className="mt-0.5 text-sm leading-relaxed text-[#5B6475]">{text}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
