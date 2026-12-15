import { RealEstateListing } from '../listing';
import type { RealEstateListProps } from '../listing';

export default function VisitsPage(props: RealEstateListProps) {
  return <RealEstateListing {...props} section="visits" />;
}
