import { RealEstateListing } from '../listing';
import type { RealEstateListProps } from '../listing';

export default function ProspectsPage(props: RealEstateListProps) {
  return <RealEstateListing {...props} section="prospects" />;
}
