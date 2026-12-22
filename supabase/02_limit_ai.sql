-- Dzienny limit zapytań do Gemini, liczony po stronie bazy.
create table public.grasiarnia_ai_usage(
 owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
 day date not null default (now() at time zone 'UTC')::date,
 used int not null default 0,
 primary key(owner,day));
alter table public.grasiarnia_ai_usage enable row level security;
revoke all on public.grasiarnia_ai_usage from public,anon,authenticated;
grant select on public.grasiarnia_ai_usage to authenticated;
create policy grasiarnia_ai_own on public.grasiarnia_ai_usage for select to authenticated using(owner=(select auth.uid()));
create schema if not exists grasiarnia_private;
revoke all on schema grasiarnia_private from public,anon;
grant usage on schema grasiarnia_private to authenticated;
-- Zwiększa licznik z uprawnieniami właściciela, bo użytkownik nie może sam zmieniać zużycia.
create function grasiarnia_private.ai_slot() returns boolean
language plpgsql volatile security definer set search_path='' as $$
declare n int;
begin
 if auth.uid() is null or not exists(select from asiarnia_private.allowed where email=auth.jwt()->>'email') then raise exception 'not_allowed'; end if;
 insert into public.grasiarnia_ai_usage(owner,used) values(auth.uid(),1)
  on conflict(owner,day) do update set used=public.grasiarnia_ai_usage.used+1 where public.grasiarnia_ai_usage.used<300
  returning used into n;
 return n is not null;
end$$;
revoke all on function grasiarnia_private.ai_slot() from public,anon;
grant execute on function grasiarnia_private.ai_slot() to authenticated;
create function public.grasiarnia_ai_slot() returns boolean
language sql volatile security invoker set search_path='' as $$select grasiarnia_private.ai_slot()$$;
revoke all on function public.grasiarnia_ai_slot() from public,anon;
grant execute on function public.grasiarnia_ai_slot() to authenticated;
notify pgrst,'reload schema';
