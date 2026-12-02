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

CREATE TABLE portal_organization (
  id text PRIMARY KEY,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE portal_membership (
  organization_id text NOT NULL REFERENCES portal_organization(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES "user"(id),
  role text NOT NULL CHECK (role IN ('owner', 'member')),
  PRIMARY KEY (organization_id, user_id)
);
CREATE UNIQUE INDEX portal_membership_owner_idx ON portal_membership (organization_id) WHERE role = 'owner';
CREATE INDEX portal_membership_user_idx ON portal_membership (user_id);

CREATE TABLE portal_invitation (
  id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES portal_organization(id) ON DELETE CASCADE,
  email text NOT NULL CHECK (email = lower(email)),
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  accepted_at timestamptz,
  revoked_at timestamptz
);

CREATE TABLE portal_subject_grant (
  organization_id text NOT NULL,
  user_id text NOT NULL,
  agency_id text NOT NULL CHECK (agency_id <> ''),
  kind text NOT NULL CHECK (kind IN ('opportunity', 'agreement')),
  record_id text NOT NULL,
  subject text NOT NULL CHECK (subject <> ''),
  role text NOT NULL CHECK (role IN ('viewer', 'contributor', 'manager')),
  FOREIGN KEY (organization_id, user_id) REFERENCES portal_membership(organization_id, user_id) ON DELETE CASCADE,
  PRIMARY KEY (organization_id, user_id, agency_id, kind, record_id, subject),
  CHECK ((kind = 'opportunity' AND record_id = '') OR (kind = 'agreement' AND record_id <> ''))
);

CREATE TABLE portal_access_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id text NOT NULL,
  organization_id text NOT NULL,
  action text NOT NULL,
  target_id text NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now()
);
