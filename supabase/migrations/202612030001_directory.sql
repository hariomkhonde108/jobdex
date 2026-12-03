begin;

create table public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) > 0),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  website_url text not null check (website_url ~ '^https?://'),
  career_url text check (career_url ~ '^https?://'),
  logo_url text check (logo_url ~ '^https?://'),
  description text,
  industry text,
  company_type text,
  headquarters text,
  country text check (country ~ '^[A-Z]{2}$'),
  company_size text,
  remote_friendly boolean,
  ats_provider text check (ats_provider in ('greenhouse', 'lever', 'ashby', 'workday')),
  data_source jsonb not null check (
    jsonb_typeof(data_source) = 'array' and jsonb_array_length(data_source) > 0
  ),
  verification_status text not null default 'pending'
    check (verification_status in ('pending', 'verified', 'broken', 'review')),
  last_verified_at timestamptz,
  created_at timestamptz not null default now(),
  check (verification_status <> 'verified' or (career_url is not null and last_verified_at is not null))
);

create index companies_recent_verified on public.companies (created_at desc, id)
  where verification_status = 'verified';
create index companies_filters_verified
  on public.companies (country, industry, company_type) where verification_status = 'verified';
create index companies_search_verified on public.companies using gin (
  to_tsvector('simple', name || ' ' || coalesce(industry, '') || ' ' || coalesce(headquarters, ''))
) where verification_status = 'verified';

create table public.company_submissions (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 200),
  website_url text not null check (website_url ~ '^https?://' and length(website_url) <= 2048),
  career_url text check (career_url ~ '^https?://' and length(career_url) <= 2048),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')),
  created_at timestamptz not null default now()
);

create table public.broken_link_reports (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  details text check (length(details) <= 1000),
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.companies enable row level security;
alter table public.company_submissions enable row level security;
alter table public.broken_link_reports enable row level security;

revoke all on public.companies, public.company_submissions, public.broken_link_reports from public, anon, authenticated;
grant select on public.companies to anon, authenticated;
grant select, insert, update, delete on public.companies, public.company_submissions, public.broken_link_reports to service_role;
create policy "Verified records are public" on public.companies
  for select to anon, authenticated using (verification_status = 'verified');

commit;
