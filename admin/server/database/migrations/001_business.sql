BEGIN;
CREATE SCHEMA IF NOT EXISTS business;

CREATE TABLE business.manual_funding (
  agency_id text PRIMARY KEY REFERENCES public.admin_agency(id),
  revision integer NOT NULL CHECK (revision > 0),
  records jsonb NOT NULL CHECK (
    jsonb_typeof(records) = 'array' AND
    jsonb_array_length(jsonb_path_query_array(records,
      '$[*] ? (@.kind == "budget" || @.kind == "category" || @.kind == "subsection" || @.kind == "lineItem" || @.kind == "streamCategory" || @.kind == "streamLineItem" || @.kind == "outcome" || @.kind == "activity")'
    )) = jsonb_array_length(records)
  )
);

COMMIT;
