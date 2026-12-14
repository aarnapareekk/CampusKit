import { useEffect, useState, useRef } from 'react';
import { Plus, Heart, Compass, ArrowLeftRight, LogOut, ChevronDown, Check, X } from 'lucide-react';
import { api, initials } from './library';
import { Modal, Grid, Empty } from './Common';
import Explore, { defaults } from './Explore';
import { Auth, Listing, ItemDetails, Confirmed } from './Forms';
import Loans from './Loans';

const pages = [
  ['explore', 'Explore', Compass],
  ['loans', 'My loans', ArrowLeftRight],
  ['saved', 'Saved', Heart],
];
function route() {
  return pages.find(([key]) => location.hash === '#' + key)?.[0] || 'explore';
}

export default function App() {
  const [page, setPage] = useState(route);
  const [user, setUser] = useState(null);
  const [demo, setDemo] = useState(false);
  const [items, setItems] = useState([]);
  const [loans, setLoans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [modal, setModal] = useState(null);
  const [tab, setTab] = useState('Borrowing');
  const [filters, setFilters] = useState(defaults);
  const loadId = useRef(0);
  const profile = useRef(null);

  // Ignore late reads when a route change or a newer refresh has superseded them.
  async function refresh() {
    const id = ++loadId.current;
    try {
      const [session, catalog] = await Promise.all([api('/session'), api('/items')]);
      if (id !== loadId.current) return;
      const data = session.user ? await api('/loans') : { loans: [] };
      if (id !== loadId.current) return;
      setItems(catalog.items);
      setLoans(data.loans);
      setUser(session.user);
      setDemo(session.demo);
    } catch (err) {
      if (id === loadId.current) throw err;
    }
  }
  useEffect(() => {
    const navigate = () => {
      setPage(route());
      setModal(null);
      setError('');
      window.scrollTo(0, 0);
      if (profile.current) profile.current.open = false;
      refresh()
        .catch((err) => setError(err.message))
        .finally(() => setLoading(false));
    };
    const outside = (e) => {
      if (profile.current && !profile.current.contains(e.target)) profile.current.open = false;
    };
    navigate();
    window.addEventListener('hashchange', navigate);
    document.addEventListener('pointerdown', outside);
    return () => {
      window.removeEventListener('hashchange', navigate);
      document.removeEventListener('pointerdown', outside);
    };
  }, []);
  useEffect(() => {
    if (toast) {
      const id = setTimeout(() => setToast(''), 3200);
      return () => clearTimeout(id);
    }
  }, [toast]);
  function show(next) {
    if (profile.current) profile.current.open = false;
    setError('');
    setModal(next);
  }
  function go(key) {
    show(null);
    if (key === 'explore') setFilters(defaults);
    if (route() === key) {
      setPage(key);
      window.scrollTo(0, 0);
    } else location.hash = key;
  }
  function protect(next) {
    show(user ? next : { type: 'auth', next });
  }
  async function perform(action) {
    if (busy) return;
    // Invalidate any reads that started before this write.
    loadId.current++;
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (err) {
      loadId.current++;
      if (err.status === 401 && user) {
        setUser(null);
        setLoans([]);
        setModal({ type: 'auth' });
      }
      setError(err.message);
      if (err.status === 409) await refresh().catch(() => {});
    } finally {
      setBusy(false);
    }
  }
  function signIn(create, form) {
    perform(async () => {
      const { user: member } = await api(create ? '/register' : '/login', 'POST', form);
      setUser(member);
      const next = modal.next;
      show(next?.type === 'save' ? null : next);
      if (next?.type === 'save') await save(next.item, member);
      else setToast('Welcome, ' + member.name.split(' ')[0]);
      await refresh();
    });
  }
  function logout() {
    perform(async () => {
      await api('/logout', 'POST');
      loadId.current++;
      setUser(null);
      setLoans([]);
      setToast('Signed out');
      setTab('Borrowing');
      go('explore');
    });
  }
  async function save(item, member) {
    const saved = !member.saved.includes(item.id);
    const result = await api('/saved/' + item.id, 'PUT', { saved });
    loadId.current++;
    setUser(result.user);
    setToast(saved ? 'Added to saved items' : 'Removed from saved items');
  }
  function add(data) {
    perform(async () => {
      const { item } = await api('/items', 'POST', data);
      loadId.current++;
      setItems((old) => [item, ...old]);
      go('explore');
      setToast('Your listing is live');
    });
  }
  const item = items.find((i) => i.id === modal?.id);
  function reserve(range, idPledgeAccepted) {
    if (!user) return protect({ ...modal, dates: range });
    perform(async () => {
      await api('/items/' + item.id + '/bookings', 'POST', { ...range, idPledgeAccepted });
      show({ type: 'confirmed', item, range });
      await refresh();
    });
  }
  function remove() {
    perform(async () => {
      await api('/items/' + item.id, 'DELETE');
      show(null);
      setToast('Listing removed');
      await refresh();
    });
  }
  function update(loan, change) {
    perform(async () => {
      await api('/items/' + loan.itemId + '/bookings/' + loan.id, 'PATCH', change);
      setToast(
        change.pledgeReturned ? 'ID card returned · Moved to History' : 'Loan ' + change.status,
      );
      await refresh();
    });
  }
  const open = (i) =>
    show({ type: 'item', id: i.id, dates: page === 'explore' ? filters.dates : null });
  const list = () => protect({ type: 'list' });
  const grid = {
    items,
    user,
    open,
    busy,
    toggleSave: (i) => (user ? perform(() => save(i, user)) : protect({ type: 'save', item: i })),
  };
  const saved = items.filter((i) => user?.saved.includes(i.id));
  const message = error && (
    <p className="error" role="alert">
      {error}
    </p>
  );
  return (
    <>
      <a
        className="skip"
        href="#main"
        onClick={(e) => {
          e.preventDefault();
          document.querySelector('main').focus();
        }}
      >
        Skip to content
      </a>
      <header>
        <div className="wrap top">
          <button className="brand" onClick={() => go('explore')}>
            <img src="/kit.svg" width="38" height="38" alt="" />
            CampusKit
          </button>
          <nav>
            {pages.map(([key, name, Icon]) => (
              <a
                key={key}
                href={'#' + key}
                aria-current={key === page ? 'page' : undefined}
                onClick={() => {
                  if (key === 'loans') setTab('Borrowing');
                  if (key === page) go(key);
                }}
              >
                <Icon size={18} />
                {name}
              </a>
            ))}
          </nav>
          <div className="account">
            <button className="primary" onClick={list}>
              <Plus size={18} />
              List an item
            </button>
            {user ? (
              <details
                className="profile"
                ref={profile}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') profile.current.open = false;
                }}
              >
                <summary aria-label="Account">
                  <span className="avatar">{initials(user.name)}</span>
                  <ChevronDown size={16} />
                </summary>
                <div className="menu">
                  <strong>{user.name}</strong>
                  <span>{user.email}</span>
                  <button
                    onClick={() => {
                      setTab('My listings');
                      go('loans');
                    }}
                  >
                    My listings
                  </button>
                  <button disabled={busy} onClick={logout}>
                    <LogOut size={16} />
                    Sign out
                  </button>
                </div>
              </details>
            ) : (
              <button className="signin" onClick={() => show({ type: 'auth' })}>
                Sign in
              </button>
            )}
          </div>
        </div>
      </header>
      <main className="wrap" id="main" tabIndex="-1">
        {!modal && message && (
          <div className="notice">
            {message}
            <button className="link" onClick={() => perform(refresh)}>
              Refresh
            </button>
          </div>
        )}
        {loading ? (
          <p role="status" className="empty">
            Opening the library…
          </p>
        ) : page === 'explore' ? (
          <Explore grid={grid} filters={filters} update={setFilters} />
        ) : !user ? (
          <Empty
            title={page === 'saved' ? 'Your saved items' : 'Your loans'}
            label="Sign in to continue"
            action={() => show({ type: 'auth' })}
          >
            Sign in to keep track of your gear.
          </Empty>
        ) : page === 'saved' ? (
          <section>
            <div className="sectionhead">
              <h1>Saved items</h1>
            </div>
            {saved.length ? (
              <Grid {...grid} items={saved} />
            ) : (
              <Empty title="Nothing saved yet" label="Browse items" action={() => go('explore')}>
                Tap the heart on an item to find it here later.
              </Empty>
            )}
          </section>
        ) : (
          <Loans
            grid={grid}
            loans={loans}
            tab={tab}
            setTab={setTab}
            list={list}
            explore={() => go('explore')}
            update={update}
            refresh={() => perform(refresh)}
          />
        )}
      </main>
      <footer className="wrap">
        <span>CampusKit</span>
        <span>Free to borrow · Student to student</span>
      </footer>
      {modal && (
        <Modal key={modal.type} wide={modal.type === 'item'} close={() => show(null)} busy={busy}>
          {modal.type === 'auth' && (
            <Auth demo={demo} submit={signIn} busy={busy} error={message} />
          )}
          {modal.type === 'list' && <Listing submit={add} busy={busy} error={message} />}
          {modal.type === 'item' &&
            (item ? (
              <ItemDetails
                item={item}
                dates={modal.dates}
                user={user}
                book={reserve}
                busy={busy}
                error={message}
                clearError={() => setError('')}
                remove={remove}
              />
            ) : (
              <h2 id="modal-title">This listing is no longer available.</h2>
            ))}
          {modal.type === 'confirmed' && (
            <Confirmed
              {...modal}
              view={() => {
                setTab('Borrowing');
                go('loans');
              }}
            />
          )}
        </Modal>
      )}
      {toast && !modal && (
        <div className="toast" role="status">
          <Check size={18} />
          {toast}
          <button aria-label="Dismiss" onClick={() => setToast('')}>
            <X size={16} />
          </button>
        </div>
      )}
    </>
  );
}
