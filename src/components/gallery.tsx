import { Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { instant } from '../format.ts';
import { getTheme, setTheme, type Theme } from '../theme.ts';
import { ButtonLink } from './button-link.tsx';
import { Bone, EmptyState, ErrorState, Skeleton } from './states.tsx';
import { Button } from './ui/button.tsx';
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
        <Button variant="destructive">
          <Trash2 aria-hidden /> Eliminar clase
        </Button>
        <Button disabled>Agregar clase</Button>
        <span className="text-sm text-muted-foreground">
          Primero agregá un profesor.
        </span>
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
