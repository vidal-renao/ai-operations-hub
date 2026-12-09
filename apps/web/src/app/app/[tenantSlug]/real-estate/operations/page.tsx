import { RealEstateListing } from '../listing';
import type { RealEstateListProps } from '../listing';

export default function OperationsPage(props: RealEstateListProps) {
  return <RealEstateListing {...props} section="operations" />;
}
