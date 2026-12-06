create table if not exists persona (
  id integer primary key check (id = 1),
  data jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists calls (
  id text primary key,
  data jsonb not null,
  started_at timestamptz not null default now(),
  external_id text
);

create index if not exists calls_started_at_idx on calls (started_at desc);
create index if not exists calls_external_id_idx on calls (external_id);

create table if not exists whatsapp_inbox (
  id text primary key,
  call_id text,
  data jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists whatsapp_inbox_created_at_idx on whatsapp_inbox (created_at desc);
