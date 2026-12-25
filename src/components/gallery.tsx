import { Pencil, Trash2, UserX } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import {
  instant,
  matches,
  fullName,
  isoDay,
  thisMonth,
  type Method,
} from '../format.ts';
import { ActionsMenu } from './actions-menu.tsx';
import { ButtonLink } from './button-link.tsx';
import { ConfirmDialog } from './confirm-dialog.tsx';
import { DateSteps } from './date-steps.tsx';
import { DayField, ListField, MethodField, TextField } from './fields.tsx';
import { FormSheet } from './form-sheet.tsx';
import { Ledger, LedgerTotals, type Column } from './ledger.tsx';
import { MonthHistory } from './month-history.tsx';
import { MonthPicker } from './month-picker.tsx';
import { PageHeader } from './page-header.tsx';
import {
  Band,
  Fact,
  Filters,
  SearchField,
  SortButton,
  SummaryStrip,
} from './person-list.tsx';
import { PeoplePicker, PersonPicker, type Person } from './person-picker.tsx';
import {
  Bone,
  EmptyState,
  ErrorState,
  ErrorText,
  Skeleton,
} from './states.tsx';
import { Button } from './ui/button.tsx';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from './ui/dialog.tsx';
import { Checkbox } from './ui/checkbox.tsx';
import { Label } from './ui/label.tsx';
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from './ui/popover.tsx';
import { RadioGroup, RadioGroupItem } from './ui/radio-group.tsx';
import { Separator } from './ui/separator.tsx';
import { toast } from './ui/toast.tsx';
import { UndoButton } from './undo-payment.tsx';
import { Tooltip, TooltipContent, TooltipTrigger } from './ui/tooltip.tsx';
import {
  ClassRule,
  DateText,
  DebtMark,
  HourBar,
  Hours,
  Money,
  PersonName,
} from './values.tsx';

const person = { name: 'Abril', lastName: 'Acuña' };
/** A class of 1 h that started 30 minutes before the module loaded. */
const running = new Date(Date.now() - 30 * 60_000);

function ListParts() {
  const [text, setText] = useState('');
  const [filter, setFilter] = useState('todos');
  const [isByDebt, setIsByDebt] = useState(false);
  return (
    <div className="flex flex-col gap-3">
      <SearchField label="Buscar alumnos" value={text} onChange={setText} />
      <Filters
        label="Filtrar alumnos"
        value={filter}
        onChange={setFilter}
        items={[
          { value: 'todos', label: 'Todos', count: 24 },
          { value: 'deuda', label: 'Con deuda' },
        ]}
      />
      <Band
        sort="Mayor deuda primero"
        isOn={isByDebt}
        onSort={() => setIsByDebt(!isByDebt)}
      >
        Deben 17 <span className="block text-base font-bold">$ 48.000</span>
      </Band>
      <div>
        <SortButton isOn={isByDebt} onClick={() => setIsByDebt(!isByDebt)}>
          Debe
        </SortButton>
      </div>
    </div>
  );
}

const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="flex flex-col gap-3 border-t py-6">
    <h2 className="text-xl font-bold">{title}</h2>
    <div className="flex flex-wrap items-center gap-3">{children}</div>
  </section>
);

/** Stands in for a write: it takes a second, and `refuse` makes it fail. */
function useFakeWrite() {
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string>();
  const run = (refuse: boolean, onSuccess: () => void) => {
    setIsPending(true);
    setError(undefined);
    setTimeout(() => {
      setIsPending(false);
      if (refuse) setError('El alumno ya existe.');
      else onSuccess();
    }, 1000);
  };
  const reset = () => setError(undefined);
  return { isPending, error, run, reset };
}

function SheetDemo() {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [isInvalid, setIsInvalid] = useState(false);
  const { isPending, error, run, reset } = useFakeWrite();
  const close = () => {
    reset();
    setOpen(false);
    setName('');
    setIsInvalid(false);
  };
  return (
    <>
      <Button onClick={() => setOpen(true)}>Agregar alumno</Button>
      <FormSheet
        open={open}
        onClose={close}
        title="Agregar alumno"
        isDirty={name !== ''}
        isPending={isPending}
        error={error}
        total={
          <p>
            Total <Money value={475000} />
          </p>
        }
        submit="Guardar alumno"
        onSubmit={() => {
          setIsInvalid(!name);
          if (!name) return;
          run(name === 'Repetido', () => {
            close();
            toast.success(`Agregaste a ${name}.`);
          });
        }}
      >
        <label className="flex flex-col gap-1.5 font-semibold">
          Apellido («Repetido» da un error)
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            aria-invalid={isInvalid}
            aria-describedby="name-error"
            className="h-11 border border-input bg-background px-3 text-base font-normal"
          />
        </label>
        <ErrorText id="name-error">
          {isInvalid && 'Escribí el apellido.'}
        </ErrorText>
      </FormSheet>
    </>
  );
}

const people: Person[] = [
  ['Abril', 'Acuña'],
  ['Bruno', 'Benítez'],
  ['Carla', 'Bianchi'],
  ['Maximiliano Ezequiel', 'Fernández de la Fuente Etcheverry'],
  ['Zoe', 'Zárate'],
].map(([name = '', lastName = '']) => ({ id: lastName, name, lastName }));

/** Stands in for the server. A short text takes longer, and «error» fails. */
const search = async (query: string) => {
  await new Promise((resolve) =>
    setTimeout(resolve, query.length < 4 ? 1500 : 500),
  );
  if (query === 'error') throw new Error();
  return people.filter((person) => matches(fullName(person), query));
};

function FieldsDemo() {
  const empty = {
    day: isoDay(),
    time: '08:00',
    hours: '',
    teacher: null as Person | null,
    price: '',
    students: [] as Person[],
    method: 'CASH' as Method,
  };
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState(empty);
  const [isSent, setIsSent] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const set = (change: Partial<typeof empty>) => {
    setValues((old) => ({ ...old, ...change }));
    setIsDirty(true);
  };
  const { day, time, hours, teacher, price, students, method } = values;
  const need = (value: unknown, text: string) =>
    isSent && !value ? text : undefined;
  const close = () => {
    setOpen(false);
    setValues(empty);
    setIsSent(false);
    setIsDirty(false);
  };
  return (
    <>
      <Button onClick={() => setOpen(true)}>Abrir campos</Button>
      <FormSheet
        open={open}
        onClose={close}
        title="Campos"
        isDirty={isDirty}
        isPending={false}
        submit="Guardar campos"
        onSubmit={() => {
          setIsSent(true);
          if (!day || !time || !hours || !teacher || !price) return;
          close();
          toast.success(
            [day, time, hours, fullName(teacher), price, method]
              .concat(students.map(fullName))
              .join(', '),
          );
        }}
      >
        <DayField
          label="Fecha"
          value={day}
          onChange={(day) => set({ day })}
          error={need(day, 'Elegí una fecha.')}
        />
        <TextField
          label="Hora de inicio"
          type="time"
          value={time}
          onChange={(event) => set({ time: event.target.value })}
          error={need(time, 'Escribí la hora.')}
        />
        <TextField
          label="Duración (h)"
          inputMode="decimal"
          value={hours}
          onChange={(event) => set({ hours: event.target.value })}
          error={need(hours, 'Escribí la duración.')}
        />
        <PersonPicker
          label="Profesor"
          placeholder="Buscar profesor"
          search={search}
          value={teacher}
          onChange={(teacher) => set({ teacher })}
          error={need(teacher, 'Elegí un profesor.')}
        />
        <ListField
          label="Precio por hora"
          value={price}
          onChange={(event) => set({ price: event.target.value })}
          error={need(price, 'Elegí un precio.')}
        >
          <option value="">Elegí un precio</option>
          <option>Individual</option>
          <option>Grupal</option>
        </ListField>
        <PeoplePicker
          label="Alumnos (opcional)"
          placeholder="Buscar alumnos"
          search={search}
          value={students}
          onChange={(students) => set({ students })}
        />
        <MethodField value={method} onChange={(method) => set({ method })} />
      </FormSheet>
    </>
  );
}

function ChoicesDemo() {
  const [month, setMonth] = useState(thisMonth);
  const [day, setDay] = useState<string>();
  return (
    <>
      <MonthPicker value={month} onChange={setMonth} />
      <DateSteps
        day={day}
        isWeek={false}
        onChange={setDay}
        onAll={() => setDay(undefined)}
      />
      <Separator />
      <Label>
        <Checkbox defaultChecked /> Clase del 24/12
      </Label>
      <Label>
        <Checkbox checked="indeterminate" /> Diciembre
      </Label>
      <Label>
        <Checkbox disabled /> Clase ya pagada
      </Label>
      <RadioGroup defaultValue="pack" aria-label="Qué compra">
        <Label>
          <RadioGroupItem value="pack" /> Paquete de 8 h
        </Label>
        <Label>
          <RadioGroupItem value="hour" /> Por hora
        </Label>
      </RadioGroup>
      <Popover>
        <PopoverTrigger render={<Button variant="outline" />}>
          Abrir ventana
        </PopoverTrigger>
        <PopoverContent>
          <PopoverTitle>Precio por hora</PopoverTitle>
          Vale para las clases nuevas.
        </PopoverContent>
      </Popover>
    </>
  );
}

function HistoryDemo() {
  const [month, setMonth] = useState('2026-12');
  return (
    <div className="w-full">
      <MonthHistory
        month={month}
        onMonth={setMonth}
        isFetching={false}
        onRetry={() => undefined}
        left={{ label: 'Usó', total: <Hours value="3" /> }}
        right={{ label: 'Compró', total: <Hours value="8" /> }}
        rows={[
          {
            id: 'coming',
            date: instant('2026-12-28', '15:00'),
            isComing: true,
            title: 'Clase con Abril Acuña',
            detail: '15:00 a 16:00',
            left: (
              <>
                <Hours value="1" />
                <span className="block text-sm">
                  <DebtMark />
                </span>
              </>
            ),
          },
          {
            id: 'given',
            date: instant('2026-12-22', '15:00'),
            isComing: false,
            title: 'Clase con Abril Acuña',
            onOpen: () => {},
            detail: '15:00 a 17:00',
            left: <Hours value="2" />,
          },
          {
            id: 'payment',
            date: instant('2026-12-10', '15:00'),
            isComing: false,
            title: <strong>Cobro</strong>,
            detail: 'Efectivo',
            right: <Hours value="8" />,
            action: (
              <UndoButton
                label="Deshacer el cobro de 8 horas"
                onClick={() => {}}
              />
            ),
          },
        ]}
      />
    </div>
  );
}

const ledgerColumns: Column<(typeof ledgerRows)[number]>[] = [
  { head: 'Alumno', cell: (row) => row.name },
  {
    head: 'Desde',
    className: 'lg:w-32',
    cell: (row) => <DateText date={row.since} />,
  },
  {
    head: 'Debe',
    className: 'lg:w-40 text-right',
    cell: (row) => <Money value={row.amount} />,
    subtotal: (rows) => (
      <Money value={rows.reduce((total, row) => total + row.amount, 0)} />
    ),
  },
];
const ledgerRows = [
  {
    id: 'a',
    name: 'Acuña Abril',
    since: instant('2026-10-22', '15:00'),
    amount: 48000,
  },
  {
    id: 'b',
    name: 'Benavídez Clara',
    since: instant('2026-12-01', '15:00'),
    amount: 12000,
  },
];

function ConfirmDemo({
  refuse,
  children,
}: {
  refuse: boolean;
  children: string;
}) {
  const [open, setOpen] = useState(false);
  const { isPending, error, run, reset } = useFakeWrite();
  const close = () => {
    reset();
    setOpen(false);
  };
  return (
    <>
      <Button variant="destructive" onClick={() => setOpen(true)}>
        <Trash2 aria-hidden /> {children}
      </Button>
      <ConfirmDialog
        open={open}
        onClose={close}
        title={
          <>
            ¿Eliminar a <s>Acuña Abril</s>?
          </>
        }
        confirm={
          <>
            <Trash2 aria-hidden /> Eliminar alumno
          </>
        }
        onConfirm={() => run(refuse, close)}
        isPending={isPending}
        error={error}
      >
        Si tiene pagos o clases, no se borra: queda inactivo.
      </ConfirmDialog>
    </>
  );
}

/** Each shared part in its states, for development. */
export function Gallery() {
  return (
    <div className="w-full max-w-4xl px-5 py-6">
      <PageHeader title="Componentes">
        <Tooltip>
          <TooltipTrigger render={<Button variant="outline" />}>
            Con ayuda
          </TooltipTrigger>
          <TooltipContent>La acción principal de la página</TooltipContent>
        </Tooltip>
      </PageHeader>
      <Part title="Botones">
        <Button>Guardar clase</Button>
        <Button variant="secondary">Nuevo</Button>
        <Button variant="outline">Cobrar</Button>
        <Button variant="outline" size="sm">
          Pagar
        </Button>
        <Button variant="ghost">Limpiar</Button>
        <Button variant="link">Este mes</Button>
        <ButtonLink to="/alumnos" variant="outline">
          Ver alumnos
        </ButtonLink>
        <Button disabled>Agregar clase</Button>
        <span className="text-sm text-muted-foreground">
          Primero agregá un profesor.
        </span>
      </Part>
      <Part title="Menú">
        <ActionsMenu
          label="Acciones de Acuña Abril"
          actions={[
            {
              label: 'Editar',
              icon: <Pencil />,
              onSelect: () => toast('Elegiste editar.'),
            },
            {
              label: 'Desactivar',
              icon: <UserX />,
              reason: 'Tiene clases futuras.',
              onSelect: () => {},
            },
            {
              label: 'Eliminar',
              icon: <Trash2 />,
              destructive: true,
              onSelect: () => toast('Elegiste eliminar.'),
            },
            {
              label: 'Eliminar clase',
              icon: <Trash2 />,
              destructive: true,
              reason:
                'El profesor ya cobró esta clase. Primero deshacé el pago del profesor.',
              onSelect: () => {},
            },
          ]}
        />
      </Part>
      <Part title="Panel, diálogo y confirmación">
        <SheetDemo />
        <Dialog>
          <DialogTrigger render={<Button variant="outline" />}>
            Abrir diálogo
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Precio por hora</DialogTitle>
              <DialogDescription>
                Para el formulario de un precio.
              </DialogDescription>
            </DialogHeader>
          </DialogContent>
        </Dialog>
        <ConfirmDemo refuse={false}>Eliminar alumno</ConfirmDemo>
        <ConfirmDemo refuse>Eliminar con error</ConfirmDemo>
      </Part>
      <Part title="Campos">
        <FieldsDemo />
        <ChoicesDemo />
      </Part>
      <Part title="Avisos">
        <Button
          variant="outline"
          onClick={() =>
            toast.success('Desactivaste a Acuña Abril.', {
              action: { label: 'Deshacer', onAction: () => {} },
            })
          }
        >
          Con «Deshacer»
        </Button>
        <Button
          variant="outline"
          onClick={() =>
            toast.success('Agregaste a Acuña Abril.', {
              action: { label: 'Ver alumnos', href: '/alumnos' },
            })
          }
        >
          Con enlace
        </Button>
        <Button
          variant="outline"
          onClick={() =>
            toast.error('El alumno no existe.', { duration: Infinity })
          }
        >
          Con error
        </Button>
      </Part>
      <Part title="Valores">
        <PersonName person={person} />
        <DateText date={instant('2026-12-24')} />
        <Money value="475000" />
        <Money value="108600.5" short />
        <Money />
        <Hours value="38" />
        <Hours value="1.5" short />
        <DebtMark>
          <Hours value="3" short />
        </DebtMark>
        <span>
          Deuda:{' '}
          <DebtMark hideWord>
            <Money value="108600.5" />
          </DebtMark>
        </span>
        <HourBar value="38" max={38} isDebt />
        <HourBar value="9" max={38} />
        <ClassRule
          date={instant('2020-01-06', '10:00')}
          length="1"
          className="w-24"
        />
        <ClassRule date={running} length="1" className="w-24" />
        <ClassRule
          date={instant('2099-03-05', '10:00')}
          length="1"
          className="w-24"
        />
      </Part>
      <Part title="Estados">
        <ListParts />
        <HistoryDemo />
        <div className="w-full">
          <LedgerTotals
            items={[
              { label: 'Total por cobrar', value: 60000, note: '2 alumnos' },
              { label: 'De clases dadas', value: 48000 },
              { label: 'De clases futuras', value: 12000 },
            ]}
          />
          <Ledger
            caption="Alumnos con deuda"
            columns={ledgerColumns}
            groups={[
              {
                title: 'Deben desde antes de diciembre',
                note: '1 alumno',
                rows: ledgerRows.slice(0, 1),
              },
              {
                title: 'Deben desde diciembre',
                note: '1 alumno',
                rows: ledgerRows.slice(1),
              },
            ]}
          />
        </div>
        <SummaryStrip>
          <Fact label="Activos">24</Fact>
          <Fact
            label="Total por cobrar"
            note="incluye $ 12.000 de clases futuras"
          >
            $ 48.000
          </Fact>
        </SummaryStrip>
        <Skeleton className="flex w-full flex-col gap-3">
          <Bone className="w-1/3" />
          <Bone className="w-2/3" />
        </Skeleton>
        <EmptyState action={<Button>Agregar alumno</Button>}>
          Todavía no hay alumnos.
        </EmptyState>
        <EmptyState action={<Button variant="outline">Limpiar filtros</Button>}>
          Ningún alumno coincide.
        </EmptyState>
        <ErrorState onRetry={() => toast('Reintentaste.')}>
          No se pudieron cargar los alumnos.
        </ErrorState>
      </Part>
    </div>
  );
}
