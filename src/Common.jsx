import { useEffect, useRef } from 'react';
import { X, Heart, MapPin, CalendarDays, PackageOpen } from 'lucide-react';
import { available, period, presets, today, shift } from './library';

export function Photo({ image }) {
  if (image.startsWith('data:')) return <img className="photo" src={image} alt="" />;
  // The catalog sprite has four columns and three rows with slightly different heights.
  const index = presets.indexOf(image);
  const row = Math.floor(index / 4);
  const top = [1, 341, 655][row],
    height = [338, 311, 368][row];
  const style = {
    backgroundSize: '402% ' + 102400 / height + '%',
    backgroundPosition: ((index % 4) * 100) / 3 + '% ' + (100 * top) / (1024 - height) + '%',
  };
  return <span className="photo" style={style} />;
}

export function Modal({ children, close, wide = false, busy }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      className={wide ? 'wide' : ''}
      ref={ref}
      aria-labelledby="modal-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
      onClick={(e) => {
        if (e.target === ref.current && !busy) close();
      }}
    >
      <div className="sheet">
        <button
          type="button"
          aria-label="Close"
          className="round close"
          disabled={busy}
          onClick={close}
        >
          <X size={19} />
        </button>
        {children}
      </div>
    </dialog>
  );
}

export function Dates({ value, onChange, disabled = false }) {
  const first = today(),
    last = shift(first, 90);
  const limit = shift(value.start || first, 13);
  return (
    <div className="dates">
      <label>
        Pick up
        <input
          type="date"
          disabled={disabled}
          required
          value={value.start}
          min={first}
          max={last}
          onChange={(e) => {
            const start = e.target.value;
            const end =
              start && (value.end < start || value.end > shift(start, 13)) ? start : value.end;
            onChange({ start, end });
          }}
        />
      </label>
      <label>
        Return
        <input
          type="date"
          disabled={disabled}
          required
          value={value.end}
          min={value.start || first}
          max={limit < last ? limit : last}
          onChange={(e) => onChange({ ...value, end: e.target.value })}
        />
      </label>
    </div>
  );
}

export function Grid({ items, user, open, toggleSave, busy, dates }) {
  return (
    <div className="grid">
      {items.map((item) => {
        const saved = user?.saved.includes(item.id);
        const free = available(item, dates);
        return (
          <article key={item.id} className={'card ' + (item.image === 'guitar' ? 'guitar' : '')}>
            <button className="open" onClick={() => open(item)}>
              <span className="media">
                <Photo image={item.image} />
              </span>
              <span className="title">{item.title}</span>
              <span className="place">
                <MapPin size={15} />
                {item.location}
              </span>
              <span className={'availability ' + (free ? '' : 'away')}>
                <i />
                {free
                  ? dates
                    ? 'Available ' + period(dates)
                    : 'Available now'
                  : 'Unavailable today'}
              </span>
            </button>
            <button
              className={'round heart ' + (saved ? 'selected' : '')}
              disabled={busy}
              aria-pressed={!!saved}
              aria-label={(saved ? 'Unsave ' : 'Save ') + item.title}
              onClick={() => toggleSave(item)}
            >
              <Heart size={18} fill={saved ? 'currentColor' : 'none'} />
            </button>
          </article>
        );
      })}
    </div>
  );
}

export function Empty({ title, children, action, label }) {
  return (
    <div className="empty">
      <PackageOpen size={34} />
      <h2>{title}</h2>
      <p>{children}</p>
      <button className="secondary" onClick={action}>
        {label}
      </button>
    </div>
  );
}
export function DateNote() {
  return (
    <p className="hint row">
      <CalendarDays size={16} />
      1–14 days, up to 90 days ahead. Dates use UTC.
    </p>
  );
}
