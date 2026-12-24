/**
 * Props for the positioner of a popup. The top layer keeps the popup above an open `<dialog>`,
 * and the edge of the dialog does not cut it off. The classes undo the browser styles of `popover`.
 */
export const topLayer = {
  popover: 'manual',
  ref: (element: HTMLElement | null) => element?.showPopover(),
  sideOffset: 4,
  className: 'm-0 overflow-visible bg-transparent',
} as const;

export const popupClasses =
  'rounded-md bg-white text-black shadow-lg ring-1 ring-blackish-900/20 outline-none';
