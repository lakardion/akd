import type { ColumnType, Generated } from 'kysely';

/** Decimals are strings, so a JavaScript number is a type error. */
type Decimal = string;
type PaymentMethod = 'CASH' | 'TRANSFER';

export interface StudentTable {
  id: Generated<string>;
  name: string;
  last_name: string;
  university: string | null;
  faculty: string | null;
  course: string | null;
  is_active: Generated<boolean>;
}

export interface TeacherTable {
  id: Generated<string>;
  name: string;
  last_name: string;
  is_active: Generated<boolean>;
}

export interface HourRateTable {
  id: Generated<string>;
  type: 'TEACHER' | 'STUDENT';
  description: string;
  rate: Decimal;
  is_active: Generated<boolean>;
}

export interface HourPackageTable {
  id: Generated<string>;
  description: string;
  pack_hours: Decimal;
  total_value: Decimal;
}

export interface PaymentTable {
  id: Generated<string>;
  student_id: string;
  hours: Decimal;
  value: Decimal;
  date: Date;
  payment_method: PaymentMethod;
}

export interface TeacherPaymentTable {
  id: Generated<string>;
  teacher_id: string;
  value: Decimal;
  date: Date;
  payment_method: PaymentMethod;
}

export interface ClassSessionTable {
  id: Generated<string>;
  date: Date;
  hours: Decimal;
  teacher_id: string;
  teacher_rate_id: string;
  teacher_rate: Decimal;
  teacher_payment_id: string | null;
}

export interface ClassSessionStudentTable {
  class_session_id: string;
  student_id: string;
}

export interface StudentDebtTable {
  id: Generated<string>;
  class_session_id: string;
  student_id: string;
  hours: Decimal;
  rate: Decimal;
  payment_id: string | null;
  created_at: Generated<Date>;
}

/** Postgres refuses every write to this view, because it has joins. */
type ReadOnlyString = ColumnType<string, never, never>;

export interface StudentAccountView {
  student_id: ReadOnlyString;
  balance: ReadOnlyString;
  debt_hours: ReadOnlyString;
  debt_amount: ReadOnlyString;
}

export interface Database {
  student: StudentTable;
  teacher: TeacherTable;
  hour_rate: HourRateTable;
  hour_package: HourPackageTable;
  payment: PaymentTable;
  teacher_payment: TeacherPaymentTable;
  class_session: ClassSessionTable;
  class_session_student: ClassSessionStudentTable;
  student_debt: StudentDebtTable;
  student_account: StudentAccountView;
}
