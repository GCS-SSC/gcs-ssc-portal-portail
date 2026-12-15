SELECT audit.track_table('business.agency_fiscal_years', 'agency_id',
  ARRAY['agency_id', 'year'], ARRAY[]::text[]);
