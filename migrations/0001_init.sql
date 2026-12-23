create table student (
  id uuid primary key default gen_random_uuid(),
  name text not null check (name <> ''),
  last_name text not null check (last_name <> ''),
  university text,
  faculty text,
  course text,
  is_active boolean not null default true
);

create table teacher (
  id uuid primary key default gen_random_uuid(),
  name text not null check (name <> ''),
  last_name text not null check (last_name <> ''),
  is_active boolean not null default true
);

create table hour_rate (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('TEACHER', 'STUDENT')),
  description text not null,
  rate numeric(12,2) not null,
  is_active boolean not null default true,
  check (rate > 0 or (type = 'STUDENT' and rate = 0))
);

create table hour_package (
  id uuid primary key default gen_random_uuid(),
  description text not null,
  pack_hours numeric(8,2) not null check (pack_hours > 0),
  total_value numeric(12,2) not null check (total_value >= 0)
);

create table payment (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references student,
  hours numeric(8,2) not null check (hours > 0),
  value numeric(14,2) not null check (value >= 0),
  date timestamptz not null,
  payment_method text not null check (payment_method in ('CASH', 'TRANSFER'))
);

create table teacher_payment (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references teacher,
  value numeric(14,2) not null check (value >= 0),
  date timestamptz not null,
  payment_method text not null check (payment_method in ('CASH', 'TRANSFER'))
);

create table class_session (
  id uuid primary key default gen_random_uuid(),
  date timestamptz not null,
  hours numeric(8,2) not null check (hours > 0),
  teacher_id uuid not null references teacher,
  teacher_rate_id uuid not null references hour_rate,
  teacher_rate numeric(12,2) not null check (teacher_rate > 0),
  teacher_payment_id uuid references teacher_payment
);

create table class_session_student (
  class_session_id uuid not null references class_session on delete cascade,
  student_id uuid not null references student,
  primary key (class_session_id, student_id)
);

create table student_debt (
  id uuid primary key default gen_random_uuid(),
  class_session_id uuid not null,
  student_id uuid not null,
  hours numeric(8,2) not null check (hours > 0),
  rate numeric(12,2) not null check (rate > 0),
  payment_id uuid references payment,
  created_at timestamptz not null default now(),
  foreign key (class_session_id, student_id)
    references class_session_student on delete cascade
);

create unique index one_unpaid_debt on student_debt (class_session_id, student_id)
  where payment_id is null;
create index on payment (student_id, date);
create index on payment (date);
create index on teacher_payment (teacher_id, date);
create index on class_session (teacher_id, date);
create index on class_session (date);
create index on class_session (teacher_payment_id);
create index on class_session_student (student_id);
create index on student_debt (student_id);
create index on student_debt (payment_id);

create view student_account as
select s.id as student_id,
  coalesce(p.hours, 0) - coalesce(c.hours, 0) + coalesce(d.hours, 0) as balance,
  coalesce(d.hours, 0) as debt_hours,
  coalesce(d.amount, 0) as debt_amount
from student s
left join (
  select student_id, sum(hours) as hours from payment group by student_id
) p on p.student_id = s.id
left join (
  select cs.student_id, sum(c.hours) as hours
  from class_session_student cs join class_session c on c.id = cs.class_session_id
  group by cs.student_id
) c on c.student_id = s.id
left join (
  select student_id, sum(hours) as hours, sum(round(hours * rate, 2)) as amount
  from student_debt where payment_id is null group by student_id
) d on d.student_id = s.id;
