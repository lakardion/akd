drop schema if exists trial cascade;
create schema trial;

create table trial.student (
  id uuid primary key,
  name text not null
);

create table trial.payment (
  id bigserial primary key,
  student_id uuid not null references trial.student (id),
  hours numeric not null
);

insert into trial.student (id, name)
values ('00000000-0000-4000-8000-000000000001', 'Trial student');
