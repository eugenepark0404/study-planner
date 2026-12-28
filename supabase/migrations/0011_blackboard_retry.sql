-- Set when the owner asks for another sign-in; the checker takes it once.
alter table public.blackboard add column retry boolean not null default false;
