import { useState } from 'react';
import { RefreshCw, CalendarDays, MapPin, Mail } from 'lucide-react';
import { Empty, Photo, Grid } from './Common';
import { period, today } from './library';

export default function Loans({ grid, loans, update, refresh, explore, list, tab, setTab }) {
  const [cancel, setCancel] = useState('');
  const [showHistory, setShowHistory] = useState(false);
  const lender = tab === 'Lending',
    mine = tab === 'My listings';
  const items = grid.items.filter((i) => i.owner.id === grid.user.id);
  const matching = loans.filter((l) => l[lender ? 'owner' : 'borrower'].id === grid.user.id);
  const records = matching.filter(
    (l) => showHistory === ['returned', 'cancelled'].includes(l.status),
  );
  const checkedOut = new Set(matching.filter((l) => l.status === 'collected').map((l) => l.itemId));
  return (
    <section>
      <div className="sectionhead">
        <h1>My loans</h1>
        <button className="refresh secondary" disabled={grid.busy} onClick={refresh}>
          <RefreshCw size={16} />
          Refresh
        </button>
      </div>
      <div className="tabs">
        {['Borrowing', 'Lending', 'My listings'].map((t) => (
          <button
            key={t}
            aria-pressed={t === tab}
            onClick={() => {
              setTab(t);
              setCancel('');
              setShowHistory(false);
            }}
          >
            {t}
          </button>
        ))}
      </div>
      {mine ? (
        items.length ? (
          <Grid {...grid} items={items} />
        ) : (
          <Empty title="No listings yet" action={list} label="List an item">
            Offer something you can lend to another student.
          </Empty>
        )
      ) : (
        <>
          <div className="loanfilter">
            {['Active', 'History'].map((t, i) => (
              <button
                key={t}
                aria-pressed={showHistory === !!i}
                className="pill"
                onClick={() => {
                  setShowHistory(!!i);
                  setCancel('');
                }}
              >
                {t}
              </button>
            ))}
          </div>
          {!records.length ? (
            <Empty
              title={
                showHistory ? 'No past loans' : lender ? 'No upcoming handovers' : 'No active loans'
              }
              label={lender ? 'List an item' : 'Browse items'}
              action={lender ? list : explore}
            >
              {showHistory
                ? 'Returned and cancelled loans appear here.'
                : lender
                  ? 'Reservations for your items will appear here.'
                  : 'Choose an item and reserve your dates.'}
            </Empty>
          ) : (
            records.map((l) => {
              const person = lender ? l.borrower : l.owner;
              const late = l.status === 'collected' && l.end < today();
              return (
                <article className="loan" key={l.id}>
                  <div className="thumb">
                    <Photo image={l.image} />
                  </div>
                  <div className="loaninfo">
                    <h3>{l.title}</h3>
                    <p className="row">
                      <CalendarDays size={16} />
                      {period(l)}
                      <span>·</span>
                      <MapPin size={16} />
                      {l.location}
                    </p>
                    <p>
                      {lender ? 'Borrowed by ' : 'Lent by '}
                      <a href={'mailto:' + person.email}>
                        <Mail size={14} />
                        {person.name}
                      </a>
                    </p>
                  </div>
                  <div className="actions">
                    <span className={'status ' + (late ? 'late' : '')}>
                      {late ? 'Overdue' : l.status[0].toUpperCase() + l.status.slice(1)}
                    </span>
                    {cancel === l.id ? (
                      <div className="row">
                        <button disabled={grid.busy} className="link" onClick={() => setCancel('')}>
                          Keep
                        </button>
                        <button
                          disabled={grid.busy}
                          className="danger"
                          onClick={() => update(l, 'cancelled')}
                        >
                          Confirm cancel
                        </button>
                      </div>
                    ) : (
                      <>
                        {lender &&
                          l.status === 'reserved' &&
                          l.start <= today() &&
                          (checkedOut.has(l.itemId) ? (
                            <span className="hint">Waiting for the previous return</span>
                          ) : (
                            <button
                              disabled={grid.busy}
                              className="primary"
                              onClick={() => update(l, 'collected')}
                            >
                              Mark collected
                            </button>
                          ))}
                        {lender && l.status === 'reserved' && l.start > today() && (
                          <span className="hint">Collect on the first booked day</span>
                        )}
                        {lender && l.status === 'collected' && (
                          <button
                            disabled={grid.busy}
                            className="primary"
                            onClick={() => update(l, 'returned')}
                          >
                            Mark returned
                          </button>
                        )}
                        {l.status === 'reserved' && (
                          <button
                            className="link"
                            disabled={grid.busy}
                            onClick={() => setCancel(l.id)}
                          >
                            Cancel reservation
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </article>
              );
            })
          )}
        </>
      )}
    </section>
  );
}
