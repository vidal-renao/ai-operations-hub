export default function LoadingHotelBooking() {
  return (
    <main aria-busy="true" className="mx-auto max-w-4xl px-5 py-12 sm:px-8 sm:py-16">
      <div aria-hidden="true" className="mb-8 h-10 w-64 animate-pulse rounded-md bg-hub-slate-200" />
      <div aria-hidden="true" className="h-24 animate-pulse rounded-lg bg-hub-slate-200" />
    </main>
  );
}
