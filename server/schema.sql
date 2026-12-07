CREATE TABLE IF NOT EXISTS members (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  reviewer INTEGER NOT NULL DEFAULT 0 CHECK (reviewer IN (0, 1)),
  concern_steward INTEGER NOT NULL DEFAULT 0 CHECK (concern_steward IN (0, 1))
) STRICT;

CREATE TABLE IF NOT EXISTS member_identities (
  issuer TEXT NOT NULL,
  subject TEXT NOT NULL,
  member_id TEXT NOT NULL UNIQUE REFERENCES members(id) ON DELETE CASCADE,
  PRIMARY KEY (issuer, subject)
) STRICT;

CREATE TABLE IF NOT EXISTS volunteer_profiles (
  member_id TEXT PRIMARY KEY NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  preferences TEXT NOT NULL CHECK (json_valid(preferences))
) STRICT;

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS session_expiry ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  owner_id TEXT NOT NULL REFERENCES members(id),
  title TEXT NOT NULL,
  organization TEXT NOT NULL,
  location TEXT NOT NULL,
  summary TEXT NOT NULL,
  story TEXT NOT NULL,
  volunteer_fit TEXT NOT NULL DEFAULT '',
  completion TEXT NOT NULL DEFAULT '',
  service_mode TEXT NOT NULL DEFAULT '' CHECK (service_mode IN ('', 'local', 'online')),
  social_energy TEXT NOT NULL DEFAULT '' CHECK (social_energy IN ('', 'quiet', 'parallel', 'group')),
  effort_minutes INTEGER CHECK (effort_minutes > 0),
  accepts_offers INTEGER NOT NULL DEFAULT 0 CHECK (accepts_offers IN (0, 1)),
  field TEXT NOT NULL CHECK (field IN ('nourishment', 'health', 'relationships',
    'livelihood', 'happiness', 'partnership')),
  ends_at TEXT NOT NULL,
  proof_url TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('draft', 'submitted', 'changes_requested', 'published', 'closed')),
  fulfilled_at TEXT,
  version INTEGER NOT NULL CHECK (version >= 1),
  art TEXT NOT NULL DEFAULT '',
  demo INTEGER NOT NULL DEFAULT 0 CHECK (demo IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS projects_by_owner ON projects(owner_id, updated_at);
CREATE INDEX IF NOT EXISTS projects_directory ON projects(status, ends_at);
CREATE UNIQUE INDEX IF NOT EXISTS projects_owner_identity ON projects(id, owner_id);

CREATE TABLE IF NOT EXISTS profiles (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  owner_id TEXT NOT NULL REFERENCES members(id),
  kind TEXT NOT NULL CHECK (kind IN ('person', 'organization')),
  demo INTEGER NOT NULL DEFAULT 0 CHECK (demo IN (0, 1)),
  legacy_name TEXT,
  UNIQUE (id, owner_id),
  UNIQUE (owner_id, demo, legacy_name)
) STRICT;
CREATE INDEX IF NOT EXISTS profiles_by_owner ON profiles(owner_id);
CREATE UNIQUE INDEX IF NOT EXISTS person_profile_per_owner ON profiles(owner_id) WHERE kind = 'person';

CREATE TABLE IF NOT EXISTS profile_creation_requests (
  owner_id TEXT NOT NULL,
  request_id TEXT NOT NULL,
  profile_id TEXT NOT NULL,
  PRIMARY KEY (owner_id, request_id),
  FOREIGN KEY (profile_id, owner_id) REFERENCES profiles(id, owner_id) ON DELETE CASCADE
) STRICT;

CREATE TABLE IF NOT EXISTS profile_revisions (
  profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  version INTEGER NOT NULL CHECK (version >= 1),
  name TEXT NOT NULL,
  bio TEXT NOT NULL,
  location TEXT NOT NULL,
  website_url TEXT NOT NULL,
  PRIMARY KEY (profile_id, version)
) STRICT;

CREATE TABLE IF NOT EXISTS project_profiles (
  project_id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  profile_id TEXT NOT NULL,
  profile_version INTEGER NOT NULL,
  listing_type TEXT NOT NULL DEFAULT 'project' CHECK (listing_type IN ('project', 'volunteer', 'event')),
  schedule TEXT NOT NULL DEFAULT '',
  FOREIGN KEY (project_id, owner_id) REFERENCES projects(id, owner_id) ON DELETE CASCADE,
  FOREIGN KEY (profile_id, owner_id) REFERENCES profiles(id, owner_id),
  FOREIGN KEY (profile_id, profile_version) REFERENCES profile_revisions(profile_id, version)
) STRICT;
CREATE INDEX IF NOT EXISTS projects_by_profile ON project_profiles(profile_id, profile_version);

CREATE TABLE IF NOT EXISTS organization_garden_plots (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  event_date TEXT NOT NULL,
  start_time TEXT NOT NULL DEFAULT '',
  outcome TEXT NOT NULL CHECK (length(outcome) BETWEEN 1 AND 360),
  volunteer_count INTEGER NOT NULL CHECK (volunteer_count BETWEEN 0 AND 9007199254740991),
  next_project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
  visible INTEGER NOT NULL DEFAULT 1 CHECK (visible IN (0, 1)),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  UNIQUE (project_id, event_date, start_time)
) STRICT;

CREATE TABLE IF NOT EXISTS practice_invitations (
  profile_id TEXT PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
  details TEXT NOT NULL,
  visible INTEGER NOT NULL CHECK (visible IN (0, 1)),
  version INTEGER NOT NULL CHECK (version > 0)
) STRICT;

CREATE TABLE IF NOT EXISTS project_places (
  project_id TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
  place_id TEXT NOT NULL CHECK (length(place_id) BETWEEN 1 AND 128)
) STRICT;

CREATE TABLE IF NOT EXISTS project_shifts (
  project_id TEXT PRIMARY KEY NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  start_local TEXT NOT NULL,
  end_local TEXT NOT NULL,
  starts_at TEXT NOT NULL,
  ends_at TEXT NOT NULL CHECK (ends_at > starts_at),
  time_zone TEXT NOT NULL,
  bring TEXT NOT NULL,
  crew TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS shift_reports (
  project_id TEXT PRIMARY KEY NOT NULL REFERENCES project_shifts(project_id) ON DELETE CASCADE,
  outcome TEXT NOT NULL CHECK (length(outcome) BETWEEN 1 AND 360),
  visible INTEGER NOT NULL CHECK (visible IN (0, 1)),
  version INTEGER NOT NULL CHECK (version >= 1),
  recorded_at TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS shift_welcomes (
  project_id TEXT PRIMARY KEY REFERENCES project_shifts(project_id) ON DELETE CASCADE,
  details TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS venue_media (
  id TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL REFERENCES members(id),
  content_type TEXT NOT NULL CHECK (content_type IN ('image/webp', 'video/mp4', 'video/webm')),
  alt TEXT NOT NULL,
  bytes BLOB NOT NULL CHECK (length(bytes) > 0)
) STRICT;

CREATE TABLE IF NOT EXISTS venues (
  id TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL REFERENCES members(id),
  profile_id TEXT NOT NULL REFERENCES profiles(id),
  version INTEGER NOT NULL CHECK (version > 0),
  details TEXT NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS venues_by_owner ON venues(owner_id, id);

CREATE TABLE IF NOT EXISTS shift_venues (
  project_id TEXT PRIMARY KEY NOT NULL REFERENCES project_shifts(project_id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL REFERENCES members(id),
  venue_id TEXT NOT NULL REFERENCES venues(id),
  request_id TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  details TEXT NOT NULL,
  UNIQUE (owner_id, request_id)
) STRICT;

CREATE TABLE IF NOT EXISTS project_images (
  project_id TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
  alt TEXT NOT NULL CHECK (length(alt) BETWEEN 1 AND 200),
  bytes BLOB NOT NULL CHECK (length(bytes) > 0)
) STRICT;

CREATE TABLE IF NOT EXISTS needs (
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('funding', 'supplies', 'time', 'skills')),
  detail TEXT NOT NULL,
  url TEXT NOT NULL,
  PRIMARY KEY (project_id, type)
) STRICT;

CREATE TABLE IF NOT EXISTS volunteer_offers (
  id TEXT PRIMARY KEY NOT NULL,
  member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('time', 'skills')),
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  availability TEXT NOT NULL,
  note TEXT NOT NULL,
  created_at TEXT NOT NULL,
  confirmed_at TEXT,
  served_minutes INTEGER CHECK (served_minutes IS NULL OR (served_minutes BETWEEN 0 AND 1440 AND confirmed_at IS NOT NULL)),
  UNIQUE (member_id, project_id, type)
) STRICT;
CREATE INDEX IF NOT EXISTS volunteer_offers_by_project ON volunteer_offers(project_id, created_at);

CREATE TABLE IF NOT EXISTS reviews (
  project_id TEXT NOT NULL REFERENCES projects(id),
  version INTEGER NOT NULL CHECK (version >= 1),
  reviewer_id TEXT NOT NULL REFERENCES members(id),
  decision TEXT NOT NULL CHECK (decision IN ('publish', 'changes_requested')),
  note TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (project_id, version)
) STRICT;

CREATE TABLE IF NOT EXISTS seeds (
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  request_id TEXT NOT NULL,
  project_id TEXT NOT NULL REFERENCES projects(id),
  project_title TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('funding', 'supplies', 'time', 'skills')),
  intention TEXT NOT NULL CHECK (intention IN ('nourishment', 'health', 'relationships',
    'livelihood', 'happiness', 'partnership')),
  note TEXT NOT NULL,
  reflection TEXT NOT NULL DEFAULT '',
  quality TEXT NOT NULL DEFAULT '' CHECK (quality IN ('', 'generosity', 'patience', 'steadiness', 'non-harm')),
  created_at TEXT NOT NULL,
  planted_at TEXT,
  watered_at TEXT,
  waters INTEGER NOT NULL DEFAULT 0 CHECK (waters BETWEEN 0 AND 3),
  plot INTEGER CHECK (plot BETWEEN 1 AND 12),
  harvested_at TEXT,
  UNIQUE (member_id, request_id),
  CHECK (plot IS NULL OR planted_at IS NOT NULL),
  CHECK (waters = 0 OR watered_at IS NOT NULL),
  CHECK (harvested_at IS NULL OR (plot IS NULL AND waters = 3))
) STRICT;
CREATE UNIQUE INDEX IF NOT EXISTS seed_plot ON seeds(member_id, plot) WHERE plot IS NOT NULL;
CREATE INDEX IF NOT EXISTS member_garden ON seeds(member_id, created_at);
CREATE INDEX IF NOT EXISTS project_seeds ON seeds(project_id);

CREATE TABLE IF NOT EXISTS shift_guests (
  token_hash TEXT PRIMARY KEY NOT NULL,
  member_id TEXT UNIQUE REFERENCES members(id) ON DELETE CASCADE,
  valid_until INTEGER NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS unclaimed_shift_passes ON shift_guests(valid_until) WHERE member_id IS NULL;

CREATE TABLE IF NOT EXISTS shift_checkins (
  offer_id TEXT PRIMARY KEY NOT NULL REFERENCES volunteer_offers(id) ON DELETE CASCADE,
  phone TEXT,
  arrived_at TEXT,
  buddy_preference TEXT NOT NULL DEFAULT '' CHECK (buddy_preference IN ('', 'pair', 'welcome')),
  checkout_id TEXT,
  checkout_until INTEGER,
  host_tap INTEGER,
  volunteer_tap INTEGER,
  verified_at TEXT,
  seed_id TEXT UNIQUE REFERENCES seeds(id)
) STRICT;

CREATE TABLE IF NOT EXISTS shift_buddy_links (
  owner_offer TEXT PRIMARY KEY NOT NULL REFERENCES volunteer_offers(id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE,
  claimed_offer TEXT UNIQUE REFERENCES volunteer_offers(id) ON DELETE CASCADE
) STRICT;

CREATE TABLE IF NOT EXISTS shift_pairs (
  newcomer TEXT PRIMARY KEY NOT NULL REFERENCES volunteer_offers(id) ON DELETE CASCADE,
  buddy TEXT NOT NULL UNIQUE REFERENCES volunteer_offers(id) ON DELETE CASCADE,
  CHECK (newcomer <> buddy)
) STRICT;

CREATE TABLE IF NOT EXISTS shift_release_dismissals (
  offer_id TEXT PRIMARY KEY REFERENCES volunteer_offers(id) ON DELETE CASCADE,
  dismissed_at TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS seed_photos (
  id TEXT PRIMARY KEY,
  seed_id TEXT NOT NULL REFERENCES seeds(id) ON DELETE CASCADE,
  source TEXT NOT NULL CHECK (source IN ('volunteer', 'organizer')),
  alt TEXT NOT NULL CHECK (length(alt) BETWEEN 1 AND 200),
  bytes BLOB NOT NULL CHECK (length(bytes) > 0),
  created_at TEXT NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS seed_photo_source ON seed_photos(seed_id, source);

CREATE TABLE IF NOT EXISTS service_confirmations (
  seed_id TEXT PRIMARY KEY REFERENCES seeds(id) ON DELETE CASCADE,
  request_note TEXT NOT NULL,
  requested_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'unable')),
  organizer_note TEXT NOT NULL DEFAULT '',
  decided_by TEXT REFERENCES members(id),
  decided_at TEXT,
  CHECK ((status = 'pending') = (decided_at IS NULL)),
  CHECK ((decided_at IS NULL) = (decided_by IS NULL)),
  CHECK (status <> 'pending' OR organizer_note = '')
) STRICT;

CREATE TABLE IF NOT EXISTS service_feedback (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  volunteer_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  experience TEXT CHECK (experience IN ('helped', 'planned')),
  volunteer_note TEXT NOT NULL DEFAULT '',
  volunteer_sent_at TEXT,
  organizer_note TEXT NOT NULL DEFAULT '',
  organizer_sent_at TEXT,
  UNIQUE (project_id, volunteer_id),
  CHECK ((volunteer_sent_at IS NULL) = (experience IS NULL)),
  CHECK ((volunteer_sent_at IS NULL) = (volunteer_note = '')),
  CHECK ((organizer_sent_at IS NULL) = (organizer_note = ''))
) STRICT;

CREATE TABLE IF NOT EXISTS service_concerns (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  reporter_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  request_id TEXT NOT NULL,
  note TEXT NOT NULL,
  sent_at TEXT NOT NULL,
  reply TEXT NOT NULL DEFAULT '',
  reviewed_by TEXT REFERENCES members(id),
  reviewed_at TEXT,
  UNIQUE (reporter_id, request_id),
  CHECK ((reviewed_at IS NULL) = (reviewed_by IS NULL)),
  CHECK (reviewed_at IS NOT NULL OR reply = '')
) STRICT;
