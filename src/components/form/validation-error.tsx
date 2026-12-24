/** An error of a field, or a refusal of the server under a form. */
export const ValidationError = ({
  id,
  message,
}: {
  id?: string;
  message?: string;
}) =>
  message ? (
    <p id={id} role="alert" className="font-medium text-red-500">
      {message}
    </p>
  ) : null;
