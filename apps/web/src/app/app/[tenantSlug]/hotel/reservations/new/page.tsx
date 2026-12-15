import { HotelNewRecord } from '../../new-record';
import type { HotelNewProps } from '../../new-record';

export default async function NewHotelReservationsPage(props: HotelNewProps) {
  return HotelNewRecord({ ...props, kind: 'reservations' });
}
