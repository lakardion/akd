import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  CalendarDays,
  CircleUser,
  GraduationCap,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCw,
  Sun,
  Tag,
  Users,
  Wallet,
} from 'lucide-react';
import { useRef, useState, type ReactElement, type ReactNode } from 'react';
import { setTheme, useTheme, type Theme } from '../theme.ts';
import { trpc } from '../trpc.ts';
import { AkdPhrase } from './akd-phrase.tsx';
import { Button } from './ui/button.tsx';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './ui/dropdown-menu.tsx';
import { Tooltip, TooltipContent, TooltipTrigger } from './ui/tooltip.tsx';

const areas = [
  { to: '/', label: 'Hoy', Icon: Sun },
  { to: '/clases', label: 'Clases', Icon: CalendarDays },
  { to: '/alumnos', label: 'Alumnos', Icon: Users },
  { to: '/profesores', label: 'Profesores', Icon: GraduationCap },
  { to: '/caja', label: 'Caja', Icon: Wallet },
] as const;
const prices = { to: '/precios', label: 'Precios', Icon: Tag } as const;

type Area = (typeof areas)[number] | typeof prices;

/** The router marks a link with `aria-current` on the pages below it too, and each address is below "/". */
const activeOptions = ({ to }: Area) => ({
  exact: to === '/',
  includeSearch: false,
});

const themes: Record<Theme, string> = {
  system: 'Sistema',
  light: 'Claro',
  dark: 'Oscuro',
};

/** Shows the name of an icon button. The button has its own name too, for when the tooltip is closed or off. */
const Hint = ({
  label,
  disabled,
  children,
}: {
  label: string;
  disabled?: boolean;
  children: ReactElement;
}) => (
  <Tooltip disabled={disabled} type="label">
    <TooltipTrigger render={children} />
    <TooltipContent side="right">{label}</TooltipContent>
  </Tooltip>
);

/** `children` come before the theme and the account. */
function AccountMenu({
  trigger,
  hint,
  children,
}: {
  trigger: ReactElement;
  hint?: string;
  children?: ReactNode;
}) {
  const me = useQuery(trpc.me.queryOptions());
  const theme = useTheme();
  return (
    <DropdownMenu>
      {hint ? (
        <Hint label={hint}>
          <DropdownMenuTrigger render={trigger} />
        </Hint>
      ) : (
        <DropdownMenuTrigger render={trigger} />
      )}
      <DropdownMenuContent align="end">
        {children}
        <DropdownMenuGroup>
          <DropdownMenuLabel>Tema</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={theme}
            onValueChange={(value) => setTheme(value as Theme)}
          >
            {Object.entries(themes).map(([value, label]) => (
              <DropdownMenuRadioItem key={value} value={value}>
                {label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel className="wrap-anywhere">
            {me.data?.email ??
              (me.isError ? 'No se pudo cargar la cuenta.' : 'Cargando')}
          </DropdownMenuLabel>
          {me.data && (
            <DropdownMenuItem
              value="Salir"
              render={<a href={me.data.logoutUrl} />}
            >
              <LogOut aria-hidden /> Salir
            </DropdownMenuItem>
          )}
          {me.isError && !me.data && (
            <DropdownMenuItem
              value="Reintentar"
              closeOnSelect={false}
              onSelect={() => void me.refetch()}
            >
              <RotateCw aria-hidden /> Reintentar
            </DropdownMenuItem>
          )}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Sidebar() {
  const [isCollapsed, setIsCollapsed] = useState(
    () => localStorage.getItem('sidebar') === 'collapsed',
  );
  const toggle = () => {
    localStorage.setItem('sidebar', isCollapsed ? 'open' : 'collapsed');
    setIsCollapsed(!isCollapsed);
  };
  const email = useQuery(trpc.me.queryOptions()).data?.email;
  const toggleLabel = isCollapsed ? 'Expandir menú' : 'Contraer menú';
  const text = isCollapsed ? 'sr-only' : 'min-w-0 truncate';
  return (
    <div
      className={`hidden shrink-0 flex-col gap-4 border-r bg-sidebar px-3 py-4 lg:flex ${isCollapsed ? 'w-16' : 'w-56'}`}
    >
      <div className="flex h-10 items-center justify-between">
        {!isCollapsed && <AkdPhrase size={140} className="ml-3 fill-logo" />}
        <Hint label={toggleLabel}>
          <Button
            variant="ghost"
            size="icon"
            aria-label={toggleLabel}
            className="hover:bg-accent"
            onClick={toggle}
          >
            {isCollapsed ? (
              <PanelLeftOpen aria-hidden />
            ) : (
              <PanelLeftClose aria-hidden />
            )}
          </Button>
        </Hint>
      </div>
      <nav aria-label="Áreas" className="flex grow flex-col gap-0.5">
        {[...areas, prices].map((area) => (
          <Hint key={area.to} label={area.label} disabled={!isCollapsed}>
            <Link
              to={area.to}
              activeOptions={activeOptions(area)}
              className={`${area === prices ? 'mt-auto' : ''} flex h-10 items-center gap-3 rounded-lg px-3 font-medium hover:bg-accent aria-[current]:bg-background aria-[current]:font-bold aria-[current]:shadow-[inset_3px_0_0_var(--primary-edge)]`}
            >
              <area.Icon aria-hidden className="size-4.5 shrink-0" />
              <span className={text}>{area.label}</span>
            </Link>
          </Hint>
        ))}
      </nav>
      <AccountMenu
        hint={isCollapsed ? `Cuenta ${email ?? ''}`.trim() : undefined}
        trigger={
          <Button
            variant="ghost"
            className="justify-start gap-3 px-3 font-medium hover:bg-accent aria-expanded:bg-accent"
          >
            <CircleUser aria-hidden />
            <span className="sr-only">Cuenta</span>
            <span className={text}>{email}</span>
          </Button>
        }
      />
    </div>
  );
}

const TopBar = () => (
  <header className="flex h-13 shrink-0 items-center justify-between border-b bg-sidebar px-2 lg:hidden">
    <AkdPhrase size={130} className="ml-2 fill-logo" />
    <AccountMenu
      trigger={
        <Button variant="ghost" size="icon" aria-label="Menú">
          <Menu aria-hidden />
        </Button>
      }
    >
      <DropdownMenuItem
        value={prices.label}
        render={<Link to={prices.to} activeOptions={activeOptions(prices)} />}
        className="aria-[current]:font-bold"
      >
        <Tag aria-hidden /> {prices.label}
      </DropdownMenuItem>
      <DropdownMenuSeparator />
    </AccountMenu>
  </header>
);

const BottomBar = () => (
  <nav
    aria-label="Áreas"
    className="grid shrink-0 auto-cols-fr grid-flow-col border-t bg-sidebar lg:hidden"
  >
    {areas.map((area) => (
      <Link
        key={area.to}
        to={area.to}
        activeOptions={activeOptions(area)}
        className="flex h-14 flex-col items-center justify-center gap-1 text-xs font-medium -outline-offset-2 aria-[current]:bg-background aria-[current]:font-bold aria-[current]:shadow-[inset_0_3px_0_var(--primary-edge)]"
      >
        <area.Icon aria-hidden className="size-5" /> {area.label}
      </Link>
    ))}
  </nav>
);

/** The bars around each page. Only `main` scrolls. It is `relative` to hold the hidden texts of the page, which would make the window scroll. */
export function AppShell({ children }: { children: ReactNode }) {
  const main = useRef<HTMLElement>(null);
  return (
    <div className="flex h-dvh flex-col lg:flex-row">
      <a
        href="#contenido"
        className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-background focus:p-3"
        onClick={(event) => {
          /** The address keeps no hash. */
          event.preventDefault();
          main.current?.focus();
        }}
      >
        Ir al contenido
      </a>
      <TopBar />
      <Sidebar />
      <main
        ref={main}
        id="contenido"
        tabIndex={-1}
        className="relative flex min-h-0 min-w-0 grow flex-col overflow-y-auto outline-none!"
      >
        {children}
      </main>
      <BottomBar />
    </div>
  );
}
