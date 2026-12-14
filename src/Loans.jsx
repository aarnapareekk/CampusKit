import { useState } from 'react';
import { RefreshCw, CalendarDays, MapPin, Mail, IdCard } from 'lucide-react';
import { Empty, Photo, Grid } from './Common';
import { period, today } from './library';

function awaitingPledge(loan) {
  return loan.status === 'returned' && loan.idPledgeAccepted && !loan.pledgeReturned;
}

export default function Loans({ grid, loans, update, refresh, explore, list, tab, setTab }) {
  const [showHistory, setShowHistory] = useState(false);
  const lender = tab === 'Lending',
    mine = tab === 'My listings';
  const items = grid.items.filter((i) => i.owner.id === grid.user.id);
  const matching = loans.filter((l) => l[lender ? 'owner' : 'borrower'].id === grid.user.id);
  const records = matching.filter((loan) => {
    // Gear can be on the shelf while its borrower still needs to confirm a pledge.
    const pending = !lender && awaitingPledge(loan);
    const complete = ['returned', 'cancelled'].includes(loan.status) && !pending;
    return showHistory === complete;
  });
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
                onClick={() => setShowHistory(!!i)}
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
                    <PickupNote loan={l} lender={lender} />
                  </div>
                  <LoanActions
                    key={l.status}
                    loan={l}
                    lender={lender}
                    waiting={checkedOut.has(l.itemId)}
                    busy={grid.busy}
                    update={update}
                  />
                </article>
              );
            })
          )}
        </>
      )}
    </section>
  );
}

function PickupNote({ loan, lender }) {
  if (!loan.idPledgeAccepted || loan.status === 'cancelled') return null;
  let message;
  if (loan.status === 'reserved') {
    message = lender
      ? 'Collect an ID card at pickup. Never copy it.'
      : 'Bring an ID card to leave with the lender.';
  } else if (loan.status === 'collected') {
    message = lender
      ? 'Keep the card safe until the gear comes back.'
      : 'Get your ID card back when you return the gear.';
  } else if (loan.pledgeReturned) {
    message = 'Both students confirmed the ID card was returned.';
  } else {
    message = lender
      ? 'Waiting for the borrower to confirm they have their ID card.'
      : 'Only confirm once you have your ID card. If it’s missing, contact the lender.';
  }
  return (
    <p className="pickup-note">
      <IdCard size={17} aria-hidden="true" />
      {message}
    </p>
  );
}

function LoanActions({ loan, lender, waiting, busy, update }) {
  const [confirm, setConfirm] = useState('');
  const { status, idPledgeAccepted } = loan;
  const reserved = status === 'reserved';
  const late = status === 'collected' && loan.end < today();
  const pending = !lender && awaitingPledge(loan);
  const next = reserved ? 'collected' : 'returned';
  const blocked = reserved && (loan.start > today() || waiting);

  if (confirm === 'handover' && !blocked) {
    return (
      <div className="handover">
        <strong>
          {reserved
            ? 'Did you receive the ID card and hand over the gear?'
            : 'Did you get the gear back and return the ID card?'}
        </strong>
        <div className="row">
          <button className="secondary" disabled={busy} onClick={() => setConfirm('')}>
            Go back
          </button>
          <button
            className="primary"
            disabled={busy}
            onClick={() => update(loan, { status: next, handoverConfirmed: true })}
          >
            {reserved ? 'Confirm pickup' : 'Confirm return'}
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="actions">
      <span className={'status ' + (late ? 'late' : '')}>
        {late ? 'Overdue' : pending ? 'Gear returned' : status[0].toUpperCase() + status.slice(1)}
      </span>
      {confirm === 'cancel' ? (
        <div className="row">
          <button disabled={busy} className="link" onClick={() => setConfirm('')}>
            Keep
          </button>
          <button
            disabled={busy}
            className="danger"
            onClick={() => update(loan, { status: 'cancelled' })}
          >
            Confirm cancel
          </button>
        </div>
      ) : (
        <>
          {pending && (
            <button
              className="primary"
              disabled={busy}
              onClick={() => update(loan, { pledgeReturned: true })}
            >
              Got my ID card back
            </button>
          )}
          {lender &&
            (reserved || status === 'collected') &&
            (blocked ? (
              <span className="hint">
                {loan.start > today()
                  ? 'Collect on the first booked day'
                  : 'Waiting for the previous return'}
              </span>
            ) : (
              <button
                disabled={busy}
                className="primary"
                onClick={() =>
                  idPledgeAccepted ? setConfirm('handover') : update(loan, { status: next })
                }
              >
                {reserved ? 'Mark collected' : 'Mark returned'}
              </button>
            ))}
          {reserved && (
            <button className="link" disabled={busy} onClick={() => setConfirm('cancel')}>
              Cancel reservation
            </button>
          )}
        </>
      )}
    </div>
  );
}
