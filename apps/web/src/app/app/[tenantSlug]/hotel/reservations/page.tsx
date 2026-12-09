import { HotelListing } from '../listing';
import type { HotelListProps } from '../listing';

export default async function HotelReservationsPage(props: HotelListProps) {
  return HotelListing({ ...props, kind: 'reservations' });
}
