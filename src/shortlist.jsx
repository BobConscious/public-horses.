import { useTranslation } from 'react-i18next';
import { useEffect, useId, useRef, useState } from 'react';
import { Button } from './components/controls.jsx';
import { OpportunityHelpLink, ProjectCard } from './components/listings.jsx';
import { SavedIcon } from './components/cut-paper.jsx';
import { LoadState, useLoad } from './ui.jsx';
import './shortlist.css';

const storageKey = 'ph-opportunity-choices';
const legacyStorageKey = 'ph-shortlist';
// Tells other parts of this page, such as the header cart, that choices changed.
const changeEvent = 'ph-opportunity-choices';

function readStored(key) {
  try {
    return JSON.parse(window.localStorage.getItem(key));
  } catch {
    return null;
  }
}

function readChoices() {
  const choices = readStored(storageKey);
  const records = Array.isArray(choices?.entries) ? choices.entries : readStored(legacyStorageKey);
  const entries = new Map();
  for (const item of Array.isArray(records) ? records : []) {
    if (typeof item?.id === 'string' && typeof item.title === 'string') {
      entries.set(item.id, { id: item.id, title: item.title });
    }
  }
  const passed = Array.isArray(choices?.passed)
    ? [...new Set(choices.passed.filter((id) => typeof id === 'string' && !entries.has(id)))]
    : [];
  return { entries: [...entries.values()], passed };
}

export function useOpportunityChoices() {
  const [choices, setChoices] = useState(readChoices);
  const [stored, setStored] = useState(true);

  useEffect(() => {
    if (!stored) return;
    function sync(event) {
      if (event.key === storageKey || event.key === legacyStorageKey || event.key === null) setChoices(readChoices());
    }
    function syncHere() { setChoices(readChoices()); }
    window.addEventListener('storage', sync);
    window.addEventListener(changeEvent, syncHere);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener(changeEvent, syncHere);
    };
  }, [stored]);

  function update(change) {
    const next = change(stored ? readChoices() : choices);
    if (stored) {
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(next));
        window.dispatchEvent(new Event(changeEvent));
      } catch {
        setStored(false);
      }
    }
    setChoices(next);
  }

  function save({ id, title }) {
    update(({ entries, passed }) => ({
      entries: entries.some((item) => item.id === id) ? entries : [{ id, title }, ...entries],
      passed: passed.filter((item) => item !== id),
    }));
  }

  function remove(id) {
    update((current) => ({ ...current, entries: current.entries.filter((item) => item.id !== id) }));
  }

  function pass(id) {
    update(({ entries, passed }) => ({
      entries: entries.filter((item) => item.id !== id),
      passed: passed.includes(id) ? passed : [...passed, id],
    }));
  }

  function undoPass(id) {
    update((current) => ({ ...current, passed: current.passed.filter((item) => item !== id) }));
  }

  function undoPasses(ids) {
    update((current) => ({ ...current, passed: current.passed.filter((item) => !ids.includes(item)) }));
  }

  return { ...choices, stored, save, remove, pass, undoPass, undoPasses };
}

export function ShortlistDialog({ entries, stored, load, onRemove, onClose }) {
  const { t } = useTranslation();
  const dialog = useRef(null);
  const title = useRef(null);
  const titleId = useId();
  const projects = new Map(load.data?.projects.map((project) => [project.id, project]));

  useEffect(() => {
    if (!dialog.current.open) dialog.current.showModal();
    title.current.focus();
  }, []);

  function remove(id) {
    onRemove(id);
    title.current.focus({ preventScroll: true });
  }

  return (
    <dialog ref={dialog} className="shortlist-dialog" aria-labelledby={titleId} onClose={onClose}>
      <header className="shortlist-header">
        <div>
          <h2 id={titleId} ref={title} tabIndex={-1}>{t('shortlist.heading')}</h2>
          <p>{stored ? t('shortlist.stored') : t('shortlist.temporary')}</p>
        </div>
        <Button variant="outline" onClick={() => dialog.current.close()}>{t('action.done')}</Button>
      </header>
      <div className="shortlist-items">
        {!entries.length ? <p>{t('shortlist.hint')}</p>
          : !load.data ? <LoadState state={load} />
            : entries.map((entry) => {
              const project = projects.get(entry.id);
              const removeButton = <Button variant="plain" aria-label={t('shortlist.removeNamed', { title: project?.title ?? entry.title })}
                onClick={() => remove(entry.id)}>{t('action.remove')}</Button>;
              return project?.open ? (
                <ProjectCard key={entry.id} project={project} heading="h3" helpAction
                  actions={<><OpportunityHelpLink project={project} fromShortlist />{removeButton}</>} />
              ) : (
                <article key={entry.id} className="project-card">
                  <h3>{entry.title}</h3>
                  <p className="shortlist-unavailable">{t('shortlist.unavailable')}</p>
                  <div className="project-card-actions">{removeButton}</div>
                </article>
              );
            })}
      </div>
    </dialog>
  );
}

function SavedDialog({ shortlist, onClose }) {
  const load = useLoad('/projects');
  return <ShortlistDialog entries={shortlist.entries} stored={shortlist.stored} load={load}
    onRemove={shortlist.remove} onClose={onClose} />;
}

// Saved opportunities live in the header, top right, like a cart.
export function SavedButton({ dock = false }) {
  const { t } = useTranslation();
  const shortlist = useOpportunityChoices();
  const button = useRef(null);
  const [open, setOpen] = useState(() => new URLSearchParams(window.location.search).get('shortlist') === '1');
  const count = shortlist.entries.length;

  function show(next) {
    setOpen(next);
    const url = new URL(window.location.href);
    if (next) url.searchParams.set('shortlist', '1');
    else url.searchParams.delete('shortlist');
    window.history.replaceState(window.history.state, '', url);
    if (!next) button.current?.focus({ preventScroll: true });
  }

  const label = count ? t('shortlist.withCount', { count }) : t('shortlist.title');
  const badge = count > 0 && <span className="header-saved-count" aria-hidden="true">{count}</span>;
  return <>
    {dock ? (
      <button ref={button} type="button" className="dock-item" aria-haspopup="dialog" aria-label={label}
        aria-current={open ? 'page' : undefined} onClick={() => show(true)}>
        <span className="dock-icon"><SavedIcon size={22} />{badge}</span>
        <span className="dock-label" aria-hidden="true">{t('shortlist.saved')}</span>
      </button>
    ) : (
      <Button ref={button} variant="outline" className="header-saved" aria-haspopup="dialog" aria-label={label} onClick={() => show(true)}>
        <SavedIcon size={22} />
        {badge}
      </Button>
    )}
    {open && <SavedDialog shortlist={shortlist} onClose={() => show(false)} />}
  </>;
}
