import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { hours, price, typed } from '../../amounts.ts';
import { PriceSection } from '../../components/price-section.tsx';
import { client, trpc } from '../../trpc.ts';

const type = 'STUDENT';

function StudentPrices() {
  const rates = useQuery(trpc.rates.hourRates.queryOptions({ type }));
  const packages = useQuery(trpc.rates.hourPackages.queryOptions());
  return (
    <section className="flex w-full max-w-2xl flex-col gap-3 overflow-auto p-4">
      <h1 className="text-center text-2xl">Precios de alumnos</h1>
      <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
        <PriceSection
          title="Precios de horas"
          noun="precio de horas"
          list={rates}
          fields={{ rate: { label: 'Valor', schema: typed(price) } }}
          show={({ rate }) => `$ ${rate}`}
          onSave={(values, id) =>
            id
              ? client.rates.editHourRate.mutate({ ...values, type, id })
              : client.rates.createHourRate.mutate({ ...values, type })
          }
          onDelete={(id) => client.rates.deleteHourRate.mutate({ id })}
        />
        <PriceSection
          title="Precios de paquetes"
          noun="paquete de horas"
          list={packages}
          fields={{
            packHours: { label: 'Horas en paquete', schema: typed(hours) },
            totalValue: { label: 'Valor del paquete', schema: typed(price) },
          }}
          show={({ packHours, totalValue }) =>
            `${packHours} hs · $ ${totalValue}`
          }
          onSave={(values, id) =>
            id
              ? client.rates.editHourPackage.mutate({ ...values, id })
              : client.rates.createHourPackage.mutate(values)
          }
          onDelete={(id) => client.rates.deleteHourPackage.mutate({ id })}
        />
      </div>
    </section>
  );
}

export const Route = createFileRoute('/precios/alumnos')({
  component: StudentPrices,
});
