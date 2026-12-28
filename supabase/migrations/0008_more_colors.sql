-- Four more colours, for plans and timer subjects alike.
alter table public.items drop constraint items_color_check, add constraint items_color_check
  check (color in ('red', 'orange', 'amber', 'lime', 'green', 'teal', 'blue', 'violet', 'rose', 'slate'));
alter table public.subjects drop constraint subjects_color_check, add constraint subjects_color_check
  check (color in ('red', 'orange', 'amber', 'lime', 'green', 'teal', 'blue', 'violet', 'rose', 'slate'));
