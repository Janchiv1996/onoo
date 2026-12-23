create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- teachers who joined with an invite code; without a row here an account can do nothing
create table public.teachers (
  id uuid primary key references auth.users on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  is_owner boolean not null default false,
  created_at timestamptz not null default now()
);
-- classes, names, points, badges: small JSON documents, one set per teacher
create table public.docs (
  owner uuid not null default auth.uid() references public.teachers on delete cascade,
  path text not null check (path ~ '^[a-z]+/[A-Za-z0-9_-]{1,60}$'),
  data jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) < 400000),
  updated_at timestamptz not null default now(),
  primary key (owner, path)
);
create table private.codes (
  hash text primary key,
  kind text not null check (kind in ('join', 'reset')),
  makes_owner boolean not null default false,
  for_teacher uuid references public.teachers on delete cascade,
  expires_at timestamptz not null,
  used_at timestamptz
);
create index codes_for_teacher on private.codes (for_teacher);

alter table public.teachers enable row level security;
alter table public.docs enable row level security;
alter table private.codes enable row level security;
revoke all on public.teachers, public.docs from anon, authenticated;
grant select on public.teachers to authenticated;
grant select, insert, update, delete on public.docs to authenticated;
grant all on public.teachers, public.docs to service_role;

create function private.is_teacher() returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.teachers t where t.id = (select auth.uid())) $$;
grant usage on schema private to authenticated;
revoke all on function private.is_teacher() from public;
grant execute on function private.is_teacher() to authenticated;

create policy "own teacher row" on public.teachers for select to authenticated using (id = (select auth.uid()));
create policy "own documents: read" on public.docs for select to authenticated using (owner = (select auth.uid()));
create policy "own documents: add" on public.docs for insert to authenticated with check (owner = (select auth.uid()) and (select private.is_teacher()));
create policy "own documents: change" on public.docs for update to authenticated using (owner = (select auth.uid())) with check (owner = (select auth.uid()) and (select private.is_teacher()));
create policy "own documents: remove" on public.docs for delete to authenticated using (owner = (select auth.uid()));

create function private.touch() returns trigger language plpgsql set search_path = '' as
$$ begin new.updated_at := now(); return new; end $$;
create trigger docs_touch before insert or update on public.docs for each row execute function private.touch();
create function private.limit_docs() returns trigger language plpgsql security definer set search_path = '' as
$$ begin
  if (select count(*) from public.docs d where d.owner = new.owner) >= 600 then raise exception 'too many documents'; end if;
  return new;
end $$;
create trigger docs_limit before insert on public.docs for each row execute function private.limit_docs();

alter publication supabase_realtime add table public.docs;

-- student photos: private bucket, one folder per teacher
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 300000, array['image/jpeg', 'image/png', 'image/webp']);
create policy "own photos: read" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text and (select private.is_teacher()));
create policy "own photos: add" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text and (select private.is_teacher()));
create policy "own photos: remove" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- used only by the account function (service role)
create function public.claim_code(p_hash text, p_kind text) returns table (makes_owner boolean, for_teacher uuid)
language sql security definer set search_path = '' as
$$ update private.codes c set used_at = now()
   where c.hash = p_hash and c.kind = p_kind and c.used_at is null and c.expires_at > now()
   returning c.makes_owner, c.for_teacher $$;
create function public.release_code(p_hash text) returns void language sql security definer set search_path = '' as
$$ update private.codes set used_at = null where hash = p_hash $$;
create function public.add_code(p_hash text, p_kind text, p_for uuid, p_days int) returns void language sql security definer set search_path = '' as
$$ insert into private.codes (hash, kind, for_teacher, expires_at) values (p_hash, p_kind, p_for, now() + make_interval(days => p_days)) $$;
revoke all on function public.claim_code(text, text), public.release_code(text), public.add_code(text, text, uuid, int) from public, anon, authenticated;
grant execute on function public.claim_code(text, text), public.release_code(text), public.add_code(text, text, uuid, int) to service_role;
