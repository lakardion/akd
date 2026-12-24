import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { rate, typed } from '../../amounts.ts';
import { PriceSection } from '../../components/price-section.tsx';
import { client, trpc } from '../../trpc.ts';

const type = 'TEACHER';

function TeacherPrices() {
  const rates = useQuery(trpc.rates.hourRates.queryOptions({ type }));
  return (
    <div className="flex">
      <PriceSection
        title="Precios de horas"
        noun="precio de horas"
        list={rates}
        fields={{ rate: { label: 'Valor', schema: typed(rate) } }}
        show={(price) => `$ ${price.rate}`}
        onSave={(values, id) =>
          id
            ? client.rates.editHourRate.mutate({ ...values, type, id })
            : client.rates.createHourRate.mutate({ ...values, type })
        }
        onDelete={(id) => client.rates.deleteHourRate.mutate({ id })}
        deleteText={(description) =>
          `Si alguna clase usa «${description}», no se borra: queda desactivado.`
        }
      />
    </div>
  );
}

export const Route = createFileRoute('/precios/profesores')({
  component: TeacherPrices,
});
