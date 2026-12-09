export function HotelError({
  error,
  t,
}: {
  error: string | undefined;
  t: (key: string) => string;
}) {
  if (!error) return null;
  let key = 'errors.save_failed';
  if (error === 'invalid') key = 'errors.invalid';
  if (error === 'conflict') key = 'errors.conflict';
  return (
    <p role="alert" className="text-warning text-body mb-5">
      {t(key)}
    </p>
  );
}
