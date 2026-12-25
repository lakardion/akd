import { Pencil, Trash2, UserX } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { instant } from '../format.ts';
import { getTheme, setTheme, type Theme } from '../theme.ts';
import { ActionsMenu } from './actions-menu.tsx';
import { ButtonLink } from './button-link.tsx';
import { ConfirmDialog } from './confirm-dialog.tsx';
import { FormSheet } from './form-sheet.tsx';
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
import { toast } from './ui/toast.tsx';
import { DateText, DebtMark, Hours, Money, PersonName } from './values.tsx';

const person = { name: 'Abril', lastName: 'Acuña' };
const themes: [Theme, string][] = [
  ['system', 'Sistema'],
  ['light', 'Claro'],
  ['dark', 'Oscuro'],
];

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
  const [theme, choose] = useState(getTheme);
  return (
    <div className="w-full max-w-4xl overflow-y-auto px-5 py-6">
      <h1 className="text-[28px] font-extrabold [font-stretch:125%]">
        Componentes
      </h1>
      <div role="group" aria-label="Tema" className="flex gap-3 py-6">
        {themes.map(([value, label]) => (
          <Button
            key={value}
            variant={theme === value ? 'secondary' : 'outline'}
            aria-pressed={theme === value}
            onClick={() => {
              setTheme(value);
              choose(value);
            }}
          >
            {label}
          </Button>
        ))}
      </div>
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
      </Part>
      <Part title="Estados">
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
