import { RealEstateListing } from '../listing';
import type { RealEstateListProps } from '../listing';

export default function OffersPage(props: RealEstateListProps) {
  return <RealEstateListing {...props} section="offers" />;
}
