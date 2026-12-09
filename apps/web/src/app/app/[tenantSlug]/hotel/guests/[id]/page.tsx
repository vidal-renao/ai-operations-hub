import { HotelDetailRecord } from '../../detail-record';
import type { HotelDetailProps } from '../../detail-record';

export default async function HotelGuestsDetailPage(props: HotelDetailProps) {
  return HotelDetailRecord({ ...props, kind: 'guests' });
}
