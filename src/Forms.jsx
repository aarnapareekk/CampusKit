import { useState } from 'react';
import {
  CalendarCheck,
  Camera,
  MapPin,
  CheckCircle2,
  Upload,
  ArrowRight,
  IdCard,
} from 'lucide-react';
import { Photo, Dates, DateNote } from './Common';
import {
  categories,
  conditions,
  presets,
  photoData,
  today,
  available,
  suggestDates,
  validDates,
  lengthInDays,
  period,
  initials,
} from './library';

export function Auth({ submit, busy, demo, error }) {
  const [create, setCreate] = useState(false);
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        submit(create, Object.fromEntries(new FormData(e.target)));
      }}
    >
      <img src="/kit.svg" width="40" height="40" alt="" />
      <h2 id="modal-title">{create ? 'Join CampusKit' : 'Sign in to CampusKit'}</h2>
      {create && (
        <label>
          Full name
          <input name="name" required minLength="2" maxLength="60" autoComplete="name" />
        </label>
      )}
      <label>
        Email
        <input name="email" type="email" required maxLength="254" autoComplete="email" />
      </label>
      <label>
        Password
        <input
          name="password"
          type="password"
          placeholder="At least 8 characters"
          required
          minLength="8"
          maxLength="128"
          autoComplete={create ? 'new-password' : 'current-password'}
        />
      </label>
      {error}
      <button className="primary" disabled={busy}>
        {busy ? 'Please wait…' : create ? 'Create account' : 'Sign in'}
      </button>
      <p className="switch">
        {create ? 'Already a member?' : 'New here?'}{' '}
        <button type="button" className="link" disabled={busy} onClick={() => setCreate(!create)}>
          {create ? 'Sign in' : 'Create account'}
        </button>
      </p>
      {demo && !create && (
        <div className="demo">
          <p>Try a demo account</p>
          <div className="pair">
            {['Maya', 'Kabir'].map((name) => (
              <button
                key={name}
                disabled={busy}
                className="secondary"
                type="button"
                onClick={() =>
                  submit(false, {
                    email: name.toLowerCase() + '@example.test',
                    password: 'CampusKit42',
                  })
                }
              >
                {name}
                <ArrowRight size={16} />
              </button>
            ))}
          </div>
        </div>
      )}
    </form>
  );
}

export function Listing({ submit, busy, error }) {
  const [photo, setPhoto] = useState('');
  const [reading, setReading] = useState(false);
  const [issue, setIssue] = useState('');
  async function chooseFile(e) {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    setReading(true);
    setIssue('');
    try {
      setPhoto(await photoData(file));
    } catch (err) {
      setIssue(err.message);
    } finally {
      setReading(false);
    }
  }
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!photo) return setIssue('Add a photo or select one below.');
        submit({ ...Object.fromEntries(new FormData(e.target)), image: photo });
      }}
    >
      <h2 id="modal-title">List an item</h2>
      <div className="uploader">
        <div className="thumb">{photo ? <Photo image={photo} /> : <Camera />}</div>
        <label className="secondary upload">
          <Upload size={16} />
          {reading ? 'Reading…' : 'Upload photo'}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={reading}
            onChange={chooseFile}
          />
        </label>
        <span className="hint">
          JPG, PNG or WebP
          <br />
          Up to 10 MB
        </span>
      </div>
      <details open={!photo || !photo.startsWith('data:')}>
        <summary>Or choose a catalog photo</summary>
        <div className="presets">
          {presets.map((id) => (
            <button
              key={id}
              className="thumb"
              type="button"
              aria-label={id}
              aria-pressed={photo === id}
              disabled={reading}
              onClick={() => {
                setPhoto(id);
                setIssue('');
              }}
            >
              <Photo image={id} />
            </button>
          ))}
        </div>
      </details>
      {issue && (
        <p className="error" role="alert">
          {issue}
        </p>
      )}
      <label>
        Item name
        <input
          name="title"
          required
          minLength="3"
          maxLength="90"
          placeholder="e.g. USB microphone"
        />
      </label>
      <div className="pair">
        <label>
          Category
          <select name="category">
            {categories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label>
          Condition
          <select name="condition" defaultValue="Good">
            {conditions.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
      </div>
      <label>
        Pick-up location
        <input
          name="location"
          required
          minLength="2"
          maxLength="100"
          placeholder="e.g. Central Library"
        />
      </label>
      <label>
        Description
        <textarea
          rows={3}
          name="description"
          required
          minLength="10"
          maxLength="1500"
          placeholder="What’s included? Mention any quirks or wear."
        />
      </label>
      <PickupTerms owner />
      {error}
      <button className="primary" disabled={busy || reading}>
        {busy ? 'Publishing…' : 'Publish listing'}
      </button>
    </form>
  );
}

function PickupTerms({ owner, accepted, onAccept, busy }) {
  return (
    <div className="pickup-terms">
      <div className="row">
        <IdCard size={21} aria-hidden="true" />
        <strong>ID card required at pickup</strong>
      </div>
      <p id="pickup-terms">
        {owner
          ? 'Hold a nonessential card, such as a club ID, until the borrower returns your gear. Never copy or photograph it.'
          : 'Leave a nonessential card, such as a club ID, with the lender until you return the gear. Keep government IDs and access cards with you.'}
      </p>
      {onAccept && (
        <label className="check">
          <input
            type="checkbox"
            checked={accepted}
            disabled={busy}
            aria-describedby="pickup-terms"
            onChange={(e) => onAccept(e.target.checked)}
          />
          I’ll leave an ID card at pickup
        </label>
      )}
    </div>
  );
}

export function ItemDetails({ item, dates, user, book, busy, error, remove, clearError }) {
  const [range, setRange] = useState(dates || { start: today(), end: today() });
  const [confirm, setConfirm] = useState(false);
  const [idPledgeAccepted, setIdPledgeAccepted] = useState(false);
  const mine = item.owner.id === user?.id;
  const valid = validDates(range),
    free = available(item, range);
  const days = lengthInDays(range);
  const overdue = item.busy.some((b) => b.status === 'collected' && b.end < today());
  const alternative = !mine && !free ? suggestDates(item, range) : null;
  function changeRange(value) {
    setRange(value);
    clearError();
  }
  return (
    <div className="details">
      <div className="detail-photo">
        <Photo image={item.image} />
      </div>
      <div className="form">
        <div className="hint">
          {item.category} · {item.condition}
        </div>
        <h2 id="modal-title">{item.title}</h2>
        <p className="row">
          <MapPin size={17} />
          {item.location}
        </p>
        <p>{item.description}</p>
        <div className="row lender">
          <span className="avatar">{initials(item.owner.name)}</span>
          {mine ? 'Listed by you' : 'Lent by ' + item.owner.name}
        </div>
        {item.busy.length > 0 && (
          <p className="hint">
            {overdue
              ? 'This item is awaiting a late return.'
              : 'Booked for ' + item.busy.map(period).join(', ')}
          </p>
        )}
        {mine ? (
          <>
            <PickupTerms owner />
            {error}
            {confirm ? (
              <>
                <p>Remove this listing from the library?</p>
                <div className="pair">
                  <button className="secondary" disabled={busy} onClick={() => setConfirm(false)}>
                    Keep
                  </button>
                  <button className="danger" disabled={busy} onClick={remove}>
                    Remove
                  </button>
                </div>
              </>
            ) : (
              <button className="secondary" onClick={() => setConfirm(true)}>
                Remove listing
              </button>
            )}
          </>
        ) : (
          <>
            <Dates value={range} onChange={changeRange} disabled={busy} />
            <DateNote />
            <PickupTerms
              accepted={idPledgeAccepted}
              onAccept={user ? setIdPledgeAccepted : undefined}
              busy={busy}
            />
            {error}
            <div aria-live="polite">
              {!valid ? (
                <p className="error">Choose a valid date range.</p>
              ) : free ? (
                <p className="good">
                  Free to borrow · {days} {days === 1 ? 'day' : 'days'}
                </p>
              ) : alternative ? (
                <div className="suggestion">
                  <CalendarCheck size={21} aria-hidden="true" />
                  <div>
                    <span>
                      Next available · {days} {days === 1 ? 'day' : 'days'}
                    </span>
                    <strong>{period(alternative)}</strong>
                  </div>
                  <button
                    type="button"
                    className="secondary"
                    disabled={busy}
                    onClick={() => changeRange(alternative)}
                  >
                    Use these dates
                  </button>
                </div>
              ) : (
                <p className="error">
                  {overdue
                    ? 'Bookings will reopen once the item is returned.'
                    : 'No later dates fit this duration. Try a shorter loan or an earlier start.'}
                </p>
              )}
            </div>
            <button
              className="primary"
              disabled={!valid || !free || busy || (!!user && !idPledgeAccepted)}
              onClick={() => book(range, idPledgeAccepted)}
            >
              {busy ? 'Please wait…' : user ? 'Reserve item' : 'Sign in to reserve'}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

export function Confirmed({ item, range, view }) {
  return (
    <div className="form confirmed">
      <CheckCircle2 size={46} />
      <h2 id="modal-title">Reservation confirmed</h2>
      <p>
        <strong>{item.title}</strong> is yours for {period(range)}.
      </p>
      <p>
        Meet {item.owner.name} at {item.location}. You’ll find their contact in My loans.
      </p>
      <p className="row good">
        <IdCard size={20} aria-hidden="true" /> Bring your ID card for the exchange.
      </p>
      <button className="primary" onClick={view}>
        View my loans
      </button>
    </div>
  );
}
