import { HotelListing } from '../listing';
import type { HotelListProps } from '../listing';

export default async function HotelGuestsPage(props: HotelListProps) {
  return HotelListing({ ...props, kind: 'guests' });
}
