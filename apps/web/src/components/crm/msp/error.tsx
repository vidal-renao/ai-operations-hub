export function MspError({ error, t }: { error: string | undefined; t: (key: string) => string }) {
  if (!error) return null;
  let key = 'errors.save_failed';
  if (error === 'invalid') key = 'errors.invalid';
  if (error === 'currency_required') key = 'msp.currency_required';
  return (
    <p role="alert" className="mb-5 text-warning">
      {t(key)}
    </p>
  );
}
