CREATE TABLE "user" (
  id text PRIMARY KEY,
  name text NOT NULL,
  email text NOT NULL UNIQUE CHECK (email = lower(email)),
  "emailVerified" boolean NOT NULL,
  image text,
  "createdAt" timestamptz NOT NULL,
  "updatedAt" timestamptz NOT NULL
);

CREATE TABLE "session" (
  id text PRIMARY KEY,
  token text NOT NULL UNIQUE,
  "expiresAt" timestamptz NOT NULL,
  "createdAt" timestamptz NOT NULL,
  "updatedAt" timestamptz NOT NULL,
  "ipAddress" text,
  "userAgent" text,
  "userId" text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE
);
CREATE INDEX auth_session_user_id_idx ON "session" ("userId");

CREATE TABLE account (
  id text PRIMARY KEY,
  "accountId" text NOT NULL,
  "providerId" text NOT NULL,
  "userId" text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  "accessToken" text,
  "refreshToken" text,
  "idToken" text,
  "accessTokenExpiresAt" timestamptz,
  "refreshTokenExpiresAt" timestamptz,
  scope text,
  password text,
  "createdAt" timestamptz NOT NULL,
  "updatedAt" timestamptz NOT NULL,
  UNIQUE ("providerId", "accountId")
);
CREATE INDEX auth_account_user_id_idx ON account ("userId");

CREATE TABLE verification (
  id text PRIMARY KEY,
  identifier text NOT NULL,
  value text NOT NULL,
  "expiresAt" timestamptz NOT NULL,
  "createdAt" timestamptz NOT NULL,
  "updatedAt" timestamptz NOT NULL
);
CREATE INDEX auth_verification_identifier_idx ON verification (identifier);

CREATE TABLE admin_root (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  user_id text NOT NULL REFERENCES "user"(id)
);

CREATE TABLE admin_agency (
  id text PRIMARY KEY CHECK (id <> ''),
  name_en text NOT NULL,
  name_fr text NOT NULL,
  source text NOT NULL CHECK (source IN ('manual', 'extension'))
);

CREATE TABLE admin_agency_grant (
  agency_id text NOT NULL REFERENCES admin_agency(id),
  user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('viewer', 'editor', 'administrator')),
  PRIMARY KEY (agency_id, user_id)
);
CREATE INDEX admin_agency_grant_user_idx ON admin_agency_grant (user_id);

CREATE TABLE agency_integration_connection (
  id text PRIMARY KEY CHECK (id <> ''),
  agency_id text NOT NULL REFERENCES admin_agency(id),
  UNIQUE (id, agency_id)
);

CREATE TABLE agency_integration_key (
  id text PRIMARY KEY,
  agency_id text NOT NULL CHECK (agency_id <> ''),
  connection_id text NOT NULL CHECK (connection_id <> ''),
  token_hash text NOT NULL UNIQUE,
  operations text[] NOT NULL CHECK (
    cardinality(operations) > 0 AND operations <@ ARRAY['context:write', 'submissions:read', 'submissions:ack']
  ),
  issued_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  FOREIGN KEY (connection_id, agency_id) REFERENCES agency_integration_connection(id, agency_id)
);

CREATE TABLE admin_access_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id text NOT NULL,
  action text NOT NULL,
  target_id text NOT NULL,
  agency_id text,
  occurred_at timestamptz NOT NULL DEFAULT now()
);
