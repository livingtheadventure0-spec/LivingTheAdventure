import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronRight, MessageCircle, Phone } from "lucide-react";
import API from "../api";
import { plural, rupees } from "../Dashboard/numbers";
import { whatsappLink } from "../components/contact";
import { Button, Loading, Nothing, Page, Problem, SearchBox, Tabs, Tag } from "../components/page";
import useLoad from "../hooks/useLoad";

/** Everyone with an account on the website, newest first, with what they booked and paid. */

const SIZE = 25;
const SHOW = [{ id: "", label: "Everyone" }, { id: "true", label: "Booked a trip" }, { id: "false", label: "Not booked yet" }];

const nameOf = (u) => `${u.first_name || ""} ${u.last_name || ""}`.trim() || "No name yet";
const joined = (iso) => (iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "");

export default function UsersListPage() {
  const [search, setSearch] = useState("");
  const [view, setView] = useState({ query: "", booked: "", page: 1 });
  const { query, booked, page } = view;

  // Search all customers (not just this page), a moment after typing stops.
  useEffect(() => {
    const t = setTimeout(() => setView((v) => (v.query === search.trim() ? v : { ...v, query: search.trim(), page: 1 })), 350);
    return () => clearTimeout(t);
  }, [search]);

  const load = useCallback(() => API.get("/auth/users", { params: { page, limit: SIZE, search: query || undefined, booked: booked || undefined } })
    .then(({ data }) => ({ users: data?.users || [], total: data?.total ?? 0 })), [page, query, booked]);
  const { data, loading, error, reload } = useLoad(load, "Couldn't load customers.");
  const users = data?.users || [];
  const total = data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / SIZE));

  return (
    <Page narrow title="Customers" text="Everyone with an account on the website. Open one to see their trips, payments and the team's note." onRefresh={reload} loading={loading}>
      <Problem>{error}</Problem>
      <Tabs className="mb-3" value={booked} items={SHOW} onChange={(id) => setView({ query, booked: id, page: 1 })} />
      <SearchBox className="mb-4" label="Search customers" value={search} onChange={setSearch} placeholder="Search name, phone or email" />

      {!data ? loading && <Loading /> : users.length === 0 ? (
        <Nothing title={query ? "No customer matches" : "Nobody here yet"} action={query && <Button onClick={() => setSearch("")}>Clear search</Button>}>{query ? "Try part of the name, or the last digits of the phone number." : ""}</Nothing>
      ) : (
        <>
          <p className="mb-2 text-sm text-[#5B6475]" role="status">{plural(total, "customer")}{query ? ` matching “${query}”` : ""}</p>
          <ul className={`divide-y divide-[#EBEFF5] overflow-hidden rounded-2xl border border-[#E3E8F0] bg-white ${loading ? "opacity-60" : ""}`}>
            {users.map((u) => <CustomerRow key={u.user_id} user={u} />)}
          </ul>
          {pages > 1 && (
            <nav aria-label="Pages" className="mt-4 flex items-center justify-between gap-3 text-sm text-[#5B6475]">
              <Button disabled={page <= 1 || loading} onClick={() => setView({ ...view, page: page - 1 })}>Newer</Button>
              <span>Page {page} of {pages}</span>
              <Button disabled={page >= pages || loading} onClick={() => setView({ ...view, page: page + 1 })}>Older</Button>
            </nav>
          )}
        </>
      )}
    </Page>
  );
}

function CustomerRow({ user: u }) {
  const name = nameOf(u);
  return (
    <li className="relative flex items-center gap-3 px-4 py-3.5 hover:bg-[#F8FAFD] sm:px-5">
      <span aria-hidden="true" className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#EAF0FB] text-sm font-semibold text-[#1E4FB4] sm:flex">{name.charAt(0).toUpperCase()}</span>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          {/* The link covers the whole row; the two buttons sit above it. */}
          <Link to={`/admin/users/${u.user_id}`} className="min-w-0 break-words text-sm font-semibold text-[#0F172A] after:absolute after:inset-0">{name}</Link>
          {!u.is_active && <Tag tone="red">Blocked</Tag>}
        </p>
        <p className="mt-0.5 break-words text-sm text-[#5B6475]">{[u.phone, u.email].filter(Boolean).join(" · ")}</p>
        <p className="mt-0.5 text-sm text-[#5B6475] md:hidden">{u.trips ? `${plural(u.trips, "trip")}, ${rupees(u.net_paid)}` : "No trips yet"} · joined {joined(u.created_at)}</p>
      </div>
      <div className="hidden w-36 shrink-0 text-right text-sm md:block">
        <p className={u.trips ? "font-semibold text-[#0F172A]" : "text-[#5B6475]"}>{u.trips ? plural(u.trips, "trip") : "No trips yet"}</p>
        {u.net_paid > 0 && <p className="text-[#5B6475]">{rupees(u.net_paid)} paid</p>}
      </div>
      <p className="hidden w-32 shrink-0 text-right text-sm text-[#5B6475] md:block">Joined<br />{joined(u.created_at)}</p>
      {u.phone && (
        <div className="relative hidden gap-2 lg:flex">
          <Button icon={Phone} href={`tel:${u.phone}`} aria-label={`Call ${name}`} />
          <Button icon={MessageCircle} href={whatsappLink(u.phone)} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${name}`} />
        </div>
      )}
      <ChevronRight size={18} aria-hidden="true" className="shrink-0 text-[#5B6475]" />
    </li>
  );
}
