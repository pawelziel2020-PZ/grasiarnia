-- Własne kolory pobrane próbnikiem ze zdjęcia: {name, hex, at}.
alter table public.grasiarnia_records drop constraint grasiarnia_records_kind_check,
 add constraint grasiarnia_records_kind_check check(kind in ('item','box','session','color'));
