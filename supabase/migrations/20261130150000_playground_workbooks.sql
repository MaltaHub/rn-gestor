-- Playground salvo na nuvem por usuario (campos aprovados pelo Kaic, 2026-11-30).
-- Uma linha por usuario com a pasta inteira (mesmo formato do localStorage).
-- `revisao` = trava otimista: o cliente manda a revisao que leu; se outra aba ou
-- outro computador salvou antes, a API devolve 409 e o usuario escolhe qual manter.
-- Fora da auditoria e do backup no Sheets de proposito: salva a cada poucos
-- segundos e o JSON grande lotaria o log e o limite de celula do Sheets.

create table if not exists public.playground_workbooks (
  user_id uuid primary key references auth.users (id) on update cascade on delete cascade,
  workbook jsonb not null,
  revisao integer not null default 1 check (revisao > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint playground_workbooks_tamanho check (pg_column_size(workbook) <= 5 * 1024 * 1024),
  constraint playground_workbooks_objeto check (jsonb_typeof(workbook) = 'object')
);

comment on table public.playground_workbooks is
  'Pasta do Playground de cada usuario (sincronizada pela API). Sem auditoria e sem backup no Sheets.';
comment on column public.playground_workbooks.revisao is
  'Sobe a cada gravacao; o cliente manda a que leu (409 se mudou).';

alter table public.playground_workbooks enable row level security;
revoke all on public.playground_workbooks from anon, authenticated;

drop trigger if exists trg_playground_workbooks_timestamps on public.playground_workbooks;
create trigger trg_playground_workbooks_timestamps
  before insert or update on public.playground_workbooks
  for each row execute function public.fn_set_timestamps();
