import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';

/** Render it only while it is open. Escape and a press on the backdrop close it. */
export function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  /** The close before the removal gives the focus back to the button that opened it. */
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      className="m-auto w-full rounded-lg bg-white drop-shadow-2xl outline-none backdrop:bg-gray-300/50 backdrop:backdrop-blur-sm md:w-md"
    >
      <div className="flex flex-col gap-3 p-3">
        <h1 id={titleId} className="text-center text-3xl">
          {title}
        </h1>
        {children}
      </div>
    </dialog>
  );
}
