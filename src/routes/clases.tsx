import { createFileRoute } from '@tanstack/react-router';
import { useState } from 'react';
import { PillButton } from '../components/button.tsx';
import { ClassForm } from '../components/class-form.tsx';
import { Modal } from '../components/modal.tsx';

function Classes() {
  const [isOpen, setIsOpen] = useState(false);
  const close = () => setIsOpen(false);
  return (
    <section className="flex w-full max-w-2xl flex-col gap-3 p-4">
      <PillButton onClick={() => setIsOpen(true)}>Agregar clase</PillButton>
      {isOpen && (
        <Modal title="Agregar clase" onClose={close}>
          <ClassForm onClose={close} />
        </Modal>
      )}
    </section>
  );
}

export const Route = createFileRoute('/clases')({ component: Classes });
