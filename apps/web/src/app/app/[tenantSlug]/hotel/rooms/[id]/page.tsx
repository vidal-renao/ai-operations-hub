import { HotelDetailRecord } from '../../detail-record';
import type { HotelDetailProps } from '../../detail-record';

export default async function HotelRoomsDetailPage(props: HotelDetailProps) {
  return HotelDetailRecord({ ...props, kind: 'rooms' });
}
