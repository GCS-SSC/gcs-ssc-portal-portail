BEGIN;

CREATE TABLE business.agency_fiscal_years (
  agency_id text NOT NULL REFERENCES public.admin_agency(id),
  year integer NOT NULL CHECK (year BETWEEN 1900 AND 2100),
  label text NOT NULL CHECK (length(trim(label)) BETWEEN 1 AND 32),
  starts_on date NOT NULL CHECK (extract(day FROM starts_on) = 1 AND extract(year FROM starts_on) = year),
  PRIMARY KEY (agency_id, year)
);

COMMIT;
