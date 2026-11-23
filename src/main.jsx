import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { supabase } from "./supabase";
import havejeLogo from "../assets/HavejeIFLogo.png";
import "./styles.css";

const SLOT_LABEL = new Intl.DateTimeFormat("da-DK", {
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});
const MAX_INTENDED_USE_LENGTH = 500;

function todayInDenmark() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Copenhagen",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function App() {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session?.user) {
      setProfile(null);
      setLoading(false);
      return;
    }
    supabase
      .from("profiles")
      .select("*")
      .eq("id", session.user.id)
      .single()
      .then(({ data }) => {
        setProfile(data);
        setLoading(false);
      });
  }, [session]);

  if (loading) return <div className="center">Indlæser...</div>;
  if (!session) return <Auth />;
  if (!profile) return <div className="center">Din profil kunne ikke indlæses.</div>;
  if (profile.account_status !== "APPROVED") {
    return (
      <div className="center card">
        <h1>Afventer godkendelse</h1>
        <p>Din konto skal godkendes af en administrator, før du kan bruge booking.</p>
        <button className="secondary" onClick={() => supabase.auth.signOut()}>Log ud</button>
      </div>
    );
  }
  return <Shell session={session} profile={profile} />;
}

function Auth() {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    const form = new FormData(event.currentTarget);
    const email = form.get("email").trim();
    const password = form.get("password");
    try {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="auth-brand"><img src={havejeLogo} alt="Haveje IF" /></div>
      <main className="auth-layout">
        <form className="card auth-card" onSubmit={submit}>
          <h1>Log ind</h1>
          <label>Email<input name="email" type="email" required /></label>
          <label>Adgangskode<input name="password" type="password" minLength="6" required /></label>
          {message && <p className="notice" role="alert">{message}</p>}
          <button disabled={busy}>{busy ? "Logger ind..." : "Log ind"}</button>
          <p>Medlemskonti oprettes af en administrator.</p>
        </form>
      </main>
    </>
  );
}

function Shell({ session, profile }) {
  const [page, setPage] = useState("venues");
  return (
    <>
      <header>
        <button className="brand" onClick={() => setPage("venues")} aria-label="Haveje IF - gå til lokationer">
          <img src={havejeLogo} alt="Haveje IF" />
        </button>
        <nav>
          <button className={page === "venues" ? "active" : ""} onClick={() => setPage("venues")}>Lokationer</button>
          <button className={page === "bookings" ? "active" : ""} onClick={() => setPage("bookings")}>Mine bookinger</button>
          {profile.role === "ADMIN" && <button className={page === "admin" ? "active" : ""} onClick={() => setPage("admin")}>Admin</button>}
          <button onClick={() => supabase.auth.signOut()}>Log ud</button>
        </nav>
      </header>
      <main>
        {page === "venues" && <Venues />}
        {page === "bookings" && <MyBookings memberId={session.user.id} />}
        {page === "admin" && <Admin />}
      </main>
    </>
  );
}

function Venues() {
  const [venues, setVenues] = useState([]);
  const [selected, setSelected] = useState(null);
  const [query, setQuery] = useState("");

  useEffect(() => {
    supabase.from("venues").select("*").eq("active", true).order("name").then(({ data }) => setVenues(data || []));
  }, []);

  const filtered = venues.filter((venue) =>
    [venue.name, venue.location, venue.type].join(" ").toLowerCase().includes(query.toLowerCase())
  );

  if (selected) return <Booking selected={selected} back={() => setSelected(null)} />;
  return (
    <section>
      <h1>Lokationer</h1>
      <input className="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Søg navn, lokation eller type" />
      <div className="grid">
        {filtered.map((venue) => (
          <article className="card venue" key={venue.id}>
            <h2>{venue.name}</h2>
            <p>{venue.location}</p>
            <p>{venue.type} · plads til {venue.capacity}</p>
            <button onClick={() => setSelected(venue)}>Se ledige tider</button>
          </article>
        ))}
      </div>
      {filtered.length === 0 && <p>Ingen lokationer matcher søgningen.</p>}
    </section>
  );
}

function DateStrip({ date, onChange }) {
  const selected = new Date(`${date}T12:00:00`);
  const days = Array.from({ length: 7 }, (_, index) => {
    const day = new Date(selected);
    day.setDate(selected.getDate() - 3 + index);
    return day;
  });

  function shift(direction) {
    const next = new Date(selected);
    next.setDate(selected.getDate() + direction);
    onChange(`${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}-${String(next.getDate()).padStart(2, "0")}`);
  }

  return (
    <div className="calendar-strip">
      <button type="button" className="calendar-arrow" onClick={() => shift(-1)} aria-label="Forrige dag">‹</button>
      <div className="calendar-days">
        {days.map((day) => {
          const iso = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
          return (
            <button
              type="button"
              key={iso}
              className={iso === date ? "calendar-day selected" : "calendar-day"}
              onClick={() => onChange(iso)}
            >
              <span>{day.toLocaleDateString("da-DK", { weekday: "short" })}</span>
              <strong>{day.toLocaleDateString("da-DK", { day: "2-digit", month: "2-digit" })}</strong>
            </button>
          );
        })}
      </div>
      <button type="button" className="calendar-arrow" onClick={() => shift(1)} aria-label="Næste dag">›</button>
    </div>
  );
}

function Booking({ selected, back }) {
  const [date, setDate] = useState(todayInDenmark);
  const [slots, setSlots] = useState([]);
  const [chosen, setChosen] = useState([]);
  const [teamName, setTeamName] = useState("");
  const [intendedUse, setIntendedUse] = useState("");
  const [peopleCount, setPeopleCount] = useState("1");
  const [message, setMessage] = useState("");

  async function loadSlots(nextDate = date) {
    setChosen([]);
    setMessage("");
    const { data, error } = await supabase.rpc("available_slots", {
      p_venue_id: selected.id,
      p_date: nextDate,
    });
    if (error) setMessage(error.message);
    setSlots(data || []);
  }

  useEffect(() => { loadSlots(); }, [date]);

  function toggleSlot(slot) {
    setChosen((current) => current.includes(slot) ? current.filter((item) => item !== slot) : [...current, slot]);
  }

  async function submit(event) {
    event.preventDefault();
    setMessage("");
    const ordered = [...chosen].sort();
    if (!teamName.trim() || !intendedUse.trim() || ordered.length === 0) {
      setMessage("Udfyld holdnavn, formål og vælg mindst én time.");
      return;
    }
    if (Number(peopleCount) < 1 || Number(peopleCount) > selected.capacity) {
      setMessage(`Antal personer skal være mellem 1 og ${selected.capacity}.`);
      return;
    }
    const start = ordered[0];
    const end = new Date(new Date(ordered[ordered.length - 1]).getTime() + 60 * 60 * 1000).toISOString();
    const { error } = await supabase.rpc("create_booking", {
      p_venue_id: selected.id,
      p_team_name: teamName.trim(),
      p_starts: ordered,
      p_start: start,
      p_end: end,
      p_intended_use: intendedUse.trim(),
      p_people_count: Number(peopleCount),
    });
    if (error) setMessage(error.message);
    else {
      setMessage("Booking afventer godkendelse.");
      setTeamName("");
      setIntendedUse("");
      setPeopleCount("1");
      setChosen([]);
      loadSlots();
    }
  }

  return (
    <section>
      <button className="secondary" onClick={back}>Tilbage til lokationer</button>
      <h1>{selected.name}</h1>
      <p>{selected.location} · {selected.type} · plads til {selected.capacity}</p>
      <DateStrip date={date} onChange={setDate} />
      <h2>1-times tidsrum</h2>
      <div className="slot-grid">
        {slots.map((slot) => (
          <button
            type="button"
            key={slot.start_time}
            disabled={!slot.available}
            className={chosen.includes(slot.start_time) ? "selected" : ""}
            onClick={() => toggleSlot(slot.start_time)}
          >
            {SLOT_LABEL.format(new Date(slot.start_time))}
          </button>
        ))}
      </div>
      {!slots.length && <p>Ingen tider inden for åbningstiden denne dag.</p>}
      <form className="card" onSubmit={submit}>
        <label>Holdnavn<input value={teamName} onChange={(event) => setTeamName(event.target.value)} required /></label>
        <label>
          Formål med bookingen
          <textarea
            value={intendedUse}
            onChange={(event) => setIntendedUse([...event.target.value].slice(0, MAX_INTENDED_USE_LENGTH).join(""))}
            maxLength={MAX_INTENDED_USE_LENGTH * 2}
            rows={4}
            required
            aria-describedby="intended-use-count"
          />
          <span id="intended-use-count" className="field-hint">
            {[...intendedUse].length}/{MAX_INTENDED_USE_LENGTH} tegn
          </span>
        </label>
        <label>
          Antal personer
          <input
            type="number"
            min="1"
            max={selected.capacity}
            value={peopleCount}
            onChange={(event) => setPeopleCount(event.target.value)}
            required
          />
          <span className="field-hint">Maks. {selected.capacity} personer</span>
        </label>
        {message && <p className="notice" role="status">{message}</p>}
        <button disabled={chosen.length === 0}>Send bookingforespørgsel</button>
      </form>
    </section>
  );
}

function MyBookings({ memberId }) {
  const [bookings, setBookings] = useState([]);
  const [message, setMessage] = useState("");

  async function load() {
    const { data, error } = await supabase
      .from("bookings")
      .select("*, venues(name)")
      .eq("member_id", memberId)
      .order("start_time", { ascending: false });
    if (error) setMessage(error.message);
    setBookings(data || []);
  }

  useEffect(() => { load(); }, []);

  async function cancel(id) {
    if (!window.confirm("Vil du annullere denne booking?")) return;
    const { error } = await supabase.rpc("cancel_booking", { p_booking_id: id });
    if (error) setMessage(error.message);
    else load();
  }

  async function editTeamName(booking) {
    const teamName = window.prompt("Holdnavn", booking.team_name);
    if (teamName === null) return;
    if (!teamName.trim()) {
      setMessage("Holdnavn må ikke være tomt.");
      return;
    }
    const { error } = await supabase.rpc("modify_booking_team_name", {
      p_booking_id: booking.id,
      p_team_name: teamName.trim(),
    });
    if (error) setMessage(error.message);
    else load();
  }

  return (
    <section>
      <h1>Mine bookinger</h1>
      {message && <p className="notice">{message}</p>}
      <div className="grid">
        {bookings.map((booking) => (
          <article className="card" key={booking.id}>
            <h2>{booking.team_name}</h2>
            <p>{booking.venues?.name}</p>
            <p>{new Date(booking.start_time).toLocaleString("da-DK")} - {new Date(booking.end_time).toLocaleTimeString("da-DK")}</p>
            <p>{booking.people_count} personer</p>
            <p><strong>Formål:</strong> {booking.intended_use}</p>
            <p><strong>{statusLabel(booking.status)}</strong></p>
            {(booking.status === "PENDING" || booking.status === "APPROVED") && (
              <>
                <button onClick={() => editTeamName(booking)}>Rediger holdnavn</button>
                <button className="danger" onClick={() => cancel(booking.id)}>Annuller</button>
              </>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}

function statusLabel(status) {
  return { PENDING: "Afventer godkendelse", APPROVED: "Godkendt", REJECTED: "Afvist", CANCELLED: "Annulleret" }[status] || status;
}

async function functionErrorMessage(error) {
  if (error?.context instanceof Response) {
    const body = await error.context.clone().json().catch(() => null);
    if (body?.error) return body.error;
  }
  return error?.message || "Funktionen kunne ikke gennemføres.";
}

function Admin() {
  const [tab, setTab] = useState("members");
  return (
    <section>
      <h1>Administration</h1>
      <nav className="tabs">
        <button className={tab === "members" ? "active" : ""} onClick={() => setTab("members")}>Medlemmer</button>
        <button className={tab === "venues" ? "active" : ""} onClick={() => setTab("venues")}>Lokationer</button>
        <button className={tab === "bookings" ? "active" : ""} onClick={() => setTab("bookings")}>Bookinger</button>
      </nav>
      {tab === "members" && <AdminMembers />}
      {tab === "venues" && <AdminVenues />}
      {tab === "bookings" && <AdminBookings />}
    </section>
  );
}

function AdminMembers() {
  const [members, setMembers] = useState([]);
  const [message, setMessage] = useState("");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [currentUserId, setCurrentUserId] = useState(null);

  async function load() {
    const { data, error } = await supabase.from("profiles").select("*").order("full_name");
    if (error) setMessage(error.message);
    setMembers(data || []);
  }
  useEffect(() => {
    load();
    supabase.auth.getUser().then(({ data }) => setCurrentUserId(data.user?.id || null));
  }, []);

  async function invokeMemberAction(body) {
    setBusy(true);
    setMessage("");
    const { error } = await supabase.functions.invoke("manage-member", { body });
    setBusy(false);
    if (error) {
      setMessage(await functionErrorMessage(error));
      return false;
    }
    await load();
    return true;
  }

  async function submit(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget).entries());
    const ownAccount = editing?.id === currentUserId;
    const payload = {
      action: editing ? "update" : "create",
      ...(editing ? { id: editing.id } : {}),
      ...values,
      role: ownAccount ? "ADMIN" : values.role,
      account_status: ownAccount || values.role === "ADMIN" ? "APPROVED" : values.account_status,
    };
    const ok = await invokeMemberAction(payload);
    if (ok) {
      setMessage(editing ? "Medlemsoplysninger gemt." : "Medlemskonto oprettet.");
      setEditing(null);
      setFormOpen(false);
    }
  }

  async function approve(member) {
    const ok = await invokeMemberAction({
      action: "update",
      id: member.id,
      full_name: member.full_name,
      email: member.email,
      role: member.role,
      account_status: "APPROVED",
      ...Object.fromEntries(["sex", "country", "address", "postal_code", "municipality", "phone", "birth_date"]
        .map((field) => [field, member[field] || ""])),
    });
    if (ok) setMessage("Medlem godkendt.");
  }

  async function remove(member) {
    if (!window.confirm(`Slet ${member.full_name}? Eksisterende bookinghistorik bliver gemt.`)) return;
    const ok = await invokeMemberAction({ action: "delete", id: member.id });
    if (ok) setMessage("Medlemskonto slettet.");
  }

  const filteredMembers = members.filter((member) =>
    [member.full_name, member.email, member.role, member.account_status]
      .join(" ")
      .toLocaleLowerCase("da-DK")
      .includes(query.toLocaleLowerCase("da-DK"))
  );

  return (
    <>
      {message && <p className="notice">{message}</p>}
      <div className="venue-toolbar">
        <h2>Medlemmer ({filteredMembers.length})</h2>
        <div className="venue-toolbar-controls">
          <input
            className="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Søg navn, email eller status"
            aria-label="Søg medlemmer"
          />
          <button type="button" onClick={() => {
            setEditing(null);
            setFormOpen((open) => !open);
          }}>
            {formOpen && !editing ? "Skjul formular" : "Tilføj medlem"}
          </button>
        </div>
      </div>
      {formOpen && (
        <form className="card member-form" key={editing?.id || "new"} onSubmit={submit}>
          <h3>{editing ? "Rediger konto" : "Opret konto"}</h3>
          <div className="form-grid">
            <label>Navn<input name="full_name" defaultValue={editing?.full_name || ""} required /></label>
            <label>Email<input name="email" type="email" defaultValue={editing?.email || ""} required /></label>
            {!editing && <label>Adgangskode<input name="password" type="password" minLength="8" autoComplete="new-password" required /></label>}
            <label>
              Rolle
              <select name="role" defaultValue={editing?.role || "MEMBER"} disabled={editing?.id === currentUserId}>
                <option value="MEMBER">Medlem</option>
                <option value="ADMIN">Administrator</option>
              </select>
            </label>
            <label>
              Status
              <select name="account_status" defaultValue={editing?.account_status || "PENDING"} disabled={editing?.id === currentUserId}>
                <option value="PENDING">Afventer</option>
                <option value="APPROVED">Godkendt</option>
                <option value="REJECTED">Afvist</option>
              </select>
            </label>
          </div>
          <details>
            <summary>Valgfrie medlemsoplysninger</summary>
            <div className="form-grid">
              <label>Køn<input name="sex" defaultValue={editing?.sex || ""} /></label>
              <label>Land<input name="country" defaultValue={editing?.country || ""} /></label>
              <label>Adresse<input name="address" defaultValue={editing?.address || ""} /></label>
              <label>Postnr.<input name="postal_code" defaultValue={editing?.postal_code || ""} /></label>
              <label>Kommune<input name="municipality" defaultValue={editing?.municipality || ""} /></label>
              <label>Mobilnummer<input name="phone" defaultValue={editing?.phone || ""} /></label>
              <label>Fødselsdato<input name="birth_date" type="date" defaultValue={editing?.birth_date || ""} /></label>
            </div>
          </details>
          <div className="button-row">
            <button disabled={busy}>{busy ? "Gemmer..." : editing ? "Gem ændringer" : "Opret konto"}</button>
            <button type="button" className="secondary" onClick={() => { setFormOpen(false); setEditing(null); }}>Annuller</button>
          </div>
        </form>
      )}
      <div className="member-list">
        {filteredMembers.map((member) => (
          <article className="card member-card" key={member.id}>
            <div>
              <strong>{member.full_name}</strong>
              <p>{member.email}</p>
              <p>{member.role === "ADMIN" ? "Administrator" : "Medlem"} · {statusLabelForMember(member.account_status)}</p>
            </div>
            <div className="button-row">
              {member.account_status !== "APPROVED" && member.role !== "ADMIN" && (
                <button onClick={() => approve(member)}>Godkend</button>
              )}
              <button className="secondary" onClick={() => { setEditing(member); setFormOpen(true); }}>Rediger</button>
              {member.id !== currentUserId && <button className="danger" onClick={() => remove(member)}>Slet</button>}
            </div>
          </article>
        ))}
        {filteredMembers.length === 0 && <p>Ingen medlemmer matcher søgningen.</p>}
      </div>
    </>
  );
}

function statusLabelForMember(status) {
  return { PENDING: "Afventer", APPROVED: "Godkendt", REJECTED: "Afvist" }[status] || status;
}

function AdminVenues() {
  const [venues, setVenues] = useState([]);
  const [message, setMessage] = useState("");
  const [editing, setEditing] = useState(null);
  const [showVenueForm, setShowVenueForm] = useState(false);
  const [query, setQuery] = useState("");
  const [selectedVenue, setSelectedVenue] = useState(null);
  const venueFormRef = useRef(null);
  const calendarRef = useRef(null);

  async function load() {
    const { data, error } = await supabase.from("venues").select("*, opening_hours(*)").order("name");
    if (error) setMessage(error.message);
    setVenues(data || []);
  }
  useEffect(() => { load(); }, []);
  useEffect(() => {
    if (showVenueForm) venueFormRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [showVenueForm]);
  useEffect(() => {
    if (selectedVenue) calendarRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [selectedVenue]);

  async function submitVenue(event) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const payload = {
      name: form.get("name").trim(),
      location: form.get("location").trim(),
      type: form.get("type").trim(),
      capacity: Number(form.get("capacity")),
      active: true,
    };
    let result;
    if (editing) result = await supabase.from("venues").update(payload).eq("id", editing.id);
    else result = await supabase.from("venues").insert(payload).select("id").single();
    if (result.error) setMessage(result.error.message);
    else {
      setMessage(editing ? "Lokationen blev opdateret." : "Lokationen blev oprettet.");
      setEditing(null);
      setShowVenueForm(false);
      formElement.reset();
      load();
    }
  }

  const filteredVenues = venues.filter((venue) =>
    [venue.name, venue.location, venue.type]
      .join(" ")
      .toLocaleLowerCase("da-DK")
      .includes(query.toLocaleLowerCase("da-DK"))
  );

  return (
    <>
      {message && <p className="notice">{message}</p>}
      <div className="venue-toolbar">
        <h2>Alle lokationer</h2>
        <div className="venue-toolbar-controls">
          <input
            className="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Søg navn, lokation eller type"
            aria-label="Søg lokationer"
          />
          <button
            type="button"
            onClick={() => {
              if (showVenueForm) {
                setShowVenueForm(false);
                setEditing(null);
              } else {
                setEditing(null);
                setShowVenueForm(true);
              }
            }}
          >
            {showVenueForm ? "Skjul formular" : "Tilføj lokation"}
          </button>
        </div>
      </div>
      {showVenueForm && (
        <form ref={venueFormRef} className="card" key={editing?.id || "new"} onSubmit={submitVenue}>
          <h2>{editing ? "Rediger lokation" : "Ny lokation"}</h2>
          <label>Navn<input name="name" defaultValue={editing?.name || ""} required /></label>
          <label>Lokation<input name="location" defaultValue={editing?.location || ""} required /></label>
          <label>Type<input name="type" defaultValue={editing?.type || ""} required /></label>
          <label>Kapacitet<input name="capacity" type="number" min="1" defaultValue={editing?.capacity || ""} required /></label>
          <button>{editing ? "Gem lokation" : "Opret lokation"}</button>
          {editing && (
            <button
              type="button"
              className="secondary"
              onClick={() => {
                setEditing(null);
                setShowVenueForm(false);
              }}
            >
              Annuller redigering
            </button>
          )}
        </form>
      )}
      {selectedVenue && (
        <div ref={calendarRef}>
          <AdminVenueCalendar venue={selectedVenue} onClose={() => setSelectedVenue(null)} />
        </div>
      )}
      <div className="venue-admin-grid">
        {filteredVenues.map((venue) => (
          <article className={`card venue-admin ${selectedVenue?.id === venue.id ? "selected-card" : ""}`} key={venue.id}>
            <h3>{venue.name}</h3>
            <p>{venue.location}</p>
            <p>{venue.type} · {venue.capacity} personer</p>
            <div className="button-row">
              <button onClick={() => { setEditing(venue); setShowVenueForm(true); }}>Rediger lokation</button>
              <button className="secondary" onClick={() => setSelectedVenue(venue)}>Vis kalender</button>
            </div>
            <VenueOpeningHours venue={venue} onSaved={() => load()} />
          </article>
        ))}
      </div>
      {filteredVenues.length === 0 && (
        <p>{venues.length === 0 ? "Der er endnu ingen lokationer." : "Ingen lokationer matcher søgningen."}</p>
      )}
    </>
  );
}

const WEEKDAYS = [
  ["1", "Mandag"],
  ["2", "Tirsdag"],
  ["3", "Onsdag"],
  ["4", "Torsdag"],
  ["5", "Fredag"],
  ["6", "Lørdag"],
  ["7", "Søndag"],
];

function openingHoursDraft(openingHours = []) {
  return Object.fromEntries(WEEKDAYS.map(([weekday]) => {
    const hours = openingHours.find((item) => item.weekday === Number(weekday));
    return [weekday, {
      opens: hours?.opens_at?.slice(0, 5) || "",
      closes: hours?.closes_at?.slice(0, 5) || "",
    }];
  }));
}

function VenueOpeningHours({ venue, onSaved }) {
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [sameHours, setSameHours] = useState(false);
  const [saved, setSaved] = useState(() => openingHoursDraft(venue.opening_hours));
  const [draft, setDraft] = useState(() => openingHoursDraft(venue.opening_hours));

  useEffect(() => {
    const nextHours = openingHoursDraft(venue.opening_hours);
    setSaved(nextHours);
    setDraft(nextHours);
  }, [venue.opening_hours]);

  const isDirty = WEEKDAYS.some(([weekday]) =>
    draft[weekday].opens !== saved[weekday].opens
    || draft[weekday].closes !== saved[weekday].closes
  );

  function updateHours(weekday, field, value) {
    setMessage("");
    setDraft((current) => {
      if (sameHours) {
        return Object.fromEntries(WEEKDAYS.map(([day]) => [
          day,
          { ...current[day], [field]: value },
        ]));
      }
      return { ...current, [weekday]: { ...current[weekday], [field]: value } };
    });
  }

  function setSharedHours(checked) {
    setSameHours(checked);
    if (!checked) return;
    const shared = WEEKDAYS
      .map(([weekday]) => draft[weekday])
      .find((hours) => hours.opens || hours.closes) || { opens: "", closes: "" };
    setDraft(Object.fromEntries(WEEKDAYS.map(([weekday]) => [weekday, { ...shared }])));
  }

  async function saveHours() {
    const changedDays = WEEKDAYS.filter(([weekday]) =>
      draft[weekday].opens !== saved[weekday].opens
      || draft[weekday].closes !== saved[weekday].closes
    );
    if (!changedDays.length) return;

    for (const [weekday, label] of changedDays) {
      const { opens, closes } = draft[weekday];
      if ((opens && !closes) || (!opens && closes) || (opens && opens >= closes)) {
        setMessage(`Kontrollér åbningstiderne for ${label.toLowerCase()}.`);
        return;
      }
    }

    setSaving(true);
    setMessage("");
    try {
      for (const [weekday] of changedDays) {
        const { opens, closes } = draft[weekday];
        const result = opens
          ? await supabase.from("opening_hours").upsert({
            venue_id: venue.id,
            weekday: Number(weekday),
            opens_at: opens,
            closes_at: closes,
          }, { onConflict: "venue_id,weekday" })
          : await supabase.from("opening_hours").delete()
            .eq("venue_id", venue.id)
            .eq("weekday", Number(weekday));

        if (result.error) {
          setMessage(result.error.message);
          onSaved();
          return;
        }
      }

      setSaved(Object.fromEntries(WEEKDAYS.map(([weekday]) => [
        weekday,
        { ...draft[weekday] },
      ])));
      setMessage("Åbningstider gemt.");
      onSaved();
    } finally {
      setSaving(false);
    }
  }

  return (
    <details className="opening-hours">
      <summary>Åbningstider</summary>
      <div className="opening-hours-content">
        <label className="same-hours-toggle">
          <input
            type="checkbox"
            checked={sameHours}
            onChange={(event) => setSharedHours(event.target.checked)}
          />
          <span>Samme åbningstid alle dage</span>
        </label>
        {sameHours ? (
          <>
            <p className="hours-hint">Tiderne fra den første dag med åbningstid bruges for alle ugens dage.</p>
            <div className="shared-hours-grid">
              <label>
                Åbner
                <input
                  type="time"
                  value={draft["1"].opens}
                  onChange={(event) => updateHours("1", "opens", event.target.value)}
                />
              </label>
              <label>
                Lukker
                <input
                  type="time"
                  value={draft["1"].closes}
                  onChange={(event) => updateHours("1", "closes", event.target.value)}
                />
              </label>
            </div>
          </>
        ) : (
          <div className="hours-grid">
            {WEEKDAYS.map(([weekday, label]) => (
              <div className="hours-row" key={weekday}>
                <span>{label}</span>
                <input
                  type="time"
                  value={draft[weekday].opens}
                  onChange={(event) => updateHours(weekday, "opens", event.target.value)}
                  aria-label={`Åbningstid ${label}`}
                />
                <span aria-hidden="true">–</span>
                <input
                  type="time"
                  value={draft[weekday].closes}
                  onChange={(event) => updateHours(weekday, "closes", event.target.value)}
                  aria-label={`Lukketid ${label}`}
                />
              </div>
            ))}
          </div>
        )}
        <button
          type="button"
          className={isDirty ? "save-dirty" : "secondary"}
          disabled={!isDirty || saving}
          onClick={saveHours}
        >
          {saving ? "Gemmer..." : isDirty ? "Gem åbningstider" : "Gemt"}
        </button>
        {message && <p className="notice" role="status">{message}</p>}
      </div>
    </details>
  );
}

function AdminVenueCalendar({ venue, onClose }) {
  const [date, setDate] = useState(todayInDenmark);
  const [slots, setSlots] = useState([]);
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [message, setMessage] = useState("");

  async function load() {
    const { data, error } = await supabase.rpc("admin_calendar_slots", {
      p_venue_id: venue.id,
      p_date: date,
    });
    if (error) setMessage(error.message);
    else {
      setSlots(data || []);
      setMessage("");
      setSelectedSlot((current) => data?.find((slot) => slot.start_time === current?.start_time) || null);
    }
  }

  useEffect(() => { load(); }, [date, venue.id]);

  async function setDisabled(slot, disabled) {
    let reason = null;
    if (disabled) {
      reason = window.prompt("Årsag (valgfri):", "");
      if (reason === null) return;
    }
    const { error } = await supabase.rpc("set_slot_disabled", {
      p_venue_id: venue.id,
      p_start_time: slot.start_time,
      p_disabled: disabled,
      p_reason: reason,
    });
    if (error) setMessage(error.message);
    else {
      setMessage(disabled ? "Tidsrummet er lukket for nye bookinger." : "Tidsrummet er åbnet igen.");
      await load();
    }
  }

  return (
    <section className="card calendar-panel">
      <div className="calendar-heading">
        <div>
          <h2>Kalender · {venue.name}</h2>
          <p>{venue.location}</p>
        </div>
        <button className="secondary" onClick={onClose}>Luk kalender</button>
      </div>
      <DateStrip date={date} onChange={setDate} />
      {message && <p className="notice">{message}</p>}
      <div className="slot-grid admin-slot-grid">
        {slots.map((slot) => {
          const booking = slot.booking_id ? slot : null;
          const classes = [
            "admin-calendar-slot",
            booking ? `booked-slot ${booking.booking_status.toLowerCase()}` : "free-slot",
            slot.disabled ? "disabled-slot" : "",
            selectedSlot?.start_time === slot.start_time ? "selected-card" : "",
          ].filter(Boolean).join(" ");
          return (
            <button
              type="button"
              key={slot.start_time}
              className={classes}
              onClick={() => setSelectedSlot(slot)}
              aria-pressed={selectedSlot?.start_time === slot.start_time}
              aria-label={`${new Date(slot.start_time).toLocaleTimeString("da-DK", { hour: "2-digit", minute: "2-digit" })}, ${booking ? `${booking.member_name}, ${statusLabel(booking.booking_status)}` : slot.disabled ? "Deaktiveret" : "Ledig"}`}
            >
              <strong>{new Date(slot.start_time).toLocaleTimeString("da-DK", { hour: "2-digit", minute: "2-digit" })}</strong>
              <span>{booking ? booking.member_name : slot.disabled ? "Deaktiveret" : "Ledig"}</span>
            </button>
          );
        })}
      </div>
      {!slots.length && <p>Ingen 1-times tidsrum er defineret for denne dag.</p>}
      {selectedSlot && (
        <article className="card slot-details">
          <h3>{new Date(selectedSlot.start_time).toLocaleString("da-DK", { dateStyle: "long", timeStyle: "short" })}</h3>
          {selectedSlot.booking_id ? (
            <>
              <p><strong>{selectedSlot.member_name}</strong> · {selectedSlot.team_name}</p>
              <p>{statusLabel(selectedSlot.booking_status)}</p>
              <p><strong>Formål:</strong> {selectedSlot.intended_use}</p>
              <p><strong>Antal personer:</strong> {selectedSlot.people_count}</p>
            </>
          ) : <p>{selectedSlot.disabled ? "Lukket for nye bookinger." : "Ledigt tidsrum."}</p>}
          {selectedSlot.disabled && selectedSlot.block_reason && <p><strong>Årsag:</strong> {selectedSlot.block_reason}</p>}
          <button
            type="button"
            className={selectedSlot.disabled ? "secondary" : "danger"}
            disabled={!selectedSlot.disabled && new Date(selectedSlot.start_time) <= new Date()}
            onClick={() => setDisabled(selectedSlot, !selectedSlot.disabled)}
          >
            {selectedSlot.disabled ? "Åbn tidsrum igen" : "Deaktiver tidsrum"}
          </button>
        </article>
      )}
    </section>
  );
}

function AdminBookings() {
  const [bookings, setBookings] = useState([]);
  const [message, setMessage] = useState("");
  const [sendingId, setSendingId] = useState(null);
  const [emailEnabled, setEmailEnabled] = useState(() =>
    localStorage.getItem("haveje-booking-email-enabled") === "true"
  );

  async function load() {
    const { data, error } = await supabase
      .from("bookings")
      .select("*, venues(name), profiles(full_name)")
      .order("created_at", { ascending: false });
    if (error) setMessage(error.message);
    setBookings(data || []);
  }
  useEffect(() => { load(); }, []);
  useEffect(() => {
    localStorage.setItem("haveje-booking-email-enabled", String(emailEnabled));
  }, [emailEnabled]);

  async function sendConfirmation(id) {
    if (!emailEnabled) return;
    setSendingId(id);
    const { error } = await supabase.functions.invoke("send-booking-confirmation", {
      body: { booking_id: id },
    });
    setSendingId(null);
    setMessage(error
      ? `Booking er godkendt, men mailen kunne ikke sendes: ${await functionErrorMessage(error)}`
      : "Bekræftelsesmail sendt.");
  }

  async function decide(id, status) {
    const rpc = status === "APPROVED" ? "approve_booking" : "reject_booking";
    const { error } = await supabase.rpc(rpc, { p_booking_id: id });
    if (error) {
      setMessage(error.message);
      return;
    }

    if (status === "APPROVED") {
      await load();
      if (emailEnabled) {
        await sendConfirmation(id);
      } else {
        setMessage("Booking godkendt. Bekræftelsesmail er slået fra.");
      }
      return;
    }
    await load();
    setMessage("Booking blev afvist.");
  }

  return (
    <>
      {message && <p className="notice">{message}</p>}
      <label className="email-toggle">
        <input
          type="checkbox"
          checked={emailEnabled}
          onChange={(event) => setEmailEnabled(event.target.checked)}
        />
        <span>
          <strong>Send bookingbekræftelser via email</strong>
          <small>{emailEnabled ? "Aktiveret" : "Slået fra — du kan teste booking uden Resend/DNS."}</small>
        </span>
      </label>
      {bookings.map((booking) => (
        <article className="card" key={booking.id}>
          <h2>{booking.team_name}</h2>
          <p>{booking.venues?.name} · {booking.profiles?.full_name || booking.member_name}</p>
          <p>{new Date(booking.start_time).toLocaleString("da-DK")}</p>
          <p><strong>Formål:</strong> {booking.intended_use}</p>
          <p><strong>Antal personer:</strong> {booking.people_count}</p>
          <p><strong>{statusLabel(booking.status)}</strong></p>
          {booking.status === "PENDING" && (
            <><button onClick={() => decide(booking.id, "APPROVED")}>Godkend</button><button className="danger" onClick={() => decide(booking.id, "REJECTED")}>Afvis</button></>
          )}
          {booking.status === "APPROVED" && emailEnabled && (
            <button className="secondary" disabled={sendingId === booking.id} onClick={() => sendConfirmation(booking.id)}>
              {sendingId === booking.id ? "Sender..." : "Send bekræftelse igen"}
            </button>
          )}
        </article>
      ))}
    </>
  );
}

createRoot(document.getElementById("root")).render(<App />);
