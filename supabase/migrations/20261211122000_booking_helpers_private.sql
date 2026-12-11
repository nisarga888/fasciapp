-- Internal helpers: clients read open times only through fa_booking_offer / fa_open_slots.
revoke execute on function public.fa_open_slots_at(uuid) from anon, authenticated;
revoke execute on function public.fa_booking_locations(uuid) from anon;
grant execute on function public.fa_open_slots_at(uuid) to service_role;
grant execute on function public.fa_booking_locations(uuid) to authenticated, service_role;
