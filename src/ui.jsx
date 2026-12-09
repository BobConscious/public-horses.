import { useTranslation } from 'react-i18next';
import { useEffect, useState } from 'react';
import { fields, listingTypes, profileKinds, supportKinds } from '../shared/catalog.js';
import { useApi } from './http.js';
import { Button, Notice } from './components/controls.jsx';
import { CutLoader } from './components/cut-paper.jsx';
import { siteError, siteI18n } from './i18n.js';

export function fieldName(id) {
  const field = fields.find((entry) => entry.id === id);
  return field ? siteI18n.t('flower.' + id) : id;
}

export function kindName(id) {
  const kind = supportKinds.find((entry) => entry.id === id);
  return kind ? siteI18n.t('support.' + id) : id;
}

export function listingTypeName(id) {
  const type = listingTypes.find((entry) => entry.id === id);
  return siteI18n.t('listing.' + (type?.id ?? 'project'));
}

export function profileKindName(id) {
  const kind = profileKinds.find((entry) => entry.id === id);
  return siteI18n.t('profile.' + (kind?.id ?? 'generic'));
}

export function useLoad(path) {
  const api = useApi();
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState({ data: null, error: null });
  useEffect(() => {
    let active = true;
    if (path) {
      api(path).then(
        (data) => { if (active) setState({ data, error: null }); },
        (error) => { if (active) setState({ data: null, error }); },
      );
    }
    return () => { active = false; };
  }, [api, path, revision]);
  return {
    ...state,
    reload() {
      setState({ data: null, error: null });
      setRevision((value) => value + 1);
    },
  };
}

export function ErrorNotice({ error }) {
  const { t } = useTranslation();
  if (!error) return null;
  return <Notice tone="error">{siteError(t, error)}</Notice>;
}

export function LoadState({ state }) {
  const { t } = useTranslation();
  if (!state.error) return <CutLoader label={t('site.loading')} />;
  return (
    <div className="empty-state">
      <ErrorNotice error={state.error} />
      <Button variant="outline" onClick={state.reload}>{t('action.tryAgain')}</Button>
    </div>
  );
}

export function dateLabel(date) {
  const timestamp = Date.parse(`${date}T12:00:00Z`);
  return Number.isFinite(timestamp)
    ? new Intl.DateTimeFormat(siteI18n.resolvedLanguage, { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(timestamp)
    : date;
}

export function Deadline({ date }) {
  const { t } = useTranslation();
  if (!date) return null;
  return <span className="detail-meta">{t('detail.deadline')} <time dateTime={date}>{dateLabel(date)}</time></span>;
}

export function officialUrl(value) {
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && !url.username && !url.password && !url.hostname.endsWith('.invalid')) return url.href;
  } catch {
    return null;
  }
  return null;
}

export function EmptyProjects({ filtered, onReset }) {
  const { t } = useTranslation();
  return (
    <div className="empty-state">
      <h2>{filtered ? t('catalog.noMatches') : t('catalog.none')}</h2>
      <p>{filtered ? t('catalog.changeFilter') : t('catalog.afterReview')}</p>
      {filtered && <Button variant="outline" onClick={onReset}>{t('catalog.clearFilters')}</Button>}
    </div>
  );
}
