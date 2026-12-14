import { useState } from 'react';
import {
  Search,
  CalendarDays,
  ChevronDown,
  SlidersHorizontal,
  LayoutGrid,
  Camera,
  Monitor,
  Music,
  Volleyball,
  Tent,
  BookOpen,
  ArrowDownUp,
  X,
} from 'lucide-react';
import { categories, conditions, available, period, today, validDates } from './library';
import { Dates, DateNote, Modal, Grid, Empty } from './Common';

const icons = [LayoutGrid, Monitor, Camera, Music, Volleyball, Tent, BookOpen];
const defaults = {
  category: 'All items',
  dates: null,
  condition: '',
  now: false,
  location: '',
  search: '',
  sort: 'Newest',
};

export default function Explore({ grid, filters, update }) {
  const { category, dates, condition, now, location, search, sort } = filters;
  const [panel, setPanel] = useState(null);
  const [draft, setDraft] = useState({});
  const filtersCount = [condition, now, location].filter(Boolean).length;
  function change(values) {
    update({ ...filters, ...values });
  }
  function reset() {
    update(defaults);
  }
  const list = grid.items.filter(
    (item) =>
      (category === 'All items' || item.category === category) &&
      (!condition || item.condition === condition) &&
      (!location || item.location === location) &&
      (!now || available(item)) &&
      (!dates || available(item, dates)) &&
      [item.title, item.category, item.location, item.description, item.owner.name]
        .join(' ')
        .toLowerCase()
        .includes(search.toLowerCase().trim()),
  );
  if (sort === 'Name A–Z') list.sort((a, b) => a.title.localeCompare(b.title));
  if (sort === 'Available first') list.sort((a, b) => Number(available(b)) - Number(available(a)));
  return (
    <>
      <section className="hero">
        <h1>
          Borrow more, <em>buy less.</em>
        </h1>
        <p>Borrow gear for free. Leave an ID card until you return it.</p>
        <div className="searchbar">
          <Search size={20} className="searchicon" />
          <input
            type="search"
            placeholder="Search items…"
            aria-label="Search items"
            value={search}
            onChange={(e) => change({ search: e.target.value })}
          />
          <button
            className="date-button"
            onClick={() => {
              setDraft(dates || { start: today(), end: today() });
              setPanel('dates');
            }}
          >
            <CalendarDays size={18} />
            {dates ? period(dates) : 'Any dates'}
            <ChevronDown size={15} />
          </button>
        </div>
      </section>
      <div className="tools">
        <div className="categories" aria-label="Categories">
          {['All items', ...categories].map((label, i) => {
            const Icon = icons[i];
            return (
              <button
                key={label}
                aria-pressed={category === label}
                className="pill"
                onClick={() => change({ category: label })}
              >
                <Icon size={17} />
                {label}
              </button>
            );
          })}
        </div>
        <button
          className="pill filter"
          onClick={() => {
            setDraft({ condition, now, location });
            setPanel('filters');
          }}
        >
          <SlidersHorizontal size={16} />
          Filters{filtersCount > 0 ? ' (' + filtersCount + ')' : ''}
        </button>
      </div>
      <div className="sectionhead">
        <h2>
          {category === 'All items' ? 'Browse items' : category} <span>{list.length}</span>
        </h2>
        {(search || dates || filtersCount > 0 || category !== 'All items') && (
          <button className="link reset" onClick={reset}>
            <X size={15} />
            Clear all
          </button>
        )}
        <label className="sort">
          <ArrowDownUp size={16} />
          {sort}
          <ChevronDown size={15} />
          <select
            aria-label="Sort items"
            value={sort}
            onChange={(e) => change({ sort: e.target.value })}
          >
            <option>Newest</option>
            <option>Available first</option>
            <option>Name A–Z</option>
          </select>
        </label>
      </div>
      {list.length ? (
        <Grid {...grid} items={list} dates={dates} />
      ) : (
        <Empty action={reset} title="No matching items" label="Clear filters">
          Try another search or a different date.
        </Empty>
      )}
      {panel && (
        <Modal close={() => setPanel(null)}>
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault();
              change(panel === 'dates' ? { dates: draft } : draft);
              setPanel(null);
            }}
          >
            {panel === 'dates' ? (
              <>
                <h2 id="modal-title">When do you need it?</h2>
                <Dates value={draft} onChange={setDraft} />
                <DateNote />
              </>
            ) : (
              <>
                <h2 id="modal-title">Filters</h2>
                <label>
                  Condition
                  <select
                    value={draft.condition}
                    onChange={(e) => setDraft({ ...draft, condition: e.target.value })}
                  >
                    <option value="">All conditions</option>
                    {conditions.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Pick-up location
                  <select
                    value={draft.location}
                    onChange={(e) => setDraft({ ...draft, location: e.target.value })}
                  >
                    <option value="">All locations</option>
                    {[...new Set(grid.items.map((i) => i.location))].sort().map((l) => (
                      <option key={l}>{l}</option>
                    ))}
                  </select>
                </label>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={draft.now}
                    onChange={(e) => setDraft({ ...draft, now: e.target.checked })}
                  />
                  Available today
                </label>
              </>
            )}
            <div className="split">
              <button
                type="button"
                className="link"
                onClick={() => {
                  change(
                    panel === 'dates'
                      ? { dates: null }
                      : { condition: '', now: false, location: '' },
                  );
                  setPanel(null);
                }}
              >
                Clear
              </button>
              <button className="primary" disabled={panel === 'dates' && !validDates(draft)}>
                Apply {panel}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
export { defaults };
