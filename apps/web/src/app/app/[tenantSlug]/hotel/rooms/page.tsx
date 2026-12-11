import { HotelListing } from '../listing';
import type { HotelListProps } from '../listing';

export default async function HotelRoomsPage(props: HotelListProps) {
  return HotelListing({ ...props, kind: 'rooms' });
}
