import { EllipsisVertical } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from './ui/button.tsx';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from './ui/dropdown-menu.tsx';

export type Action = {
  label: string;
  icon: ReactNode;
  onSelect: () => void;
  destructive?: boolean;
  /** Why the action is not possible. The item is then off, with this text. */
  reason?: string;
};

/** The "⋯" menu of a row or a page. The label names the subject. */
export const ActionsMenu = ({
  label,
  actions,
}: {
  label: string;
  actions: Action[];
}) => (
  <DropdownMenu>
    <DropdownMenuTrigger
      aria-label={label}
      render={<Button variant="ghost" size="icon" />}
    >
      <EllipsisVertical aria-hidden />
    </DropdownMenuTrigger>
    <DropdownMenuContent
      align="end"
      aria-label={label}
      className="max-w-[min(20rem,calc(100vw-1rem))]"
    >
      {actions.map((action) => (
        <DropdownMenuItem
          key={action.label}
          value={action.label}
          variant={
            action.destructive && !action.reason ? 'destructive' : 'default'
          }
          disabled={!!action.reason}
          onSelect={action.onSelect}
          className="py-1.5 data-disabled:text-muted-foreground data-disabled:opacity-100"
        >
          {action.icon}
          <span className="min-w-0">
            {action.label}
            {action.reason && (
              <span className="block text-sm">{action.reason}</span>
            )}
          </span>
        </DropdownMenuItem>
      ))}
    </DropdownMenuContent>
  </DropdownMenu>
);
