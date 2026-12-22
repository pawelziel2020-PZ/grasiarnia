-- Nowa grASIArnia: osobne tabele i osobny folder zdjęć. Tabele asiarnia_* pozostają bez zmian.
create table public.grasiarnia_state(
 owner uuid primary key default auth.uid() references auth.users(id) on delete cascade,
 rev bigint not null default 0);
create table public.grasiarnia_records(
 owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
 kind text not null check(kind in ('item','box','session')),
 id text not null check(id ~ '^[A-Za-z0-9-]{1,40}$'),
 rev bigint not null,
 data jsonb not null check(jsonb_typeof(data)='object' and pg_column_size(data)<60000),
 primary key(owner,kind,id));
create index grasiarnia_changes on public.grasiarnia_records(owner,rev,kind,id);
create index grasiarnia_photo on public.grasiarnia_records(owner,(data->>'photo')) where kind='item';

alter table public.grasiarnia_state enable row level security;
alter table public.grasiarnia_records enable row level security;
create policy grasiarnia_state_own on public.grasiarnia_state to authenticated
 using(owner=(select auth.uid()) and exists(select from asiarnia_private.allowed where email=(select auth.jwt()->>'email')))
 with check(owner=(select auth.uid()) and exists(select from asiarnia_private.allowed where email=(select auth.jwt()->>'email')));
create policy grasiarnia_records_own on public.grasiarnia_records to authenticated
 using(owner=(select auth.uid()) and exists(select from asiarnia_private.allowed where email=(select auth.jwt()->>'email')))
 with check(owner=(select auth.uid()) and exists(select from asiarnia_private.allowed where email=(select auth.jwt()->>'email')));
revoke all on public.grasiarnia_state,public.grasiarnia_records from public,anon,authenticated;
grant select,insert,update on public.grasiarnia_state,public.grasiarnia_records to authenticated;

-- Zapis zmienia tylko podane pola, więc dwa urządzenia nie nadpisują sobie całych rekwizytów.
create function public.grasiarnia_push(changes jsonb) returns bigint
language plpgsql volatile security invoker set search_path='' as $$
declare v bigint;
begin
 if auth.uid() is null then raise exception 'not_allowed'; end if;
 if jsonb_typeof(changes) is distinct from 'array' or jsonb_array_length(changes) not between 1 and 500
  or exists(select from jsonb_array_elements(changes) c where jsonb_typeof(c->'set') is distinct from 'object') then raise exception 'invalid_changes'; end if;
 insert into public.grasiarnia_state(rev) values(1)
  on conflict(owner) do update set rev=public.grasiarnia_state.rev+1 returning rev into v;
 insert into public.grasiarnia_records as r(kind,id,rev,data)
  select c->>'kind',c->>'id',v,c->'set' from jsonb_array_elements(changes) c
  on conflict(owner,kind,id) do update set data=r.data||excluded.data,rev=v;
 return v;
end$$;

create function public.grasiarnia_pull(after_rev bigint, after_kind text, after_id text, lim int default 500)
returns table(kind text,id text,rev bigint,data jsonb)
language sql stable security invoker set search_path='' as $$
 select r.kind,r.id,r.rev,r.data from public.grasiarnia_records r
 where r.owner=(select auth.uid()) and (r.rev,r.kind,r.id)>(after_rev,after_kind,after_id)
 order by r.rev,r.kind,r.id limit least(greatest(lim,1),1000)
$$;

create function public.grasiarnia_usage() returns bigint
language sql stable security invoker set search_path='' as $$
 select coalesce(sum((metadata->>'size')::bigint),0)::bigint from storage.objects
 where bucket_id in ('grasiarnia','asiarnia') and (storage.foldername(name))[1]=(select auth.uid())::text
$$;

-- Podtrzymuje aktywność darmowego projektu. Nie zwraca żadnych danych.
create function public.grasiarnia_ping() returns int language sql stable security invoker set search_path='' as $$select 1$$;

revoke all on function public.grasiarnia_push(jsonb),public.grasiarnia_pull(bigint,text,text,int),public.grasiarnia_usage(),public.grasiarnia_ping() from public,anon;
grant execute on function public.grasiarnia_push(jsonb),public.grasiarnia_pull(bigint,text,text,int),public.grasiarnia_usage() to authenticated;
grant execute on function public.grasiarnia_ping() to anon,authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('grasiarnia','grasiarnia',false,5242880,array['image/jpeg']);
create policy grasiarnia_read on storage.objects for select to authenticated
 using(bucket_id='grasiarnia' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy grasiarnia_add on storage.objects for insert to authenticated
 with check(bucket_id='grasiarnia' and (storage.foldername(name))[1]=(select auth.uid())::text
  and exists(select from asiarnia_private.allowed where email=(select auth.jwt()->>'email')));
-- Plik zdjęcia można skasować dopiero, gdy żaden istniejący rekwizyt go nie używa.
create policy grasiarnia_remove on storage.objects for delete to authenticated
 using(bucket_id='grasiarnia' and (storage.foldername(name))[1]=(select auth.uid())::text
  and not exists(select from public.grasiarnia_records r where r.owner=(select auth.uid()) and r.kind='item'
   and r.data->>'photo'=split_part(storage.objects.name,'/',2) and coalesce((r.data->>'gone')::boolean,false)=false));
notify pgrst,'reload schema';
